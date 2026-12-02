import asyncio
import os
import random
from dataclasses import dataclass, field
from pathlib import Path

import chess
import chess.engine
import discord
from discord import app_commands
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env"))
CHESSLENS = "https://golfchinnawat.github.io/chesslens/"
PIECES = dict(zip("KQRBNPkqrbnp", "♔♕♖♗♘♙♚♛♜♝♞♟"))
VALUES = {1: 100, 2: 320, 3: 330, 4: 500, 5: 900, 6: 0}


@dataclass
class Game:
    players: tuple[int, int] | None = None
    host: int | None = None
    seconds: int = 30
    board: chess.Board = field(default_factory=chess.Board)
    votes: dict[int, chess.Move] = field(default_factory=dict)
    task: asyncio.Task | None = None
    voting: bool = True


games: dict[int, Game] = {}


def position(board):
    rows = []
    for rank in range(7, -1, -1):
        cells = []
        for file in range(8):
            piece = board.piece_at(chess.square(file, rank))
            cells.append(PIECES[piece.symbol()] if piece else "·")
        rows.append(f"{rank + 1}  " + " ".join(cells))
    rows.append("   a b c d e f g h")
    outcome = board.outcome(claim_draw=True)
    status = (
        f"จบเกม **{outcome.result()}** · {outcome.termination.name}"
        if outcome else f"ตาของ{'ขาว' if board.turn else 'ดำ'}"
    )
    return "```\n" + "\n".join(rows) + "\n```\n" + status


def parse(board, notation):
    notation = notation.strip()
    try:
        return board.parse_san(notation)
    except ValueError:
        return board.parse_uci(notation.lower())


def opponent_move(board):
    engine_path = os.getenv("STOCKFISH_PATH")
    if engine_path:
        try:
            with chess.engine.SimpleEngine.popen_uci(engine_path, timeout=3) as engine:
                return engine.play(board, chess.engine.Limit(time=0.3)).move, True
        except (OSError, chess.engine.EngineError, TimeoutError):
            return baseline_move(board), False
    return baseline_move(board), False


def baseline_move(board):
    moves = list(board.legal_moves)
    random.shuffle(moves)

    def score(move):
        captured = board.piece_type_at(move.to_square)
        value = VALUES.get(captured, 100 if board.is_en_passant(move) else 0)
        if move.promotion:
            value += VALUES[move.promotion] - VALUES[chess.PAWN]
        return value + (40 if board.gives_check(move) else 0)

    return max(moves, key=score)


class Bot(discord.Client):
    async def setup_hook(self):
        guild_id = os.getenv("DISCORD_GUILD_ID")
        if guild_id:
            guild = discord.Object(id=int(guild_id))
            tree.copy_global_to(guild=guild)
            await tree.sync(guild=guild)
        else:
            await tree.sync()


client = Bot(intents=discord.Intents.default(), allowed_mentions=discord.AllowedMentions(users=True, roles=False, everyone=False))
tree = app_commands.CommandTree(client)


class Challenge(discord.ui.View):
    def __init__(self, challenger, invited):
        super().__init__(timeout=90)
        self.challenger = challenger
        self.invited = invited

    @discord.ui.button(label="รับคำท้า", style=discord.ButtonStyle.success)
    async def accept(self, interaction, button):
        if interaction.user.id != self.invited:
            await interaction.response.send_message("ปุ่มนี้สำหรับคนที่ถูกท้าครับ", ephemeral=True)
            return
        channel_id = interaction.channel_id
        if channel_id in games:
            await interaction.response.send_message("ห้องนี้มีเกมอยู่แล้ว", ephemeral=True)
            return
        game = Game(players=(self.challenger, self.invited))
        games[channel_id] = game
        self.stop()
        await interaction.response.edit_message(
            content=f"ขาว <@{self.challenger}> · ดำ <@{self.invited}>\n"
                    "ใช้ `/move notation:e4` เพื่อเดิน\n" + position(game.board),
            view=None,
        )


@tree.command(description="ท้าเพื่อนเล่นหมากรุกใน Discord")
@app_commands.guild_only()
async def challenge(interaction: discord.Interaction, player: discord.Member):
    if player.bot or player.id == interaction.user.id:
        await interaction.response.send_message("เลือกเพื่อนในเซิร์ฟเวอร์ครับ", ephemeral=True)
        return
    if interaction.channel_id in games:
        await interaction.response.send_message("ห้องนี้มีเกมอยู่แล้ว", ephemeral=True)
        return
    view = Challenge(interaction.user.id, player.id)
    view.add_item(discord.ui.Button(label="เปิด ChessLens", url=CHESSLENS))
    await interaction.response.send_message(
        f"<@{interaction.user.id}> ท้า <@{player.id}> เล่นหมากรุก รับคำท้าได้ภายใน 90 วินาที",
        view=view,
    )


