# ChessLens Discord Bot

## เล่นบน Windows

1. ติดตั้ง Python 3.10 ขึ้นไป แล้วแตก ZIP
2. เปิด [Discord Developer Portal](https://discord.com/developers/applications) สร้าง Application แล้วเข้าเมนู Bot เพื่อสร้างหรือคัดลอก Token สำหรับบอท เก็บ Token ไว้ในเครื่องของคุณ
3. ในหน้า Installation ตั้งค่า Guild Install ด้วย scope `bot` และ `applications.commands` ให้บอทมีสิทธิ์ View Channel และ Send Messages แล้วเปิด Install Link เพื่อเชิญเข้าเซิร์ฟเวอร์ที่คุณจัดการได้
4. ดับเบิลคลิก `start.bat` ใส่ Token หลัง `DISCORD_TOKEN=` ใน Notepad แล้วกด Save และปิดหน้าต่าง ถ้าต้องการซิงก์คำสั่งกับเซิร์ฟเวอร์ทดสอบโดยเฉพาะ ใส่ Server ID หลัง `DISCORD_GUILD_ID=` ด้วย เปิด Developer Mode ใน Discord แล้วคลิกขวาเซิร์ฟเวอร์เพื่อ Copy Server ID
5. เปิดหน้าต่างบอทค้างไว้ แล้วลองพิมพ์คำสั่งในห้อง Discord

## คำสั่ง

| คำสั่ง | ใช้ทำอะไร |
|---|---|
| `/challenge player:@เพื่อน` | ให้เพื่อนกดรับภายใน 90 วินาที ผู้ท้าเล่นขาว |
| `/move notation:e4` | เดินในเกมที่ท้าเพื่อน รองรับ SAN และ UCI เช่น e2e4 |
| `/teamchess seconds:30` | ให้ทั้งห้องเล่นขาวร่วมกัน บอทตอบฝั่งดำ |
| `/vote notation:e4` | โหวตหนึ่งเสียงต่อคน เปลี่ยนเสียงได้ก่อนครบเวลา ผลเสมอใช้การสุ่มจากตาที่ได้เสียงสูงสุด |
| `/board` | ดูตำแหน่งปัจจุบัน |
| `/endchess` | ผู้เริ่มเกมโหวต ผู้เล่นในเกมท้าเพื่อน หรือผู้ดูแลห้องจบเกมได้ |

เล่นได้หนึ่งเกมต่อห้อง เกมเก็บในหน่วยความจำและเริ่มใหม่เมื่อปิดบอท ปุ่มเปิด ChessLens เข้าหน้าเว็บหลัก ส่วนกระดานของเกมท้าเพื่อนอยู่ใน Discord

บอทพื้นฐานจะเลือกจากตาเดินที่ถูกกติกาโดยให้คะแนนการกินหมาก การเลื่อนขั้น และการรุก หากต้องการ Stockfish ให้ดาวน์โหลดตัวโปรแกรมจาก [Stockfish](https://stockfishchess.org/download/) ใส่พาธเต็มของไฟล์รันหลัง `STOCKFISH_PATH=` ใน `.env` และเปิดบอทใหม่

บน macOS/Linux ให้สร้าง `.env` จาก `.env.example` แล้วใช้ `python3 -m venv .venv`, `source .venv/bin/activate`, `python -m pip install -r requirements.txt` และ `python bot.py`
