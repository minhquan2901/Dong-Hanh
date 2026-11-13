# Kế hoạch tối ưu và triển khai StudySync đa ngôn ngữ

## 1. Mục tiêu và nguyên tắc

Tối ưu StudySync bằng cách giữ Python/FastAPI làm khung HTTP, auth, validation và orchestration; giữ React/Vite làm giao diện; gọi Rust native module cho phần xử lý sâu/CPU-bound đã được đo; chỉ dùng C++ làm kernel hẹp bên dưới Rust khi benchmark hoặc dependency cụ thể chứng minh cần thiết. Không chuyển API sang Axum như mục tiêu mặc định.

### Phạm vi

- **Ưu tiên chuyển đổi:** API và dịch vụ của `BAITHI/`; tiếp tục phục vụ giao diện React/Vite hiện tại từ Vercel/Render.
- **Tính năng phải được kiểm kê/parity trước khi thay thế:** xác thực học sinh/phụ huynh/owner; hồ sơ, PIN và chính sách username/lớp; liên kết phụ huynh-học sinh; thời khóa biểu và nhập ảnh bằng Gemini; bài tập, sự kiện bài tập và dashboard; notification/push web-mobile, nhắc deadline/lịch; quản trị, báo cáo, góp ý; PWA, danh mục tài liệu và các API mobile.
- `DongHanh/` là ứng dụng HTTP server/HTML riêng (dùng `SimpleHTTPRequestHandler`), còn `BAITHI/parent_app.py` là dashboard Streamlit cũ. Giữ nguyên trong repo trong giai đoạn chuyển đổi; trước khi kết thúc cần quyết định rõ từng ứng dụng được thay bằng tính năng StudySync, giữ read-only hay ngừng deploy. Không xóa dữ liệu/tài khoản của chúng trong lúc migration.
- Giữ lịch sử Git, API contract và dữ liệu hiện tại. FastAPI tiếp tục phục vụ public traffic; Rust/C++ không tự mở endpoint public trong kiến trúc đích.
- Không chuyển tất cả tính năng sang Rust cùng lúc, không chạy hai writer lên cùng dữ liệu và không thêm ngôn ngữ/thư viện chỉ vì benchmark lý thuyết.

### Các điều chỉnh quan trọng so với prompt ban đầu

- Mốc 16 ngày không phù hợp nếu viết lại hàng chục nhóm API. Với hướng hybrid mới, có thể hoàn thành PyO3 proof-of-integration trong **1–2 tuần**; chỉ ước tính tiếp giai đoạn production sau khi profiling chọn được hàm pilot và đo được lợi ích.
- Không cam kết uptime 24/7 hoặc phản hồi dưới 50 ms bằng Render Free. Free service có thể ngủ/cold start; latency phải được đo từ Việt Nam trên dịch vụ thật, tách cold start khỏi thời gian xử lý nóng.
- Không giả định Docker image sẽ nặng 15–20 MB, cũng không giả định Alpine tương thích thuận tiện với mọi dependency. Chốt base image và dung lượng sau khi build/probe thực tế.
- Frontend React/Vite đã có luồng nghiệp vụ, PWA, push và triển khai Vercel. Chuyển sang Leptos không phải điều kiện để tối ưu API; giữ crate Leptos hiện có như spike, chưa thay frontend production.
- Ưu tiên giữ API contract và database hiện hữu trong đợt đầu. Chuẩn hóa schema là công việc riêng, không gộp với việc đổi ngôn ngữ và đổi giao diện.
- Tốc độ tải web thường chịu ảnh hưởng nhiều bởi cold start, round-trip mạng, DB, số request và kích thước asset. C++ không giúp các đoạn chờ Neon/Gemini/FCM.

## 2. Kiến trúc đích đề xuất

```text
Người dùng
   └── React/Vite PWA (Vercel; giữ nguyên)
	 └── HTTPS API
		 └── Python/FastAPI (HTTP, auth, validation, orchestration, DB I/O)
			 ├── Neon/PostgreSQL (một nguồn dữ liệu duy nhất)
			 ├── Python: Gemini/FCM adapters, repository và worker hiện tại
			 └── Rust native module (PyO3/maturin, batch compute)
				 └── C++ kernel qua C ABI/cxx, chỉ nếu benchmark yêu cầu

FastAPI giữ public API; Rust/C++ không tự mở endpoint public.
```