@tree.command(description="เริ่มเกมทั้งห้องโหวตเดินหมากสู้กับบอท")
@app_commands.guild_only()
async def teamchess(interaction: discord.Interaction, seconds: app_commands.Range[int, 10, 120] = 30):
    channel_id = interaction.channel_id
    if channel_id in games:
        await interaction.response.send_message("ห้องนี้มีเกมอยู่แล้ว", ephemeral=True)
        return
    game = Game(host=interaction.user.id, seconds=seconds)
    games[channel_id] = game
    try:
        await interaction.response.send_message(
            f"ทั้งห้องเล่นฝั่งขาว ใช้ `/vote notation:e4` ภายใน {seconds} วินาที\n"
            + position(game.board)
        )
    except discord.HTTPException:
        games.pop(channel_id, None)
        raise
    if games.get(channel_id) is game:
        game.task = asyncio.create_task(run_rounds(interaction.channel, game))


async def run_rounds(channel, game):
    try:
        while True:
            await asyncio.sleep(game.seconds)
            if not game.votes:
                await channel.send("รอบนี้ยังไม่มีโหวต เริ่มนับเวลาใหม่ ใช้ `/vote` ได้เลย")
                continue
            game.voting = False
            votes = list(game.votes.values())
            tallies = {move: votes.count(move) for move in votes}
            highest = max(tallies.values())
            winning = random.choice([move for move, count in tallies.items() if count == highest])
            notation = game.board.san(winning)
            game.board.push(winning)
            report = f"ทีมเดิน **{notation}** ({highest} โหวต)"
            if not game.board.is_game_over(claim_draw=True):
                reply, stockfish = await asyncio.to_thread(opponent_move, game.board.copy())
                name = "Stockfish" if stockfish else "บอทพื้นฐาน"
                report += f" · {name} เดิน **{game.board.san(reply)}**"
                game.board.push(reply)
            finished = game.board.is_game_over(claim_draw=True)
            if not finished:
                report += f"\nโหวตตาถัดไปภายใน {game.seconds} วินาที"
            game.votes.clear()
            game.voting = not finished
            await channel.send(report + "\n" + position(game.board))
            if finished:
                return
    finally:
        if games.get(channel.id) is game:
            del games[channel.id]


@tree.command(description="โหวตตาเดินให้ทีม เช่น e4 หรือ e2e4")
@app_commands.guild_only()
async def vote(interaction: discord.Interaction, notation: str):
    game = games.get(interaction.channel_id)
    if not game or game.players or not game.voting:
        await interaction.response.send_message("ตอนนี้ไม่มีรอบเปิดโหวต", ephemeral=True)
        return
    try:
        chosen = parse(game.board, notation)
        if not chosen:
            raise ValueError
    except ValueError:
        await interaction.response.send_message("เดินตานี้ไม่ได้ ลองใช้ e2e4 หรือ SAN ตามตำแหน่ง", ephemeral=True)
        return
    game.votes[interaction.user.id] = chosen
    await interaction.response.send_message(f"รับโหวต **{game.board.san(chosen)}** แล้ว เปลี่ยนได้ก่อนหมดเวลา", ephemeral=True)


@tree.command(description="เดินหมากในเกมที่ท้าเพื่อน เช่น Nf3 หรือ g1f3")
@app_commands.guild_only()
async def move(interaction: discord.Interaction, notation: str):
    channel_id = interaction.channel_id
    game = games.get(channel_id)
    if not game or not game.players:
        await interaction.response.send_message("เริ่มเกมด้วย `/challenge` ก่อนครับ", ephemeral=True)
        return
    if interaction.user.id != game.players[0 if game.board.turn else 1]:
        await interaction.response.send_message("ยังไม่ใช่ตาของคุณ", ephemeral=True)
        return
    try:
        chosen = parse(game.board, notation)
        if not chosen:
            raise ValueError
    except ValueError:
        await interaction.response.send_message("เดินตานี้ไม่ได้ ลองกรอกช่องต้นทางและปลายทาง", ephemeral=True)
        return
    san = game.board.san(chosen)
    game.board.push(chosen)
    if game.board.is_game_over(claim_draw=True):
        del games[channel_id]
    await interaction.response.send_message(f"เดิน **{san}**\n" + position(game.board))


@tree.command(description="แสดงกระดานปัจจุบัน")
@app_commands.guild_only()
async def board(interaction: discord.Interaction):
    game = games.get(interaction.channel_id)
    if game:
        await interaction.response.send_message(position(game.board), ephemeral=True)
    else:
        await interaction.response.send_message("ห้องนี้ยังไม่มีเกม", ephemeral=True)


@tree.command(description="จบเกมในห้องนี้ ผู้เล่นหรือผู้ดูแลห้องใช้ได้")
@app_commands.guild_only()
async def endchess(interaction: discord.Interaction):
    channel_id = interaction.channel_id
    game = games.get(channel_id)
    if not game:
        await interaction.response.send_message("ห้องนี้ยังไม่มีเกม", ephemeral=True)
        return
    participants = game.players or (game.host,)
    if not interaction.permissions.manage_messages and interaction.user.id not in participants:
        await interaction.response.send_message("ให้ผู้เล่นหรือผู้ดูแลห้องจบเกมครับ", ephemeral=True)
        return
    del games[channel_id]
    if game.task:
        game.task.cancel()
    await interaction.response.send_message("จบเกมในห้องนี้แล้ว")


if __name__ == "__main__":
    token = os.getenv("DISCORD_TOKEN")
    if not token:
        raise SystemExit("กรอก DISCORD_TOKEN ในไฟล์ .env แล้วลองใหม่")
    client.run(token)
