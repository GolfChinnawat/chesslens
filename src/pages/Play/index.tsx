import { translate } from '../../i18n/locale'
import { AppInstallation } from '../../pwa/AppInstallation'
import { useState } from 'react'
import type { Color, Move } from 'chess.js'
import { CapturedPieces } from '../../components/CapturedPieces'
import { MatchResult } from '../../components/MatchResult'
import { openGameReview } from '../../lib/open-review'
import { MoveInput } from '../../components/MoveInput'
import { PlayBoard } from '../../components/play-board'
import { botLevels, isBotLevel } from '../../engine/bot-levels'
import { playMessages as text } from '../../i18n'
import {
  gamePgn,
  initialFen,
  opponent,
  summarizeMaterial,
} from '../../lib/game'
import { useGameStore } from '../../store'
import type { ColorChoice } from '../../store/game-store'
import { useBot } from './use-bot'
import { useHint } from './use-hint'
import { useLiveGrades } from './use-live-grades'
import { classificationText } from '../../i18n/classification-th'

const colorLabel = (color: Color) => (color === 'w' ? text.white : text.black)
function moveRows(history: Move[]) {
  const rows = new Map<number, { w?: Move; b?: Move }>()
  for (const move of history) {
    const number = Number(move.before.split(' ')[5])
    const row = rows.get(number) ?? {}
    row[move.color] = move
    rows.set(number, row)
  }
  return [...rows]
}