Cargo workspace giữ `shared/` và một crate native `cdylib` cho PyO3. `backend/` Axum và `frontend/` Leptos hiện tại chỉ là spike kỹ thuật, không phải production route. React/Vite vẫn là frontend production; FastAPI tiếp tục là framework backend.

Đây là cấu trúc đích logic; không yêu cầu chuyển/xóa thư mục Python. Rust native module không tự tạo pool hoặc schema database trong pilot này.

### Trách nhiệm các crate

- `shared`: DTO và API contract dùng chung trong Rust, có fixture tương thích JSON hiện tại. Không đưa secret, SQL row hoặc quyền hạn vào client.
- `native-core` (đích): Rust `cdylib` gọi từ Python qua PyO3/maturin. Nhận dữ liệu đã validate, ưu tiên hàm thuần/batch; không giữ session, secret hay state và không tự truy cập DB.
- `backend/` Axum hiện tại: spike để xác nhận toolchain/router/HTTP contract; không đưa vào production nếu FastAPI là khung chính.
- `BAITHI/web-client`: tiếp tục React/Vite; đổi base URL/route theo giai đoạn, không rewrite UI trong đợt tối ưu backend.
- `BAITHI/`: FastAPI giữ public routes, auth, role checks, DB I/O, Gemini/FCM và orchestration.
- C++ chỉ là thư viện nội bộ Rust qua C ABI/cxx khi có workload CPU-bound cụ thể. Không mở service riêng cho CRUD.

### Công nghệ dự kiến

- Rust stable, Cargo workspace, `serde`, PyO3 + maturin cho native Python extension. Axum chỉ dùng cho spike HTTP, không phải framework public mặc định.
- Frontend production: React/Vite hiện tại. Leptos/Trunk được build để xác nhận spike, không chặn chuyển API và không deploy trước khi được duyệt.
- Python hiện tại: FastAPI, Gemini/FCM, repositories, scripts và fallback; gọi Rust theo batch khi benchmark chứng minh có lợi.
- C++: chưa thêm binding trước profiling; nếu cần, giữ một FFI boundary Rust↔C++ thay vì gọi native qua nhiều lớp.
- Push: Firebase Admin/FCM REST adapter phía backend; service worker và manifest vẫn là asset frontend. Không đưa service account, private VAPID, database URL hay secret vào WASM, JS hoặc biến build public.
- Thư viện cụ thể phải được chốt bằng spike compile nhỏ ở cả native và WASM trước khi triển khai logic lớn.

## 3. Kiểm kê hiện trạng cần giữ

### Backend và endpoint

API chính ở `BAITHI/web_app.py` có khoảng 67 route, gồm:

- Auth, PIN, identity và profile: `/api/auth/*`, `/api/security/*`, `/api/profile*`.
- Dashboard, notification, lịch, nhập lịch từ ảnh, bài tập và event: `/api/dashboard/*`, `/api/notifications`, `/api/schedule/*`, `/api/assignments*`.
- Quan hệ phụ huynh/học sinh: `/api/parent/*`, `/api/student/link-requests*`.
- Owner, username moderation, báo cáo/góp ý: `/api/owner/*`, `/api/reports`.
- Push và vận hành: `/api/push/*`, `/api/internal/*`, `/health`, `/health/data`.

`BAITHI/backend/server.py` còn có API đăng ký thiết bị/thông báo cho client mobile. Lập OpenAPI snapshot và bảng endpoint trước khi viết lại; kiểm tra riêng các route nội bộ hiện yêu cầu cron secret, các route nhạy cảm cần phiên đăng nhập, và CORS đang chỉ cho phép origin cần thiết.

### Dữ liệu

- PostgreSQL/Neon là kho production hiện tại. `studysync_documents` lưu một số dữ liệu dạng JSONB (tài khoản, link requests, báo cáo, trạng thái push/usage và các document liên quan).
- `schedule`, `assignments`, `assignment_events` là dữ liệu quan hệ; local/test còn dùng SQLite và JSON.
- Có script chuyển local lên Postgres `BAITHI/migrate_to_postgres.py`; dữ liệu và schema tiếp tục do Python hiện tại sở hữu, không đổi DB trong FFI pilot.
- Giữ các bất biến: mọi lịch/bài tập thuộc đúng học sinh; parent chỉ xem con đã liên kết; đổi tên tài khoản phải cập nhật khóa sở hữu, liên kết, token và trạng thái nhắc; múi giờ nghiệp vụ là `Asia/Ho_Chi_Minh`; trạng thái nhắc được gửi tối đa một lần cho mỗi mốc.

