# StudySync / ĐồngHành — Tổng hợp tính năng & ý tưởng phát triển

> Tài liệu tổng hợp toàn bộ tính năng đang có của dự án (đọc từ mã nguồn: `BAITHI/web_app.py`, `DongHanh/app.py`, `BAITHI/README.md`, các service và test) kèm danh sách ý tưởng phát triển.

---

## 1. Tổng quan dự án

Workspace gồm 2 ứng dụng liên quan nhau:

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| `BAITHI/` (StudySync) | FastAPI + Jinja2 templates + React/Vite (`web-client/`) | Ứng dụng chính: theo dõi việc học cho học sinh & phụ huynh, PWA + push notification |
| `BAITHI/backend/server.py` | FastAPI | API phụ cho thiết bị di động: đăng ký token FCM, gửi/xem trước thông báo |
| `DongHanh/app.py` | FastAPI thuần | Bản đăng nhập đơn giản hơn: lưu tài khoản học sinh/phụ huynh vào JSON, session cookie, PBKDF2 |
| `BAITHI/parent_app.py` | Streamlit | Dashboard phụ huynh độc lập (bản cũ) |
| Hạ tầng | Render (web + worker) + Neon Postgres + Vercel (frontend) + GitHub Actions (cron) | Deploy CI/CD |

---

## 2. Tính năng đang có

### 2.1. Tài khoản & xác thực (StudySync)
- Đăng ký / đăng nhập / đăng xuất với **JWT bearer token** (lưu localStorage phía React client).
- **3 vai trò**: học sinh (`student`), phụ huynh (`parent`), quản trị (`owner`).
- **Hash mật khẩu PBKDF2**, có script `migrate_passwords.py` chuyển mật khẩu cũ.
- **Phiên có `session_version`**: đổi mật khẩu hoặc bị khóa → mọi phiên đang mở mất hiệu lực ngay.
- **PIN phụ (secondary PIN)**: đặt PIN và bật/tắt đăng nhập bằng PIN.
- **Cập nhật hồ sơ**: họ tên, lớp, avatar, đổi mật khẩu (`/account`).
- **Bắt cập nhật định danh** khi tài khoản cũ không đạt chính sách (form `identity`), giữ nguyên lịch học, nhiệm vụ, liên kết phụ huynh, token push khi đổi username.
- **Bot kiểm duyệt username & lớp**:
  - Username 6–20 ký tự, bắt đầu bằng chữ, chỉ chữ không dấu/số/`_`, chặn tên hệ thống/spam/từ không phù hợp (`username_policy.py`).
  - Lớp chỉ nhận `6/1` → `9/3`.
  - Quét ngay khi đăng ký/đăng nhập, quét theo cron GitHub Actions mỗi 15 phút, owner bật/tắt và xem cảnh báo trong trang quản trị.
  - Gợi ý username dựa trên họ tên.

### 2.2. Học tập (học sinh)
- **Thời khóa biểu**: CRUD từng tiết (`/api/schedule/slot`), cập nhật hàng loạt (`/api/schedule/slots`), xóa tiết.
- **Tạo thời khóa biểu từ ảnh (AI)**: gửi ảnh lên **Gemini Flash** (`backend/timetable_ai.py`), giới hạn 8 MB, ép JSON schema, trả về bản xem trước — chỉ lưu khi bấm nút. Tự ẩn nếu chưa cấu hình `TIMETABLE_GEMINI_API_KEY`.
- **Nhiệm vụ / bài tập**: tạo, sửa, hoàn thành, xóa (`/api/assignments`), có mức ưu tiên, ngày giờ hạn theo giờ Việt Nam.
- **Dashboard học sinh** (`/student`): lịch học sắp tới, bài sắp đến hạn, tiến độ tuần.
- **Dashboard phụ huynh** (`/parent`): tổng hợp dữ liệu các con đã liên kết — lịch, deadline, tỷ lệ hoàn thành, bài chờ làm.
- **Thông báo trong app**: `/api/notifications` liệt kê việc cần quan tâm.
- **Ghi nhận sự kiện nhiệm vụ**: `/api/assignments/{id}/events` (lịch sử thao tác trên từng nhiệm vụ).

### 2.3. Liên kết phụ huynh – học sinh
- Phụ huynh gửi **yêu cầu liên kết** học sinh (`/api/parent/link-student`).
- Học sinh xem và **chấp nhận/từ chối** yêu cầu (`/api/student/link-requests`).
- Phụ huynh xem danh sách con (`/api/parent/children`) và **cập nhật hồ sơ học sinh** theo đúng quyền (`/api/parent/student`).
- Lưu yêu cầu trong `data/link_requests.json` / Postgres.