export function PlayPage() {
  const state = useGameStore()
  const { game, history, ply, orientation, player, outcome } = state
  const [choice, setChoice] = useState(state.choice)
  const [level, setLevel] = useState(state.level)
  const [feedback, setFeedback] = useState<{
    game: typeof game
    message: string
  } | null>(null)
  const botTurn = !outcome && game.turn() !== player
  const bot = useBot(game, state.level, botTurn, !!outcome)
  const lastMove = history[ply - 1]
  const fen = lastMove?.after ?? initialFen(history, game)
  const { captures, balance } = summarizeMaterial(history.slice(0, ply), fen)
  const live = ply === history.length
  const canMove = !outcome && !botTurn && !bot.offering && live
  const hint = useHint(game, fen, canMove)
  const liveGrades = useLiveGrades()
  const recent =
    history.at(-1)?.color === player ? history.at(-1) : history.at(-2)
  const recentGrade =
    liveGrades.enabled && recent ? liveGrades.grade(recent) : undefined
  const unavailable = translate('ประเมินไม่ได้', 'Evaluation unavailable')

  function playMove(move: Parameters<typeof state.play>[0]) {
    const accepted = state.play(move, game, 'player')
    if (accepted && liveGrades.enabled) {
      const next = useGameStore.getState()
      liveGrades.evaluate(
        next.history,
        next.game.isCheckmate()
          ? 'mate'
          : next.outcome && !next.outcome.winner
            ? 'draw'
            : null,
      )
    }
    return accepted
  }
  const suggested = typeof hint.current === 'object' ? hint.current : undefined
  const status = outcome
    ? outcome.winner
      ? text.winner(colorLabel(outcome.winner), text.reasons[outcome.reason])
      : text.drawResult(text.reasons[outcome.reason])
    : bot.offering
      ? text.evaluating
      : botTurn
        ? bot.notice === 'engineError'
          ? text.engineError
          : text.thinking
        : text.yourTurn

  function start() {
    if (!outcome && history.length && !window.confirm(text.confirmNew)) return
    bot.reset()
    liveGrades.reset()
    state.start(choice, level)
  }

  function playerLabel(color: Color) {
    return color === player
      ? text.player
      : `${text.bot} · ${text.level} ${state.level}`
  }

  async function copyPgn() {
    try {
      await navigator.clipboard.writeText(gamePgn(game, player, outcome))
      setFeedback({ game, message: text.copied })
    } catch {
      setFeedback({ game, message: text.copyFailed })
    }
  }

  function downloadPgn() {
    const blob = new Blob([gamePgn(game, player, outcome)], {
      type: 'application/x-chess-pgn',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'chesslens-game.pgn'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  return (
    <main className="play-layout mx-auto w-full px-4 py-4">
      <div className="play-columns grid gap-4">
        <div className="play-board-column min-w-0">
          <p className="mb-2 text-sm text-secondary">
            {colorLabel(opponent(orientation))} ·{' '}
            {playerLabel(opponent(orientation))}
          </p>
          <div className="play-board-slot">
            <div className="play-board-frame">
              <PlayBoard
                game={game}
                fen={fen}
                lastMove={lastMove}
                hint={suggested}
                orientation={orientation}
                canMove={canMove}
                play={playMove}
              />
            </div>
            <p className="mt-2 text-sm text-secondary">
              {colorLabel(orientation)} · {playerLabel(orientation)}
            </p>
            {liveGrades.enabled && (
              <p className="play-board-grade mt-2 text-sm text-secondary" role="status">
                {recentGrade && recent
                  ? `${recent.san} · ${
                      recentGrade === 'pending'
                        ? classificationText.pendingGrade + '…'
                        : recentGrade === 'unavailable'
                          ? unavailable
                          : classificationText.grade[recentGrade]
                    }`
                  : translate(
                      'ประเมินเฉพาะตาของคุณแบบเร็ว',
                      'Quick grades for your moves',
                    )}
              </p>
            )}
          </div>
        </div>
        <aside className="play-sidebar min-w-0">
          {import.meta.env.PROD && <AppInstallation />}
          <section className="panel play-panel">
            <h1 className="mb-3 text-xl font-bold">{text.title}</h1>
            <p role="status" className="font-semibold text-accent">
              {status}
            </p>
            <MoveInput fen={fen} canMove={canMove} play={playMove} />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {outcome && (
                <MatchResult
                  result={
                    outcome.winner === 'w'
                      ? '1-0'
                      : outcome.winner === 'b'
                        ? '0-1'
                        : '1/2-1/2'
                  }
                  reason={text.reasons[outcome.reason]}
                  side={player}
                  onReview={history.length
                    ? () => openGameReview(gamePgn(game, player, outcome), player)
                    : undefined}
                />
              )}
              <button
                className="control"
                disabled={
                  !canMove || hint.current === 'thinking' || !!suggested
                }
                onClick={() => void hint.request()}
              >
                {translate('คำใบ้', 'Hint')}
              </button>
              <p className="text-sm text-secondary" role="status">
                {suggested ? (
                  <>
                    {translate('Stockfish แนะนำ', 'Stockfish recommends')}{' '}
                    <strong className="font-mono text-accent">
                      {suggested.san}
                    </strong>
                  </>
                ) : hint.current === 'thinking' ? (
                  translate('กำลังหาคำใบ้…', 'Finding a hint…')
                ) : hint.current === 'error' ? (
                  translate(
                    'หาคำใบ้ไม่สำเร็จ ลองอีกครั้ง',
                    'Could not find a hint. Try again.',
                  )
                ) : null}
              </p>
            </div>
            {bot.notice &&
              !(botTurn && bot.notice === 'engineError') &&
              !outcome && (
                <p className="mt-2 text-sm text-amber-200">
                  {text[bot.notice]}
                </p>
              )}
            {botTurn && bot.notice === 'engineError' && (
              <button className="control mt-2" onClick={bot.retry}>
                {text.retry}
              </button>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <label className="text-sm text-secondary">
                {text.color}
                <select
                  className="control mt-1 w-full"
                  value={choice}
                  onChange={(event) =>
                    setChoice(event.target.value as ColorChoice)
                  }
                >
                  {(['white', 'black', 'random'] as const).map((color) => (
                    <option key={color} value={color}>
                      {text[color]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-secondary">
                {text.level}
                <select
                  className="control mt-1 w-full"
                  value={level}
                  onChange={(event) => {
                    const value = Number(event.target.value)
                    if (isBotLevel(value)) setLevel(value)
                  }}
                >
                  {botLevels.map(({ level }) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              className="control mt-2 w-full primary-control"
              onClick={start}
            >
              {text.newGame}
            </button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                className="control"
                disabled={!history.some((move) => move.color === player)}
                onClick={() => {
                  state.undo()
                  liveGrades.reset(useGameStore.getState().history)
                }}
              >
                {text.undo}
              </button>
              <button className="control" onClick={state.flip}>
                {text.flip}
              </button>
              <button
                className="control"
                disabled={!!outcome}
                onClick={() => {
                  if (window.confirm(text.confirmResign))
                    state.end('resigned', game)
                }}
              >
                {text.resign}
              </button>
              <button
                className="control"
                disabled={!canMove}
                onClick={() => void bot.offerDraw()}
              >
                {text.draw}
              </button>
            </div>
          </section>
          <section className="panel play-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{text.moves}</h2>
              <label className="control inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  role="switch"
                  className="accent-accent"
                  checked={liveGrades.enabled}
                  onChange={(event) => liveGrades.toggle(event.target.checked)}
                />
                {translate('ประเมินตาเดินทันที', 'Live move grades')}
              </label>
            </div>
            <div className="mt-2">
              <CapturedPieces captures={captures} />
            </div>
            <p className="mt-1 text-sm text-secondary">
              {balance
                ? text.ahead(
                    colorLabel(balance > 0 ? 'w' : 'b'),
                    Math.abs(balance),
                  )
                : text.equal}
            </p>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{text.emptyMoves}</p>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    className="control"
                    disabled={ply === 0}
                    onClick={() => state.goTo(0)}
                  >
                    {text.start}
                  </button>
                  <button
                    className="control"
                    disabled={live}
                    onClick={() => state.goTo(history.length)}
                  >
                    {text.live}
                  </button>
                </div>
                {!live && (
                  <p className="mt-2 text-sm text-amber-200">{text.watching}</p>
                )}
                <div className="mt-3 max-h-48 overflow-auto">
                  <table className="w-full table-fixed text-left text-sm">
                    <thead className="text-secondary">
                      <tr>
                        <td className="w-9" />
                        <th scope="col">{text.white}</th>
                        <th scope="col">{text.black}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {moveRows(history).map(([number, row]) => (
                        <tr key={number} className="odd:bg-raised/60">
                          <th
                            scope="row"
                            className="pl-2 font-normal text-muted"
                          >
                            {number}.
                          </th>
                          {(['w', 'b'] as const).map((color) => {
                            const move = row[color]
                            const grade =
                              liveGrades.enabled && move && color === player
                                ? liveGrades.grade(move)
                                : undefined
                            return (
                              <td key={color}>
                                {move && (
                                  <button
                                    className="w-full rounded px-2 py-2 text-left font-mono aria-current:bg-accent aria-current:text-canvas"
                                    aria-current={move === lastMove}
                                    onClick={() =>
                                      state.goTo(history.indexOf(move) + 1)
                                    }
                                  >
                                    {move.san}
                                    {grade && (
                                      <span
                                        className="ml-2 inline-block rounded border border-current px-1.5 text-xs"
                                        title={
                                          grade === 'pending'
                                            ? classificationText.pendingGrade
                                            : grade === 'unavailable'
                                              ? unavailable
                                              : classificationText.grade[grade]
                                        }
                                      >
                                        {grade === 'pending'
                                          ? '…'
                                          : grade === 'unavailable'
                                            ? '—'
                                            : classificationText.grade[
                                                grade
                                              ].split(' · ')[0]}
                                      </span>
                                    )}
                                  </button>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className="control" onClick={() => void copyPgn()}>
                {text.copy}
              </button>
              <button className="control" onClick={downloadPgn}>
                {text.download}
              </button>
            </div>
            {feedback?.game === game && (
              <p role="status" className="mt-2 text-sm text-accent">
                {feedback.message}
              </p>
            )}
          </section>
          <footer className="border-t border-line pt-3">
            <a
              href="https://github.com/GolfChinnawat/chesslens/issues/new?template=bug_report.yml"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-6 items-center text-sm text-accent underline-offset-4 hover:underline"
            >
              {translate('แจ้งบั๊กบน GitHub', 'Report a bug on GitHub')}
            </a>
          </footer>
        </aside>
      </div>
    </main>
  )
}