### Kiểm thử và vận hành hiện tại

- Có 12 module pytest cho auth, storage, DB, repository, AI timetable, notification, owner, password, username policy, CORS và cô lập dữ liệu. Performance report ghi nhận baseline 89 passed, 16 skipped cho StudySync tại thời điểm đo; chạy lại trên commit hiện tại trước khi dùng làm chuẩn migration.
- Render hiện khai báo static site, FastAPI web service và reminder worker trong `render.yaml`; frontend hiện còn có thể deploy trên Vercel.
- Giữ các GitHub Actions hiện hữu trong thời gian chuyển; xác định workflow nào còn cần cho deploy, nhắc việc và quét username sau khi worker Rust thay thế.

## 4. Lộ trình thực hiện

### Giai đoạn 0 — Chốt baseline và rủi ro (3–5 ngày)

**Công việc**

1. Ghi commit/branch hiện tại, chạy toàn bộ pytest và `npm run build`; lưu kết quả, API OpenAPI JSON, cấu hình môi trường theo tên biến (không ghi giá trị secret).
2. Lập ma trận feature → API → bảng/document → vai trò/authorization → test. Bổ sung danh sách API mobile và các luồng web push/PWA.
3. Kiểm kê schema Neon, số dòng/bản ghi theo loại, JSON document keys, tài khoản legacy, index, dữ liệu không có owner và cách backup/restore. Thử restore ở môi trường không production.
4. Chốt quyết định phạm vi `DongHanh/` và Streamlit; chỉ giữ trạng thái legacy đến khi có quyết định dựa trên parity, không tự động gộp dữ liệu/tài khoản.
5. Đo baseline bằng `Server-Timing`, browser waterfall và CPU profiling khi dịch vụ nóng/sau idle; xác định bottleneck là CPU, DB, network hay cold start trước khi chọn Rust/C++.

**Đầu ra / cổng hoàn thành**

- API/feature/data inventory, OpenAPI snapshot, test baseline, danh sách biến môi trường và tài liệu rollback.
- Có backup kiểm tra được và người thực hiện biết cách phục hồi; không bắt đầu ghi vào production từ Rust trước khi đạt mục này.

### Giai đoạn 1 — Khóa scaffold và Python/Rust boundary (3–5 ngày)

**Công việc**

1. Chạy `cargo fmt --check`, Rust tests, WASM/Trunk spike; xác nhận Axum health server chỉ là smoke test, không phải đích backend.
2. Tạo PyO3/maturin hello-module thử import được trong Python cùng phiên bản đang deploy; không import native package bắt buộc khi extension chưa cài.
3. Chốt boundary contract: primitive/typed batch in, typed result out; giới hạn input, xử lý lỗi rõ ràng, không truyền session/secret/DB connection qua FFI.
4. Chạy baseline API/browser và CPU profiling trước khi chọn hàm pilot; dùng `Server-Timing` đã có để tách app processing với network/Render, bổ sung benchmark function-level cho CPU.
5. Giữ React/Vite build, FastAPI routes, Neon schema và production deploy hiện tại không đổi.

**Đầu ra / cổng hoàn thành**

- Native extension build/import được trong dev; fallback Python và contract/parity tests pass.
- Frontend, public API, DB schema và production traffic không đổi trong giai đoạn spike.

### Giai đoạn 2 — Tạo Rust native module và đo tích hợp (1–2 tuần)

**Thứ tự triển khai**

1. Tạo crate native Rust `cdylib` với PyO3/maturin và một API nhỏ, thuần, nhận batch dữ liệu đã validate. Không mở public HTTP route mới.
2. Tạo Python adapter có feature flag/import tùy chọn để ứng dụng vẫn chạy nguyên vẹn nếu extension chưa cài hoặc lỗi; fallback Python phải giữ nguyên output.
3. Chọn đúng một hàm hiện hữu làm pilot sau profiling (ví dụ aggregate/report với batch đủ lớn); không chuyển CRUD, auth, SQL hay Gemini/network wait sang Rust.
4. Viết parity tests Python↔Rust cho dữ liệu rỗng, dữ liệu biên, timezone/rounding nếu liên quan; benchmark cùng input trên release build, tính cả chuyển đổi Python↔Rust và overhead call.
5. Tích hợp vào FastAPI chỉ khi output tương đương và p95 đầu-cuối cải thiện theo ngưỡng đã thống nhất; nếu không, giữ extension là prototype hoặc bỏ pilot.
6. Giữ Gemini, FCM, repositories và reminder worker hiện tại trong Python. Không gọi Rust và Python qua HTTP nội bộ cho một đoạn tính toán đồng bộ nhỏ.