### 2.4. Thông báo & push (FCM)
- **Firebase Cloud Messaging (V1)** trên web + mobile, VAPID key, service worker `firebase-messaging-sw.js` phục vụ cùng domain.
- Đăng ký / gỡ đăng ký thiết bị web (`/api/push/register`, `/api/push/unregister`) và **mobile token** (`/api/push/register-mobile`, `/device/register` ở backend mobile).
- **Quản lý thiết bị**: xem danh sách thiết bị đã đăng ký, xóa từng thiết bị.
- **Gửi thông báo thử** cho tài khoản.
- **Nhắc hạn tự động** bởi tiến trình riêng `reminder_worker.py`, quét mỗi 60 giây tại các mốc **1 ngày / 1 giờ / 10 phút / 5 phút** trước hạn.
- **Cài đặt nhắc cho người dùng**: chọn mốc nhắc, tắt riêng nhắc hạn / nhắc lịch, **giờ yên lặng**, tùy chọn "Báo khi học sinh hoàn thành bài".
- **Push tức thời khi**: thêm/hoàn thành nhiệm vụ, thay đổi thời khóa biểu.
- **Advisory lock** (Postgres) / file lock (SQLite) chia sẻ giữa worker, cron GitHub Actions (chạy mỗi phút — `desktop-push-reminders.yml`) và endpoint `/api/internal/push-due` → mỗi mốc nhắc chỉ gửi đúng một lần.
- **Giám sát gửi**: `/api/push/status` (lịch sử gửi, số thiết bị, token hết hạn đã dọn, lỗi gần nhất), `/api/push/health` (tóm tắt, đếm lỗi liên tiếp), cảnh báo vào log khi FCM lỗi liên tiếp.

### 2.5. Quản trị (owner)
- Đăng nhập riêng tại `/owner` (biến `OWNER_USERNAME`/`OWNER_PASSWORD`, không tạo qua form).
- **Tổng quan thống kê**: thống kê thao tác tính năng thành công (`feature_usage.json`), `/api/owner/reports`.
- **Quản lý người dùng**: xem danh sách (không trả mật khẩu), **khóa/mở khóa**, **xóa tài khoản**, sửa họ tên/lớp.
- **Đọc hòm thư góp ý / báo lỗi** của người dùng (`feedback_service.py`).
- **Quản lý bot kiểm duyệt username**: bật/tắt, quét ngay, xem & đánh dấu đã xem cảnh báo.
- Cron quét username qua GitHub Actions `username-policy-scan.yml` với secret `USERNAME_BOT_CRON_SECRET`.

### 2.6. PWA & đa nền tảng
- **Manifest PWA** + bộ icon đầy đủ (72→512, maskable, apple-touch-icon) — script `make_pwa_icons.py`.
- Cài được như app trên Android/ desktop; iOS cần "Thêm vào Màn hình chính" (iOS 16.4+).
- Frontend **React + Vite** (`web-client/`) deploy Vercel, gọi API Render qua `VITE_API_BASE_URL`, proxy dev `/api` → localhost:8000.
- **CORS cấu hình qua biến môi trường** `STUDYSYNC_CORS_ORIGINS` (chặn wildcard), có test CORS.

### 2.7. Lưu trữ & hạ tầng
- **Kho lưu trữ kép**: có `STUDYSYNC_DATABASE_URL` → Neon Postgres; không có → file JSON/SQLite local (cùng một codebase).
- Script **migrate một lần** `migrate_to_postgres.py` (không ghi đè, chạy lại an toàn).
- **Repository pattern** `database/study_repository.py`, tách dữ liệu theo **username chủ sở hữu** (cô lập dữ liệu từng user, có test riêng).
- Xử lý file JSON lỗi (báo lỗi thay vì coi là rỗng), migrate tài khoản legacy của DongHanh một lần.
- **Render**: web service + reminder worker (`render.yaml`), auto-deploy khi push `main`, deploy hook qua GitHub Actions.
- **Health check**: `/health`, `/health/data` (backend, số user, có session secret).
- GitHub Actions: `render-deploy.yml`, `web-smoke-test.yml`, `desktop-push-reminders.yml`, `username-policy-scan.yml`.

