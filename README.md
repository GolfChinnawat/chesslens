# ChessLens

[เปิด ChessLens](https://golfchinnawat.github.io/chesslens/) เพื่อเล่นหมากรุกกับ Stockfish รีวิวเกม และฝึกจากตาที่พลาด ภาษาเริ่มต้นคืออังกฤษ เลือก **ไทย** จากเมนูภาษาเพื่อบันทึกการตั้งค่า หรือเปิด [ลิงก์ภาษาไทย](https://golfchinnawat.github.io/chesslens/?lang=th) โดยตรง

## ฟีเจอร์

| ฟีเจอร์ | วิธีใช้ |
| --- | --- |
| เล่นกับบอท | เปิด **Play Bot** เลือกสีและความยาก 1–8 ใช้ **Hint** ขอคำใบ้ หรือเปิด **Live move grades** เพื่อดูการประเมินระหว่างเล่น เกมล่าสุดบันทึกในเบราว์เซอร์และดาวน์โหลดเป็น PGN ได้ |
| รีวิวเกม | เปิด **Game Review** แล้ววาง PGN อัปโหลดไฟล์ หรือค้นหาเกมสาธารณะจาก Chess.com และ Lichess ดูกราฟ คะแนน Accuracy ป้ายคุณภาพตาเดิน และคำอธิบาย จากนั้นลองเดินใหม่ ฝึกตาที่พลาด หรือแชร์ตำแหน่งได้ |
| ฝึกเปิดเกมและโจทย์ | ฝึกไลน์จาก PGN ใน [Openings](docs/OPENING_TRAINER.md) หรือสร้าง [โจทย์จากเกมที่รีวิว](docs/PUZZLES.md) |
| เล่นกับเพื่อน | ใช้ [ห้องส่วนตัว](docs/ONLINE_ROOMS.md) ผ่านลิงก์หรือรหัสห้อง ใน Discord Activity สามารถเข้าชมกระดานและเข้าร่วมเมื่อมีที่นั่งว่างได้ |
| บัญชีและคลังเกม | เข้าสู่ระบบเพื่อ [บันทึกรีวิวและดูสถิติ](docs/ACCOUNTS.md) ฟีเจอร์บัญชี คลังออนไลน์ และห้องเล่นกับเพื่อนต้องตั้งค่า Supabase |
| ติดตั้งและเล่นออฟไลน์ | [ติดตั้ง ChessLens](docs/OFFLINE.md) แล้วเล่นกับบอทหรือเปิดรีวิวที่บันทึกในเครื่องได้เมื่อดาวน์โหลดไฟล์สำหรับออฟไลน์เสร็จ |

### ใช้หน้ารีวิว

เลือกเกมและความลึก แล้วกด **Start analysis** เลือกตาจากรายการเดิน กราฟ หรือปุ่มควบคุมกระดานได้ รวมถึงปุ่มลูกศรซ้าย/ขวา และ Home/End บนมือถือรายการเดินอยู่ใต้กระดาน ส่วนเดสก์ท็อปอยู่ในแถบด้านข้าง

ChessLens เก็บรีวิวล่าสุดได้สูงสุด 6 รายการในเบราว์เซอร์เดียวกัน ดูรายละเอียดการประเมินได้ที่ [เกณฑ์จัดประเภทตาเดิน](docs/CLASSIFICATION.md) และเปิด [หน้าทดสอบ Stockfish](https://golfchinnawat.github.io/chesslens/?view=smoke) ได้ตรงจาก URL

## รันในเครื่อง

ใช้ Node.js 20.19 ขึ้นไปในสาย 20 หรือ 22.12 ขึ้นไป พร้อม npm

```sh
npm ci
npm run dev
```

เปิด URL ที่ Vite แสดง การเล่นกับบอทและรีวิว PGN ในเครื่องใช้ได้โดยไม่ต้องตั้งค่า Supabase ถ้าจะใช้ฟีเจอร์ออนไลน์ ให้ดู [การตั้งค่าและ deploy](docs/DEPLOY.md) ส่วน [Discord Bot](discord-bot/README.md) มีขั้นตอนตั้งค่าแยกจาก Discord Activity

```sh
npm run lint
npm test
npm run build
npm run preview
```

Stockfish ทำงานใน Web Worker ด้วย WebAssembly แบบเธรดเดียว เมื่อเปิด preview ให้ลองเดินหมากและรอให้บอทตอบเพื่อเช็กว่าโหลด Worker และ WASM จาก build ได้

## Branches

เริ่มงานใหม่จาก `main` ซึ่งเป็นสาขาหลักและเป็นต้นทางของเว็บ GitHub Pages ตารางนี้อธิบายหน้าที่ของสาขาที่มีอยู่ งานที่รวมแล้วใช้งานจาก `main` ได้เลย

| Branch | ใช้ทำอะไร | สถานะ |
| --- | --- | --- |
| `main` | โค้ดหลักสำหรับทดสอบและ deploy GitHub Pages | สาขาหลัก |
| `chesslens-review-maintenance` | ภาษาอังกฤษเป็นค่าเริ่มต้น แคชรีวิว ข้อมูล PGN หน้ารีวิวบนมือถือ แยก components/hooks และอัปเดต dependencies | รวมแล้วใน [#10](https://github.com/GolfChinnawat/chesslens/pull/10) |
| `add-discord-bot` | เพิ่ม Discord Bot และไฟล์สำหรับตั้งค่าและรัน | รวมแล้วใน [#3](https://github.com/GolfChinnawat/chesslens/pull/3) |
| `discord-activity-online-rooms` | เชื่อมห้องออนไลน์ใน Discord Activity กับ Supabase | รวมแล้วใน [#4](https://github.com/GolfChinnawat/chesslens/pull/4) |
| `discord-friend-match` | ล็อบบี้และการเข้าห้องเพื่อเล่นกับเพื่อนใน Discord Activity | รวมแล้วใน [#5](https://github.com/GolfChinnawat/chesslens/pull/5) |
| `discord-match-review` | ตั้งค่าเกม เข้าชม และเปิดรีวิวใน Discord Activity | รวมแล้วใน [#6](https://github.com/GolfChinnawat/chesslens/pull/6) |
| `discord-ten-minute-clock` | เพิ่มตัวเลือกนาฬิกา 10 นาทีใน Discord Activity | รวมแล้วใน [#7](https://github.com/GolfChinnawat/chesslens/pull/7) |
| `discord-spectator-seating` | ดูรายการกระดาน เข้าชม และเข้าร่วมเมื่อมีที่นั่งว่าง | รวมแล้วใน [#8](https://github.com/GolfChinnawat/chesslens/pull/8) |
| `codex/chesslens-optimize` | ทดลองปรับประสิทธิภาพ Stockfish และหน้าเล่น/รีวิว พร้อมแก้การนำเข้าเกมสาธารณะ | ส่วนแก้การนำเข้าอยู่ใน `main` แล้ว ส่วนปรับประสิทธิภาพยังอยู่ในสาขานี้ |
| `setup/mobile-cloud-ci` | ทดลอง workflow สำหรับตรวจ lint, test และ build จาก PR | workflow นี้ยังอยู่ในสาขานี้ โดย `main` ใช้ [Check ChessLens](.github/workflows/check.yml) |

ดูรายชื่อสาขาล่าสุดที่ [GitHub Branches](https://github.com/GolfChinnawat/chesslens/branches) เมื่อ push เข้า `main` GitHub Actions จะตรวจโปรเจกต์และรัน workflow สำหรับ GitHub Pages

## เอกสาร

- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Project context](docs/AI_CONTEXT.md)
- [วิธีร่วมพัฒนาและแจ้งบั๊ก](CONTRIBUTING.md)
- [Stockfish license and source](LICENSE)