**Chiến lược dữ liệu**

- Python hiện tại tiếp tục là chủ sở hữu DB connection, transaction và write path; native module nhận snapshot/batch có kích thước giới hạn.
- Chưa thêm SQLx hoặc schema migration vào Rust pilot. Tránh duy trì hai pool và hai implementation DB khi mục tiêu là tăng tốc tính toán nội bộ.
- Nếu sau này có lý do chuyển DB access, đó là ADR/giai đoạn riêng với staging, backup, migration và rollback; không gộp vào FFI pilot.

**Đầu ra / cổng hoàn thành**

- FastAPI behavior không đổi khi extension tắt; Rust và Python cho kết quả parity trên fixture.
- Có số đo benchmark release gồm input size, warm-up, p50/p95, memory và overhead FFI; chỉ bật feature nếu đạt ngưỡng lợi ích đã chọn.
- Cơ chế fallback, lỗi import và lỗi native không làm app/API mất khả dụng; không đưa secrets hoặc dữ liệu không cần thiết qua boundary.

### Giai đoạn 3 — Nối React hiện tại và tối ưu đầu-cuối (1–2 tuần)

**Công việc**

1. React/Vite và FastAPI tiếp tục là đường production trong native pilot; không cần đổi base URL hay route cho FFI.
2. Giữ PWA, service worker, FCM, optimistic updates, cache và deep link; không dùng `localStorage` role/user object làm quyền truy cập, không cache API cá nhân hóa qua CDN.
3. Tối ưu waterfall, số request, payload, asset và render theo browser trace; xử lý nút thắt I/O/network ở đúng lớp thay vì chuyển nó sang Rust/C++.
4. Leptos hiện là spike tùy chọn. Chỉ cân nhắc thay React sau khi so build size, startup, UX, accessibility và chi phí bảo trì.
5. C++ decision gate: profiling release phải chỉ ra kernel CPU-bound có thư viện/thuật toán phù hợp. Nếu cần, nối C++ bên trong Rust qua C ABI/cxx, giữ PyO3 là boundary duy nhất với Python; đo tổng overhead Python→Rust→C++ và không đưa vào production nếu p95 không cải thiện.

**Đầu ra / cổng hoàn thành**

- React Preview/build và FastAPI routes không đổi; browser smoke desktop/mobile không có CORS, console error, failed request hoặc deep-link regression.
- Parity matrix tập trung vào hàm Python/Rust đã chọn, không chuyển endpoint public trong pilot.
- Có quyết định bằng số liệu cho Leptos/C++; mặc định không rewrite UI và không thêm C++ nếu chưa chứng minh hiệu quả.

### Giai đoạn 4 — Đóng gói Python/Rust và deploy an toàn (3–5 ngày)

**Công việc**

1. Build extension wheel qua maturin cho đúng phiên bản Python/OS của Render; không compile C++/Rust dependency production trên máy dev rồi chép binary không tương thích.
2. Deploy staging FastAPI như hiện tại, extension bật bằng feature flag; giữ fallback Python và đường tắt flag ngay lập tức.
3. React/Vite, API URL, Neon schema, auth, worker schedule và public routes không đổi trong lần deploy native đầu tiên.
4. Theo dõi error/latency/memory và tỷ lệ fallback; so sánh cùng workload với extension bật/tắt, kể cả cold start và thời gian import module.
5. Rollback bằng tắt feature flag hoặc quay lại wheel Python-only; chỉ dọn fallback sau nhiều vòng release và có số liệu ổn định.

**Đầu ra / cổng hoàn thành**

- Public API, DB ownership và worker không đổi; rollback extension độc lập không cần schema restore hay đổi domain.
- Có dashboard/ghi nhận SLO thực tế. Chỉ tuyên bố uptime/latency mục tiêu theo số đo và gói dịch vụ thực tế.

## 5. Kiểm thử bắt buộc