### 2.8. Bảo mật
- Secret qua biến môi trường: `STUDYSYNC_SESSION_SECRET`, `STUDYSYNC_OWNER_SECRET`, Firebase service account, VAPID, cron secrets, Gemini key.
- **Giới hạn request body** (DongHanh: 16 KB), **chống brute-force đăng nhập** (5 lần / 300 giây), session cookie ký + TTL 8 giờ, cache tài khoản theo mtime.
- Token JWT có hạn; secret không bao giờ đưa vào `VITE_*` hay bundle frontend.
- Không cache API cá nhân hóa trên CDN; dữ liệu trẻ em được giữ tối thiểu.

### 2.9. DongHanh (app nhỏ độc lập)
- Trang login (học sinh / phụ huynh tách file `accounts2.json` / `accounts3.json`, đọc thêm `accounts.json` cũ).
- Dashboard chính `Main/index.html`, chức năng phụ huynh `ChucnangPH.html`, **thời khóa biểu** và **thông tin cá nhân** tĩnh trong `Chucnang/`.
- Mật khẩu PBKDF2 200.000 vòng, phiên cookie ký có TTL, ghi file atomically + cache theo mtime, chống brute-force.

### 2.10. Kiểm thử
- 12 bộ pytest: auth, data storage, db, repository, timetable AI, username policy, owner admin, password hashing, account reports, notification service, user data isolation, CORS web client.

---

## 3. Ý tưởng phát triển

### 3.1. Học tập & nhiệm vụ
1. **Streak & huy hiệu** (đã ghi trong lộ trình README): chuỗi ngày hoàn thành bài, badge động viên, bảng xếp hạng lớp (an toàn, không lộ thông tin).
2. **Biểu đồ tiến độ theo tuần/tháng**: thời gian học, số bài hoàn thành, so sánh các môn.
3. **Flashcard gắn với môn học** + thuật toán lặp ngắt quãng (spaced repetition / SM-2).
4. **Ghi chú bài học** gắn với môn/nhiệm vụ, hỗ trợ markdown, đính kèm ảnh.
5. **Pomodoro / đồng hồ học tập** tích hợp: đếm thời gian tập trung, ghi vào thống kê, nhắc nghỉ.
6. **Kỳ thi / kiểm tra**: tạo sự kiện thi có nhắc riêng, đếm ngược, thống kê điểm.
7. **Mục tiêu tuần/tháng**: đặt mục tiêu số bài, tiến độ %, thông báo khi đạt/trượt.
8. **Lặp lại nhiệm vụ** (hằng ngày/tuần), nhập nhanh nhiều bài cùng lúc.
9. **Tự động sinh nhiệm vụ từ thời khóa biểu** ("ôn bài sau tiết X").
10. **Nhập đề/đáp án, ngân hàng câu hỏi** + quiz trắc nghiệm tự luyện.
11. **AI tạo câu hỏi ôn tập** từ chủ đề/môn học (Gemini đã có sẵn key).
12. **AI phân tích chủ đề yếu**: gợi ý "nên ôn gì" dựa trên bài trễ/điểm thấp (lộ trình dài hạn của README).

### 3.2. Thời khóa biểu & AI
13. **OCR dự phòng** khi Gemini lỗi (Tesseract) để tính năng ảnh không phụ thuộc một nhà cung cấp.
14. **Xuất thời khóa biểu ra ảnh/PDF/Google Calendar (iCal)**.
15. **Sửa trực tiếp trên bảng xem trước** trước khi lưu (hiện chỉ xem trước rồi lưu).
16. **Nhiều thời khóa biểu** (học kỳ 1/học kỳ 2, chuyển đổi theo ngày).
17. **Phát hiện trùng tiết / cảnh báo lịch bất thường** sau khi import.
18. **Nhắc tiết học trước 5–10 phút** trên từng thiết bị, tùy chọn theo tiết.

### 3.3. Phụ huynh – học sinh
19. **Liên kết nhiều phụ huynh – nhiều học sinh** (mẹ + bố cùng theo dõi).
20. **Mã mời 6 số** thay cho tìm username, dễ dùng cho học sinh tiểu học.
21. **Bình luận/phần thưởng của phụ huynh** trên từng nhiệm vụ hoàn thành ("Con làm tốt lắm!").
22. **Báo cáo tuần gửi về phụ huynh** (push/tổng hợp 7 ngày).
23. **Chế độ "khen – nhắc" có kiểm soát**: phụ huynh gửi lời nhắc, học sinh nhận như notification; hạn chế spam bằng quota.
24. **Nhật ký cảm xúc / tâm trạng hằng ngày** của học sinh, phụ huynh xem biểu đồ.

