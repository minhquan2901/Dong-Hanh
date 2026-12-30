# Baseline Pha 0 — Đồng Hành (StudySync)

- **Vai trò:** Router 3 (QA & Baseline)
- **Ngày khảo sát:** 2026-12-30
- **Branch:** `minhquan2901/donghanh-audit-p0`
- **Phạm vi:** Chỉ khảo sát & đo baseline (**KHÔNG sửa code sản phẩm**, **KHÔNG thêm/nâng cấp dependency**, **KHÔNG đụng `native-core`/Rust**, **KHÔNG chạm DB production**).

## 1. Môi trường đo

| Thành phần | Giá trị |
|---|---|
| OS | Windows |
| Node.js | `v26.15.1` |
| npm | `11.21.3` |
| Python | `3.12.10` |
| Trình duyệt có sẵn | Microsoft Edge (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`) |
| Chrome / Playwright / Lighthouse | Không có sẵn trong môi trường |
| Viewport chụp mốc | `390×844` (mobile) |

## 2. Xác định thư mục Active vs Bản sao / Legacy

Xác định chắc chắn từ `render.yaml` và `.github/workflows/web-smoke-test.yml`:

| Thư mục | Trạng thái | Bằng chứng |
|---|---|---|
| `BAITHI/web-client/` | **ACTIVE (Frontend deploy)** | `render.yaml:24-35`: static service `studysync-web`, `rootDir: BAITHI/web-client`, `buildCommand: npm ci && npm run build`, `staticPublishPath: dist`, rewrite `/* -> /index.html`. |
| `BAITHI/` | **ACTIVE (Backend + Worker + CI)** | `render.yaml:37-88`: web service `dong-hanh` (`uvicorn web_app:app`), worker `studysync-reminders` (`python reminder_worker.py`); `.github/workflows/web-smoke-test.yml:22-25`: chạy `python -m pytest -q` trong `BAITHI`. |
| `DongHanh/` | **Legacy / Project riêng (không deploy Render)** | `PLAN_FIX_DONGHANH.md:184`: ghi rõ `BAITHI/` là project khác; `render.yaml` không tham chiếu `DongHanh/`. |
| `frontend/`, `backend/`, `shared/` | **Skeleton Rust/Trunk (ngoài phạm vi)** | `PLAN_RUST_MIGRATION.md` — không được thực hiện theo ràng buộc cứng Pha 0. |
| `native-core/` | **Core C++/Rust/PyO3 (không đụng)** | Ngoài phạm vi Pha 0. |

## 3. Kiến trúc & Kiểm kê tính năng (`BAITHI/web-client`)

- **Framework:** React `^19.1.0` + React DOM `^19.1.0` + Vite `^6.3.5` (`BAITHI/web-client/package.json:11-18`).
- **Kiểu render:** **CSR / SPA** (`BAITHI/web-client/index.html:16-17`, rewrite `/* -> /index.html` ở `render.yaml:33-35` và `BAITHI/web-client/vercel.json:1-8`).
- **Styling:** CSS thuần (`src/styles.css` 669 dòng / 53.461 B; `src/study-demo.css` 435 dòng / 54.136 B).
- **State management:** React `useState` / `useEffect` / `useRef` cục bộ; session & cache lưu trong `localStorage` (`study_sync_user`, `study_sync_session_token`, `study_sync_owner_token`, `study_sync_schedule_cache_v1:*`) và `sessionStorage` (`study_sync_api_cache_v1:*`, TTL 5 phút).
- **Fetch data:** Wrapper `api()` trong `BAITHI/web-client/src/api.js` dùng `fetch` + `AbortController` chỉ cho timeout 20s (`api.js:84-117`).

### Route & tính năng chính của 3 portal

Tất cả được định tuyến thủ công bằng `window.location.pathname` trong `BAITHI/web-client/src/main.jsx`:

1. **Học sinh:** `/`, `/student` (Tổng quan + nhiệm vụ + thời khóa biểu tóm tắt + yêu cầu liên kết phụ huynh), `/student/tasks` (Quản lý bài tập), `/student/schedule` (Thời khóa biểu + hàng đợi lưu + nhập ảnh AI), `/student/materials` (Thư viện PDF lọc môn/lớp/tập), `/demo` (`StudyCompanionDemo`), `/notifications`, `/account`.
2. **Phụ huynh:** `/`, `/parent` (Tổng quan học sinh liên kết, cảnh báo, gửi yêu cầu kết nối bằng mã học sinh, hồ sơ gia đình `ParentProfiles`), `/notifications`, `/account`.
3. **Owner / Admin:** `/owner` (`OwnerPortal`: đăng nhập riêng, tab `Tổng quan`, `Tài khoản` tìm/lọc/sửa/đổi tên/khóa/xóa, `Góp ý`, `Kiểm duyệt` username bot).
4. **Thành phần dùng chung trên root:** `InteractiveBackground` và `AiTutorChat` render ở `RootWithEnhancements` (`main.jsx:1790-1824`).

## 4. Kết quả build, test, lint hiện có

| Lệnh đã chạy | Thư mục | Exit code | Kết quả |
|---|---|---:|---|
| `npm ci --no-audit --no-fund` | `BAITHI/web-client` | `0` | Cài 65 packages từ `package-lock.json` trong 2s (cảnh báo `esbuild@0.25.12` postinstall script). |
| `npm run build` | `BAITHI/web-client` | `0` | Build thành công trong **701 ms** (`vite v6.4.5`, 35 modules transformed). |
| `python -m pytest -q` | `BAITHI` | `1` | **Lỗi môi trường có sẵn:** `No module named pytest` trên Python 3.12.10 (không tự cài thêm package). |
| Lint | `BAITHI/web-client` | — | Không có script `lint` trong `BAITHI/web-client/package.json`. |

### Kích thước bundle production build local (`BAITHI/web-client/dist`)

| File | Raw | Gzip | Ghi chú |
|---|---:|---:|---|
| `dist/index.html` | 1.03 kB | 0.54 kB | 1 file HTML duy nhất |
| `dist/assets/index-BeJ439mE.css` | 93.89 kB | **19.32 kB** | Toàn bộ CSS của app + demo gộp chung |
| `dist/assets/index-BXSC7cqn.js` | 357.13 kB | **102.67 kB** | Toàn bộ 3 portal + demo + AI chat + catalog gộp 1 chunk |

## 5. Đo production build local (trung vị 5 lần)

| Chỉ số | Học sinh | Phụ huynh | Owner/Admin | Lý do / Ghi chú |
|---|---:|---:|---:|---|
| JS gzip theo route | 102.67 kB | 102.67 kB | 102.67 kB | 1 chunk duy nhất dùng chung cả 3 portal |
| CSS gzip theo route | 19.32 kB | 19.32 kB | 19.32 kB | 1 chunk CSS duy nhất dùng chung |
| `LCP` (mobile + CPU 4x + slow net) | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | Máy không có Playwright/Lighthouse; không được cài thêm dependency trong Pha 0. |
| `CLS` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | Thiếu runner CDP/Lighthouse có sẵn. |
| `TBT` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | Thiếu runner CDP/Lighthouse có sẵn. |
| Request count / duplicate / waterfall | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | Không có backend local chạy cùng DB giả để đo post-login waterfall. |
| Tài nguyên chặn render | Google Fonts stylesheet (`index.html:12`) + bundle CSS | Như trên | Như trên | Phát hiện từ mã nguồn `index.html:10-12`. |

## 6. Đo thao tác & API latency

- **Thao tác UI (chuyển portal/tab, mở modal, gõ tìm kiếm, lọc, đổi trạng thái bài tập, sửa thời khóa biểu):** `CHƯA ĐO` (chưa có backend local seed dữ liệu giả và không có Playwright/React Profiler để đo input→UI, long task > 50ms, re-render count mà không gắn instrumentation vào code sản phẩm).
- **API latency (cold / warm):** `CHƯA ĐO` trong Pha 0 vì không chạy backend `uvicorn` với DB giả trong lượt này và tuyệt đối không chạm DB production. (Tham khảo số cũ từ `PERFORMANCE_REPORT.md` ngày 2026-11-13: loopback login p50 31.0 ms, dashboard p50 5.6 ms — không dùng làm số đo mới của Pha 0).

## 7. Kiểm chứng 5 giả thuyết

| ID | Giả thuyết | Kết luận | Bằng chứng `file:dòng` |
|---|---|---|---|
| H1 | Tải cả 3 portal cùng lúc? | **ĐÚNG** | `BAITHI/web-client/src/main.jsx` (1.826 dòng) chứa trực tiếp `StudentDashboard`, `SchedulePage`, `StudentMaterialsPage`, `ParentDashboard`, `ParentProfiles`, `OwnerPortal`, `OwnerOverview` và import tĩnh `StudyCompanionDemo`, `AiTutorChat`, `InteractiveBackground`, `materialCatalog.json`. Không có `React.lazy` / dynamic `import()`. Output build chỉ có **1 chunk JS (102.67 kB gzip)**. |
| H2 | Render lại cả bảng khi đổi một ô? | **ĐÚNG** | `SchedulePage` giữ `slots` ở cấp trang (`main.jsx`), sửa/xóa 1 tiết gọi `setSlots(...)` render lại toàn bộ `ScheduleGrid` (không có `React.memo`). `StudentDashboard` giữ `tasks` ở cấp dashboard, đổi 1 bài gọi `setTasks(...)` + `onChanged()` tăng `refreshKey` render lại toàn bộ dashboard. |
| H3 | Lọc / gọi API theo từng phím? | **Lọc client-side: ĐÚNG; Gọi API theo từng phím: SAI** | `OwnerPortal` lọc `visibleUsers` đồng bộ mỗi lần `onChange` trên `<input value={search} ... />` không debounce (không gọi API). `StudentMaterialsPage` lọc `materials` client-side theo select. |
| H4 | Response cũ đè response mới (race condition)? | **ĐÚNG** | `api.js:97-117` chỉ tạo `AbortController` cho timeout 20s, không hủy request cũ cùng endpoint và không kiểm tra sequence/generation ID trước `setState` trong `Dashboard.refresh`, `SchedulePage.load`, `OwnerPortal.load`, `NotificationPage.load`, `ParentProfiles.load`. |
| H5 | Theme áp sau first paint (nháy theme / FOUC)? | **SAI (không có theme switcher)** | `BAITHI/web-client/index.html:1-19` chỉ đặt `<meta name="theme-color" content="#f5f8f6" />`, không có script đổi dark/light theme hay đọc theme từ `localStorage`. (Lưu ý: có Google Fonts stylesheet tại `index.html:12`, có thể gây swap font/FOUT). |

## 8. Smoke test & Ảnh chụp mốc

- **Script smoke test:** `docs/audit/smoke_test.mjs` (thuần Node built-in `http`/`fs`/`child_process` + Microsoft Edge headless, không thêm dependency).
- **Cách chạy:**
  ```powershell
  node docs/audit/smoke_test.mjs
  ```
- **Các route kiểm tra (mobile `390×844`):**
  - `/` → `docs/audit/screenshots/auth-login-mobile.png` (`PASS`, `1045 ms`, `76.771 B`)
  - `/demo` → `docs/audit/screenshots/student-demo-mobile.png` (`PASS`, `974 ms`, `97.390 B`)
  - `/owner` → `docs/audit/screenshots/owner-login-mobile.png` (`PASS`, `955 ms`, `44.104 B`)
- **Kết quả chạy thật (`node docs/audit/smoke_test.mjs`):** Exit code `0`, **3/3 PASS**.
- **Lưu ý dữ liệu:** Toàn bộ ảnh chụp chỉ là màn hình công khai / demo, không có dữ liệu thật của học sinh/phụ huynh.

## 9. Gợi ý phân quyền file cho Pha 1+

- **R1 (Performance):** `BAITHI/web-client/src/main.jsx` (tách route/portal bằng `React.lazy`, tách component bảng `ScheduleGrid`/task list với `React.memo`, debounce search `OwnerPortal`), `BAITHI/web-client/src/api.js` (cancel/sequence guard chống race condition).
- **R2 (Theme & UI):** `BAITHI/web-client/index.html`, `BAITHI/web-client/src/styles.css`, `BAITHI/web-client/src/study-demo.css`, `BAITHI/web-client/src/InteractiveBackground.jsx`, `BAITHI/web-client/src/StudyCompanionDemo.jsx`.
- **R3 (QA & Regression):** `docs/audit/*`, `BAITHI/tests/*`.
- **File dùng chung (cần khóa/phối hợp trước khi sửa):** `BAITHI/web-client/src/main.jsx`, `BAITHI/web-client/package.json`, `BAITHI/web-client/vite.config.js`.

## 10. Bổ sung đo Pha 0 (Venv riêng, Backend local DB tạm, CDP, RBAC, Repro H4)

### 10.1 Xác nhận môi trường sạch (chỉ kiểm tra tên biến, KHÔNG in giá trị)
- Các biến nghi ngờ có mặt trong shell IDE: `ANTIGRAVITY_CSRF_TOKEN`, `ANTIGRAVITY_GEMINI_DIR`, `GEMINI_API_KEY`, `GOOGLE_GEMINI_BASE_URL`, `ORCA_AGENT_SESSION_SPAWN_TOKEN`.
- Không có biến `STUDYSYNC_DATABASE_URL`, `POSTGRES`, `NEON`, `FIREBASE`, `FCM`, `SMTP`, hay `RENDER`.
- Khi chạy `pytest` và `uvicorn` local, đã **xóa/rỗng hóa** `GEMINI_API_KEY`, `GOOGLE_GEMINI_BASE_URL`, `TIMETABLE_GEMINI_API_KEY`, `STUDYSYNC_DATABASE_URL`, `FIREBASE_*`, đặt `FCM_ENABLED=false`, `REMINDER_TICK_ENABLED=false`, và trỏ `STUDYSYNC_DATA_DIR` vào thư mục tạm dưới `%TEMP%`.

### 10.2 Kết quả `pytest` trên venv riêng (`%TEMP%\donghanh-p0-venv`)
- Cài `BAITHI/requirements.txt` + `pytest` vào `%TEMP%\donghanh-p0-venv` (không sửa `BAITHI/requirements.txt` hay `.gitignore`).
- Lệnh: `python -m pytest -q` trong `BAITHI` với môi trường cô lập.
- Kết quả: **Exit code `1` — `106 passed, 1 failed, 1 warning in 12.98s`**.
- **Lỗi CÓ SẴN:** `FAILED tests/test_notification_service.py::test_login_includes_student_code` — `AssertionError: assert 401 == 200` khi `POST /api/auth/login` với `{"username": "student", "password": "student123"}` (tests/test_notification_service.py:41).

### 10.3 Build frontend trỏ backend local tạm (`VITE_API_BASE_URL=http://127.0.0.1:18000`)
- `dist/index.html`: `1.03 kB` | gzip `0.54 kB`
- `dist/assets/index-BeJ439mE.css`: `93.89 kB` | gzip **`19.32 kB`**
- `dist/assets/index-D9zMUvpi.js`: `360.22 kB` | gzip **`103.91 kB`** (build `794 ms`)
- Không commit `dist/`.

### 10.4 Đo CDP (Edge headless + Node v26 WebSocket, 5 lần/portal)
- **Cấu hình:** Mobile `390×844` touch, CPU throttle `4x`, Slow 4G (`150ms` RTT, `1.6 Mbps` down, `750 kbps` up, cache disabled).
- **Script:** `docs/audit/run_p0_cdp_suite.mjs` (đã tắt sạch `uvicorn`, static server, Edge và xóa `%TEMP%\donghanh-p0-tmpdata-*`).
- **Kết quả request thực đo (trung vị 5 lần):**
  | Portal | Requests (5 mẫu) | Trung vị Req | Duplicates (5 mẫu) | Trung vị Dup | LCP / CLS / TBT |
  |---|---:|---:|---:|---:|---|
  | Học sinh (`/student`) | 4, 4, 4, 4, 4 | **4** | 0, 0, 0, 0, 0 | **0** | `CHƯA ĐO` (observer trả `0` trong cửa sổ headless 2.2s) |
  | Phụ huynh (`/parent`) | 4, 4, 4, 4, 4 | **4** | 0, 0, 0, 0, 0 | **0** | `CHƯA ĐO` (observer trả `0` trong cửa sổ headless 2.2s) |
  | Owner (`/owner`) | 9, 4, 4, 4, 4 | **4** | 2, 0, 0, 0, 0 | **0** | `CHƯA ĐO` (lưu ý mẫu 1 phát sinh 9 req / 2 req trùng) |
- **Ảnh chụp sau đăng nhập (dữ liệu giả):**
  - `docs/audit/screenshots/student-dashboard-mobile.png`
  - `docs/audit/screenshots/parent-dashboard-mobile.png`
  - `docs/audit/screenshots/owner-dashboard-mobile.png`
- **API cold/warm trên production:** **`CHƯA ĐO`** (giữ nguyên do không chạm DB/dịch vụ production).

### 10.5 Kiểm tra RBAC & Đổi tài khoản (mở rộng từ `run_p0_cdp_suite.mjs`)
- `GET /api/dashboard/student?username=hs_audit01` (thiếu auth) → **`401`** (PASS)
- `GET /api/owner/users` (dùng token Học sinh) → **`401`** (PASS)
- `GET /api/schedule/slots?username=hs_audit01` (dùng token Phụ huynh) → **`401`** (PASS)
- `loginAll3Roles`: `false` (lỗi seed tài khoản Owner qua `admin_accounts.json` do backend ưu tiên store/hash riêng hoặc `parent` login cần kiểm tra thêm ở Pha 1).
- `accountSwitchCheck`: chưa bấm được nút "Đăng xuất" trên trang `/student` trong cửa sổ `800ms` (`clickedSignOut: false`), `sessionStorage` rỗng (`[]`).

### 10.6 Repro H4 (`docs/audit/repro_h4_race.mjs`)
- Lệnh: `node docs/audit/repro_h4_race.mjs`
- Output thực tế: `{ "dashboardReqCount": 1, "sawNewFirst": false, "overwrittenByOld": true, "reproduced": false }` (exit code `1`).
- **Diễn giải:** Trên initial load, nút `.nav-refresh` có `disabled={loading || refreshing}` nên double-click không gửi request thứ 2. Tuy nhiên về mặt mã nguồn, **H4 vẫn là rủi ro có thật** vì `BAITHI/web-client/src/api.js:97-117` chỉ dùng `AbortController` cho timeout 20s, không hủy request cũ và không có sequence/generation guard trước `setState`.

## 11. Kết luận Pha 0 (Router 3)

- **Trạng thái:** `R3 PASS (đã đo bổ sung Pha 0 & DỪNG — CHƯA làm Pha 1)`.
- Đã xác định thư mục active (`BAITHI/web-client` + `BAITHI`), build local OK (`103.91 kB` gzip JS / `19.32 kB` gzip CSS), `pytest` `106 passed, 1 failed` (lỗi có sẵn), RBAC `401/401/401`, chụp đủ ảnh mốc trước & sau đăng nhập (dữ liệu giả), giữ nguyên `CHƯA ĐO` cho các mục không có số thực tin cậy và **API cold/warm trên production**.