- **Native integration:** Rust/Python parity, empty/boundary/large batch, Unicode, numeric rounding, panic/error mapping, thread safety, fallback khi import lỗi; đo overhead FFI.
- **Auth/security:** password/PIN, session expiry/revocation, owner riêng, role checks, CORS, body limit, rate limit, internal cron secret, không log secret/PII nhạy cảm.
- **Cô lập dữ liệu:** student A không đọc/sửa/xóa lịch/bài của B; parent chỉ xem học sinh đã liên kết; owner mutations cập nhật đồng bộ dữ liệu liên quan.
- **Data ownership:** extension không tự đọc/ghi DB, không nhận secret/session và không thay đổi quyền truy cập; Python giữ transaction và source of truth.
- **Notifications:** milestone và quiet hours, dedup hai worker, token invalidation, retry, disabled preferences, test với FCM emulator/mock; thiết bị thật cho web push/iOS/Android.
- **Web:** đăng ký/đăng nhập/logout/refresh, tạo và hoàn thành bài, sửa lịch, import ảnh preview, liên kết parent/student, owner, PWA install/deep-link, mobile viewport.
- **Deploy:** wheel tương thích OS/Python, import trong Render staging, FastAPI fallback, cold start, memory, feature flag rollback, Vercel React build/rewrite/cache headers.

## 6. Checklist khởi động ngay

1. Chọn commit ổn định làm baseline; lưu kết quả pytest, frontend build và OpenAPI snapshot.
2. Xác nhận Neon backup/restore và staging database; thống kê schema/document keys mà không đưa dữ liệu cá nhân vào tài liệu.
3. Chốt bằng văn bản phạm vi DongHanh, Streamlit, mobile API và mức parity cần có trước cutover.
4. Trong Developer Command Prompt, xác nhận Rust/Trunk toolchain; hiện Axum/Leptos health spike chỉ chứng minh toolchain hoạt động.
5. Hoàn thiện PyO3/maturin proof-of-integration cùng Python đang dùng; giữ extension optional và có fallback.
6. Đo `Server-Timing`, browser waterfall và CPU profile; chọn một phép xử lý batch thật làm pilot, so sánh Python/Rust trong release mode.
7. Chỉ mở nhánh C++ khi benchmark CPU-bound và thư viện cụ thể justify được thêm build/FFI complexity.

## 7. Điều kiện không được bỏ qua

- Không commit `.env`, Neon URL, `OWNER_PASSWORD`, session/cron secrets, Firebase service account, VAPID private key hay Gemini key; chỉ `VITE_*` không bí mật mới được đưa vào bundle.
- Không dùng dữ liệu production làm fixture test hoặc gửi dữ liệu học sinh lên dịch vụ ngoài nếu chưa đánh giá quyền riêng tư và mục đích.
- Không xóa bản Python, file backup, tài khoản DongHanh hoặc bảng Postgres khi chưa có backup phục hồi được và xác nhận cutover.
- Không coi HTTP 200 ở `/health` là đủ: readiness phải phản ánh trạng thái phụ thuộc cần thiết nhưng tránh tiết lộ secret/schema.
- Không gọi migration hoàn tất chỉ vì server Rust khởi động được. Hoàn tất khi feature, quyền, dữ liệu, vận hành, deploy và rollback đều đạt các cổng ở trên.

## 8. Trạng thái native pilot (2026-11-13)

- Có crate `native-core`: Rust tính thống kê tổng/pending/completion rate; kernel C++ đếm flags qua C ABI; PyO3 expose `studysync_native`. React/Vite, markup, CSS và public API không đổi.
- Rust/C++ parity tests pass (4/4); Python adapter tests pass (4/4); PyO3 ABI3 wheel đã được build/import trong Python 3.14.10.
- Release Rust-vs-C++ microbenchmark: C++ chậm hơn ở batch 16/256, nhanh hơn khoảng 25% ở 4.096 và khoảng 5–12% ở batch lớn hơn. Nhưng benchmark thực tế Python `sum` vs Python→PyO3→Rust/C++ chậm hơn ở mọi cỡ: khoảng 0.6x ở 16, 0.3x ở 256, 0.29x ở 4.096, 0.31x ở 65.536 và 0.24x ở 1.000.000 phần tử.
- **Quyết định: no-go cho assignment stats.** Đã gỡ native call khỏi `StudyBus.stats`; FastAPI tiếp tục dùng Python cho nghiệp vụ web này. Giữ crate/adapter/benchmarks làm proof of integration, nhưng không bật `STUDYSYNC_NATIVE_STATS` trên local hay Render.
- Chỉ chọn pilot native mới nếu profiling tìm được workload CPU-bound/batch lớn thực tế và benchmark Python↔Rust/C++ end-to-end đạt ngưỡng đã thống nhất. Không thêm C++ vào production chỉ để dùng đủ ngôn ngữ.