### 3.4. Thông báo
25. **Email notification** (Resend/SendGrid) cho phụ huynh không dùng smartphone.
26. **SMS** qua nhà cung cấp VN cho mốc nhắc quan trọng.
27. **Lịch sử thông báo trong app** (đọc/chưa đọc, đánh dấu, xóa).
28. **Nhóm thông báo & độ ưu tiên** (im lặng/báo rung theo loại).
29. **Nhắc lịch động theo giờ yên lặng đã cấu hình** (đã có khung, mở rộng rule theo thứ/ngày).
30. **Zalo OA / Telegram bot** làm kênh nhắc thay thế phổ biến ở VN.

### 3.5. Tài khoản & quản trị
31. **Đăng nhập Google/GitHub (OAuth)** và "Đăng nhập bằng QR" từ mobile app.
32. **2FA bằng TOTP** thay cho/bên cạnh PIN.
33. **Khôi phục mật khẩu qua email/SMS**.
34. **Admin dashboard nâng cao**: biểu đồ tăng trưởng user, tính năng dùng nhiều nhất, user ngủ đông, export CSV.
35. **Gửi thông báo broadcast** tới tất cả user (thông báo bảo trì, tính năng mới) từ trang owner.
36. **Audit log** mọi thao tác owner (ai khóa user nào, khi nào).
37. **Soft-delete + thùng rác** cho tài khoản thay vì xóa cứng.
38. **Cảnh báo tự động khi một lớp có nhiều bài trễ** (cho owner/GVCN).

### 3.6. Mobile app
39. **Ứng dụng Android/iOS thật** (React Native / Flutter) dùng lại `backend/server.py` đã có `/device/register`, `/notifications/*` — hiện backend mobile đã chuẩn bị sẵn.
40. **Widget màn hình chính** hiển thị tiết học tiếp theo & bài sắp hạn.
41. **Thông báo tương tác** ("Đã hoàn thành" ngay từ notification).
42. **Chế độ offline** — cache thời khóa biểu/nhiệm vụ, sync khi có mạng (PWA cũng có thể làm trước bằng service worker cache + IndexedDB).

### 3.7. Kỹ thuật & hạ tầng
43. **Rate limiting chung** (slowapi) cho toàn bộ API, không chỉ login.
44. **Redis cache** cho dashboard hot-path khi user nhiều; connection pooling kiểm tra cho Neon.
45. **Chuyển sang Alembic migration** thay vì tạo bảng ad-hoc trong code.
46. **OpenAPI/Swagger docs** chính thức + Postman collection cho mobile team.
47. **WebSocket/SSE** cho cập nhật real-time (phụ huynh thấy con hoàn thành bài ngay không cần reload).
48. **Đo lường & giám sát**: Sentry (lỗi), uptime báo cáo, metrics Prometheus.
49. **CI chạy pytest + frontend build trên mọi PR** (hiện đã có smoke test, mở rộng coverage gate).
50. **E2E test Playwright** cho luồng đăng nhập → tạo bài → push.
51. **Backup định kỳ Neon** + script restore tự động, thử nghiệm phục hồi hàng tháng.
52. **Đa ngôn ngữ** (VI/EN) qua i18n cho client React.
53. **Dark mode** và chế độ "yên tĩnh học tập" (giảm màu, che thông báo).
54. **Accessibility audit** (WCAG): contrast, keyboard navigation, screen reader.
55. **Nâng cấp session**: refresh token + token xoay, giảm rủi ro token localStorage bị đánh cắp (hoặc chuyển sang httpOnly cookie).
56. **Dọn token push hết hạn tự động theo lịch** + thống kê tỉ lệ gửi thành công trên trang owner.
57. **Migration sạch JSON → Postgres idempotent** với checkpoint, phục vụ khi dữ liệu lớn hơn 0.5 GB của Neon free.
58. **Feature flag** đơn giản (file/env) để bật/tắt tính năng mới cho từng nhóm user trước khi ra mắt toàn bộ.

---

## 4. Đề xuất ưu tiên (gợi ý)

| Mức | Ý tưởng | Lý do |
|---|---|---|
| Nhanh, giá trị cao | Streak + biểu đồ tuần (#1, #2), lịch sử thông báo trong app (#27), khen/nhắc phụ huynh (#21) | Dùng lại dữ liệu hiện có, giữ user quay lại |
| Trung hạn | Offline PWA (#42), OAuth Google (#31), báo cáo tuần phụ huynh (#22), AI tạo câu hỏi ôn tập (#11) | Khai thác Gemini + FCM sẵn có |
| Dài hạn | Mobile app thật (#39), WebSocket real-time (#47), AI phân tích điểm yếu (#12), i18n + dark mode (#52, #53) | Mở rộng nền tảng khi user tăng |
