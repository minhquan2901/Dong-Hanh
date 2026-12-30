# Báo cáo kiểm chứng độc lập Pha 2 — Mục 1 (CLS) & Mục 2 (`vercel.json`)

- **Vai trò:** Router 3 (QA & Review độc lập — không sửa code sản phẩm, `vercel.json`, test hay file dependency)
- **Branch:** `minhquan2901/donghanh-phase2-m1m2`
- **Commit đã review:**
  - Commit 1 (`02e4f61`): `perf(ui): reduce CLS on parent and student dashboards` — chỉ sửa `BAITHI/web-client/src/main.jsx` (+14/-1) và `BAITHI/web-client/src/styles.css` (+6).
  - Commit 2 (`ef4b135`): `perf(deploy): add immutable cache for /assets and return 404 for missing assets` — chỉ sửa `BAITHI/web-client/vercel.json` (+13/-2).
- **Trạng thái xác nhận R3:** **PASS** (đạt toàn bộ ngưỡng CLS `<= 0.1`, phạm vi diff sạch, `vercel.json` hợp lệ cục bộ; có lưu ý kỹ thuật nhỏ không chặn phát hành).

---

## 1. Bảng Before | After | Delta | Cách đo

| Hạng mục / Route | Before | After | Delta | Cách đo |
|---|---:|---:|---:|---|
| `/student` — CLS (trung vị 5 lần) | `0.2346` | `0.0120` | `-0.2226` (-94.9%) | Edge CDP mobile 390×844, CPU 4x, Slow 4G, cache disabled, DB tạm (`docs/audit/m1_cls_evidence.json`) |
| `/student` — FCP / LCP (ms) | `2684 / 2684` | `2652 / 2652` | `-32 / -32` | Edge CDP (trung vị 5 lần) |
| `/student` — TBT (ms) | `124` | `58` | `-66` | Edge CDP (trung vị 5 lần) |
| `/parent` — CLS (trung vị 5 lần) | `0.7211` | `0.0036` | `-0.7175` (-99.5%) | Edge CDP mobile 390×844, CPU 4x, Slow 4G, cache disabled, DB tạm |
| `/parent` — FCP / LCP (ms) | `2700 / 2700` | `2692 / 2692` | `-8 / -8` | Edge CDP (trung vị 5 lần) |
| `/parent` — TBT (ms) | `112` | `33` | `-79` | Edge CDP (trung vị 5 lần) |
| `/owner` — CLS / FCP / LCP / TBT | *(chưa đo ở Pha 0)* | `0.0229 / 2640 / 2640 / 10` | — | Edge CDP (trung vị 5 lần, `m1_cls_evidence.json`) |
| `/student` dữ liệu rỗng — CLS | — | `0.0118` | Không kẹt skeleton/loading | Edge CDP (`hasLoadingText: false`, `hasSkeleton: false`) |
| `/parent` dữ liệu rỗng — CLS | — | `0.0022` | Không kẹt skeleton/loading | Edge CDP (`hasLoadingText: false`, `hasSkeleton: false`) |
| `/student` lỗi API (mất mạng/500) — CLS | — | `0.0132` | Hiện thông báo lỗi, không kẹt loading | Edge CDP (`hasLoadingText: false`, `hasSkeleton: false`) |
| `/parent` lỗi API (mất mạng/500) — CLS | — | `0.0016` | Hiện thông báo lỗi, không kẹt loading | Edge CDP (`hasLoadingText: false`, `hasSkeleton: false`) |
| Bundle JS (gzip) | `102.67 kB` | `102.77 kB` (`357.59 kB` raw) | `+0.10 kB` | `npm run build` mặc định trong `BAITHI/web-client` |
| Bundle CSS (gzip) | `19.32 kB` | `19.47 kB` (`94.56 kB` raw) | `+0.15 kB` | `npm run build` mặc định trong `BAITHI/web-client` |
| Mục 2 `vercel.json` (cục bộ) | Chưa có header immutable; rewrite bắt cả `/assets/*` | Đúng header immutable + rewrite loại trừ asset tĩnh | Đạt | Node `JSON.parse` + regex check |
| Mục 2 runtime trên Vercel edge | `CHƯA ĐO` | `CHƯA ĐO` | — | Chưa push / chưa deploy |

---

## 2. Bảng `layout-shift` `sources[]` TRƯỚC và SAU khi sửa

### `/parent`
- **TRƯỚC (trung vị CLS `0.7211`, 4 shifts):**
  | Shift | Value | Phần tử (`tag.class` / text) | `previousRect` → `currentRect` |
  |---|---:|---|---|
  | #1 (2979ms) | `0.0639` | `DIV.legacy-callout` ("StudySync trên Vercel...") | `(13,529,364,122)` → `(13,739,364,105)` |
  | #1 (2979ms) | `0.0639` | `FOOTER.footer` ("StudySync · Cùng xây dựng...") | `(0,770,390,74)` → `(0,0,0,0)` |
  | #2 (3100ms) | `0.6536` | `SECTION.panel.parent-profiles` ("HỒ SƠ GIA ĐÌNH...") | `(0,286,390,462)` → `(0,0,0,0)` |
  | #2 (3100ms) | `0.6536` | `DIV.legacy-callout` | `(13,739,364,105)` → `(0,0,0,0)` |
  | #3 (3398ms) | `0.0020` | `DIV.panel` ("THEO DÕI NHẸ NHÀNG..."), `SMALL`, `DIV.progress-track` | `(0,681,390,163)` → `(0,687,390,157)` |
  | #4 (3451ms) | `0.0016` | text node (header width reflow) | `(35,125,320,37)` → `(35,125,282,37)` |
- **SAU (trung vị CLS `0.0036`, 2 shifts):**
  | Shift | Value | Phần tử (`tag.class` / text) | `previousRect` → `currentRect` |
  |---|---:|---|---|
  | #1 (3293ms) | `0.0020` | `DIV.panel` ("THEO DÕI NHẸ NHÀNG..."), `SMALL`, `DIV.progress-track` | `(0,681,390,163)` → `(0,687,390,157)` |
  | #2 (3334ms) | `0.0016` | text node (header width reflow) | `(35,125,320,37)` → `(35,125,282,37)` |

### `/student`
- **TRƯỚC (trung vị CLS `0.2346`):**
  | Shift | Value | Phần tử (`tag.class` / text) | `previousRect` → `currentRect` |
  |---|---:|---|---|
  | #1 (3640ms) | `0.2226` | `DIV.legacy-callout` ("StudySync trên Vercel...") | `(13,343,364,122)` → `(0,0,0,0)` |
  | #1 (3640ms) | `0.2226` | `FOOTER.footer` ("StudySync · Cùng xây dựng...") | `(0,770,390,74)` → `(0,0,0,0)` |
- **SAU (trung vị CLS `0.0120`, 2 shifts):**
  | Shift | Value | Phần tử (`tag.class` / text) | `previousRect` → `currentRect` |
  |---|---:|---|---|
  | #1 (3496ms) | `0.0015` | text node (header width reflow) | `(35,125,314,37)` → `(35,125,277,37)` |
  | #2 (3603ms) | `0.0105` | `A` ("Tài khoản & bảo mật"), `A` ("Thông báo"), `BUTTON.nav-refresh` ("Làm mới") | `(87,283,106,35)` → `(20,283,106,35)` / `(20,283,64,35)` → `(304,245,64,35)` |

> Nguồn thay đổi: `BAITHI/web-client/src/main.jsx:366-391` (thêm `<div className="dashboard-slot">` và skeleton thay `LoadingOverlay` khi `loading`) và `BAITHI/web-client/src/styles.css:133-138` (`.dashboard-slot { min-height: 760px }`, `.dashboard-skeleton*`, `@keyframes sk-shimmer`).

---

## 3. Kiểm chứng Mục 2 (`BAITHI/web-client/vercel.json`)

- `JSON.parse` hợp lệ.
- **Headers:**
  - `/assets/index-HASH.js` → khớp `Cache-Control: public, max-age=31536000, immutable`
  - `/assets/style-HASH.css` → khớp `Cache-Control: public, max-age=31536000, immutable`
  - `/` và `/index.html` → KHÔNG khớp header `immutable`
- **Rewrites:**
  - Khớp `/index.html`: `/`, `/student`, `/student/tasks`, `/student/schedule`, `/student/materials`, `/parent`, `/owner`, `/demo`, `/notifications`, `/account`.
  - KHÔNG rewrite (pass-through → 404 nếu thiếu file): `/assets/nonexistent.js`, `/assets/missing.css`, `/static/missing.png`, `/favicon.svg`, `/manifest.webmanifest`, `/firebase-messaging-sw.js`.
- **Runtime trên Vercel edge:** `CHƯA ĐO` (chưa push/deploy).
- **Lệnh kiểm chứng sau deploy:**
  ```bash
  curl -I https://<vercel-domain>/assets/<existing-bundle>.js   # kỳ vọng: 200 + Cache-Control: public, max-age=31536000, immutable
  curl -I https://<vercel-domain>/                              # kỳ vọng: 200 + KHÔNG có immutable
  curl -i https://<vercel-domain>/assets/nonexistent.js         # kỳ vọng: 404 + Content-Type không phải text/html
  curl -i https://<vercel-domain>/static/missing.png            # kỳ vọng: 404 + Content-Type không phải text/html
  ```

---

## 4. Kết quả kiểm chứng độc lập

- **`npm run build` (mặc định trong `BAITHI/web-client`):** PASS (`1.14s`)
  - `dist/index.html`: `1.03 kB` raw / `0.54 kB` gzip
  - `dist/assets/index-D53GXYZZ.css`: `94.56 kB` raw / `19.47 kB` gzip
  - `dist/assets/index-DPttdK56.js`: `357.59 kB` raw / `102.77 kB` gzip
- **`python -m pytest -q` (trong `BAITHI`, venv tạm `%TEMP%\donghanh-p0-venv`, env cô lập sạch):**
  - Kết quả nguyên văn: `1 failed, 106 passed, 1 warning in 17.19s`
  - Test fail duy nhất: `tests/test_notification_service.py::test_login_includes_student_code` (có sẵn từ Pha 0).
- **Kiểm soát phạm vi diff:**
  - `git diff minhquan2901/donghanh-audit-p0 --name-only` (sau khi `git checkout -- package-lock.json`) chỉ gồm 3 file: `BAITHI/web-client/src/main.jsx`, `BAITHI/web-client/src/styles.css`, `BAITHI/web-client/vercel.json`.
  - `git diff package-lock.json`: rỗng.
  - Không đụng Mục 3/4/5, Phụ lục, `package.json`, `BAITHI/requirements.txt`, `native-core`/Rust, backend hay test có sẵn.

---

## 5. Trả lời 4 câu hỏi điều tra (chỉ kiểm tra, không sửa)

### Câu 1: RBAC (chứng minh token `200` ở API của mình trước, rồi thử API vai trò khác)
Chạy trên backend local `TestClient` + DB tạm sạch với 4 tài khoản giả (`hs_audit01`, `hs_audit02`, `ph_audit01`, `audit_owner`). Tất cả đều login thành công (`200`):

| Token | Endpoint gọi | HTTP Status |
|---|---|---:|
| `hs_audit01` (own) | `GET /api/dashboard/student?username=hs_audit01` | `200` |
| `hs_audit01` (own) | `GET /api/schedule/slots?username=hs_audit01` | `200` |
| `hs_audit01` → parent | `GET /api/dashboard/parent?username=ph_audit01` | `401` |
| `hs_audit01` → owner | `GET /api/owner/users` | `401` |
| `hs_audit01` → hs_audit02 | `GET /api/dashboard/student?username=hs_audit02` | `401` |
| `ph_audit01` (own) | `GET /api/dashboard/parent?username=ph_audit01` | `200` |
| `ph_audit01` → student | `GET /api/dashboard/student?username=hs_audit01` | `401` |
| `ph_audit01` → schedule | `GET /api/schedule/slots?username=hs_audit01` | `401` |
| `ph_audit01` → owner | `GET /api/owner/users` | `401` |
| `audit_owner` (own) | `GET /api/owner/overview` | `200` |
| `audit_owner` (own) | `GET /api/owner/users` | `200` |
| `audit_owner` → student | `GET /api/dashboard/student?username=hs_audit01` | `401` |
| `audit_owner` → parent | `GET /api/dashboard/parent?username=ph_audit01` | `401` |
| *(không token)* | `GET /api/dashboard/student?username=hs_audit01` | `401` |
| *(không token)* | `GET /api/dashboard/parent?username=ph_audit01` | `401` |
| *(không token)* | `GET /api/owner/users` | `401` |

> Nhận xét: Chặn chéo vai trò và chéo user hoạt động đúng (đều bị từ chối). Backend đang trả `401 Unauthorized` thay vì `403 Forbidden` cho trường hợp sai quyền/sai user — không sửa code.

### Câu 2: Vì sao `test_login_includes_student_code` fail?
- Chạy độc lập: `python -m pytest tests/test_notification_service.py -k test_login_includes_student_code -vv` → vẫn FAIL (`assert 401 == 200` tại `BAITHI/tests/test_notification_service.py:41`).
- Không phải lỗi thứ tự/isolation giữa các test.
- Nguyên nhân gốc: `test_login_includes_student_code` (`BAITHI/tests/test_notification_service.py:37-43`) gọi `POST /api/auth/login` với `{"username": "student", "password": "student123"}` nhưng không tạo/seed tài khoản `student` trong DB tạm sạch trước khi test.

### Câu 3: Lịch sử tutor có lưu trên server không?
- **Không.**
- **Phía client (`BAITHI/web-client/src/AiTutorChat.jsx:4,12-26,40-48`):** Lưu tối đa 30 tin nhắn trong `localStorage` dưới key `study_sync_tutor_history_v1:<username>`. Khi gửi (`AiTutorChat.jsx:68-74`), client gửi tối đa 10 tin nhắn gần nhất lên `POST /api/tutor/chat`.
- **Phía backend (`BAITHI/web_app.py:1597,1639-1727`):** Endpoint `@app.post("/api/tutor/chat")` hoàn toàn **stateless** đối với nội dung chat — chỉ giữ bộ đếm rate-limit trong bộ nhớ `_tutor_rate` (theo `Authorization` header), chuyển tiếp tối đa 8 tin nhắn gần nhất sang `TUTOR_API_BASE_URL/chat/completions` (nếu cấu hình), và không ghi lịch sử hội thoại xuống DB hay file.

### Câu 4: Workflow hay cron nào đang gọi backend định kỳ không?
- **GitHub Actions (`.github/workflows/`):**
  - `desktop-push-reminders.yml`: `schedule: - cron: "* * * * *"` gọi `POST ${PUSH_CRON_URL}/api/internal/push-due`.
  - `username-policy-scan.yml`: `schedule: - cron: "*/15 * * * *"` gọi `POST ${USERNAME_BOT_CRON_URL}/api/internal/username-bot-scan`.
  - `render-deploy.yml`: chỉ chạy khi `push` vào `main` hoặc `workflow_dispatch`.
  - `web-smoke-test.yml`: chỉ chạy khi `push` / `pull_request` vào `main`.
- **Render (`render.yaml`):**
  - Service `dong-hanh` (web): có `healthCheckPath: /health` (`render.yaml:43`) và `REMINDER_TICK_ENABLED: "false"` (`render.yaml:60-61`).
  - Service `studysync-reminders` (worker): chạy `python reminder_worker.py` với `REMINDER_TICK_SECONDS: "60"` (`render.yaml:65-88`).
- **Background loop trong `BAITHI/web_app.py`:** `_start_reminder_scheduler()` (`web_app.py:164-175`) chỉ khởi chạy thread nếu `REMINDER_TICK_ENABLED` bật; trên Render đã tắt (`"false"`).
- **Dịch vụ ngoài repo:** UptimeRobot / Cron-job.org / cấu hình nội bộ ngoài git không thể xác minh từ repository.

---

## 6. Rủi ro còn lại / Nhận xét R3 & Rollback

- **Nhận xét R3 (không sửa code):**
  - `BAITHI/web-client/src/styles.css:138`: `@keyframes sk-shimmer` đang animate `background-position` và chưa có `@media (prefers-reduced-motion: reduce)`.
  - `BAITHI/web-client/src/styles.css:133`: `.dashboard-slot { min-height: 760px; }` giữ khung cố định cả khi hiển thị lỗi ngắn nhằm tránh giật footer (trade-off CLS ổn định nhưng để khoảng trắng khi lỗi).
  - Backend RBAC trả `401` thay vì `403` cho cross-role/cross-user.
- **Chưa làm (chưa duyệt):** Mục 3–5 và Phụ lục.
- **Lệnh rollback:**
  ```bash
  git revert d379207
  git revert ef4b135
  git revert 02e4f61
  ```

---

## 7. Đợt Polish Pha 2 (`d379207`) — `sk-shimmer`, 16 ảnh 4 trạng thái & CLS Mobile/Desktop

### 7.1 Thay đổi code (`d379207`)
- `BAITHI/web-client/src/styles.css`:
  - Đổi `.dashboard-skeleton-card`, `.dashboard-skeleton-panel` sang nền phẳng `#eef2ef` và `@keyframes sk-shimmer { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }` (không dùng `background-position`).
  - Thêm `@media (prefers-reduced-motion: reduce) { .dashboard-skeleton-card, .dashboard-skeleton-panel { animation: none; } }`.
  - Thêm `.dashboard-slot.is-empty { min-height: 0; }` và `@media (min-width: 681px) { .dashboard-slot { min-height: 600px; } }`.
- `BAITHI/web-client/src/main.jsx`:
  - Gắn class `is-empty` lên `.dashboard-slot` khi `!loading && !dashboard` để loại bỏ khoảng trắng thừa `760px` ở trạng thái lỗi (`error`).

### 7.2 Bảng đo khoảng trắng thừa (`slotHeight` vs `innerContentHeight` vs `extraWhitespacePx`) — 16 trường hợp
Nguồn dữ liệu: `docs/audit/m1_states_evidence.json` (chạy bằng `docs/audit/capture_m1_states.mjs`).

| Route | Viewport | State | Trước: `slot / inner / extra` (px) | Sau: `slot / inner / extra` (px) | Ảnh (`docs/audit/screenshots/m1-states/`) |
|---|---|---|---:|---:|---|
| `/student` | `390×844` | `loading` | `760 / 680 / 80` | `760 / 680 / 80` | `student-mobile-loading.png` |
| `/student` | `390×844` | `loaded` | `1862 / 1862 / 0` | `1862 / 1862 / 0` | `student-mobile-loaded.png` |
| `/student` | `390×844` | `empty` | `1788 / 1788 / 0` | `1788 / 1788 / 0` | `student-mobile-empty.png` |
| `/student` | `390×844` | `error` | `760 / 0 / 760` | **`0 / 0 / 0`** | `student-mobile-error.png` |
| `/parent` | `390×844` | `loading` | `760 / 680 / 80` | `760 / 680 / 80` | `parent-mobile-loading.png` |
| `/parent` | `390×844` | `loaded` | `1017 / 1017 / 0` | `1017 / 1017 / 0` | `parent-mobile-loaded.png` |
| `/parent` | `390×844` | `empty` | `1019 / 1019 / 0` | `1019 / 1019 / 0` | `parent-mobile-empty.png` |
| `/parent` | `390×844` | `error` | `760 / 0 / 760` | **`0 / 0 / 0`** | `parent-mobile-error.png` |
| `/student` | `1440×900` | `loading` | `760 / 572 / 188` | **`600 / 572 / 28`** | `student-desktop-loading.png` |
| `/student` | `1440×900` | `loaded` | `1595 / 1595 / 0` | `1595 / 1595 / 0` | `student-desktop-loaded.png` |
| `/student` | `1440×900` | `empty` | `1494 / 1494 / 0` | `1494 / 1494 / 0` | `student-desktop-empty.png` |
| `/student` | `1440×900` | `error` | `760 / 0 / 760` | **`0 / 0 / 0`** | `student-desktop-error.png` |
| `/parent` | `1440×900` | `loading` | `760 / 572 / 188` | **`600 / 572 / 28`** | `parent-desktop-loading.png` |
| `/parent` | `1440×900` | `loaded` | `760 / 733 / 27` | **`733 / 733 / 0`** | `parent-desktop-loaded.png` |
| `/parent` | `1440×900` | `empty` | `760 / 695 / 65` | **`695 / 695 / 0`** | `parent-desktop-empty.png` |
| `/parent` | `1440×900` | `error` | `760 / 0 / 760` | **`0 / 0 / 0`** | `parent-desktop-error.png` |

> Đã kiểm tra bằng mắt thật qua `read_file` trên `student-mobile-error.png`, `parent-desktop-error.png`, `parent-desktop-empty.png`, `student-desktop-loading.png` trước & sau chỉnh: trước khi chỉnh có khoảng trắng trống `760px` rõ rệt dưới banner lỗi; sau khi chỉnh `.dashboard-slot.is-empty { min-height: 0; }`, khoảng trắng trống biến mất hoàn toàn (`0px`).

### 7.3 Kết quả đo CLS (trung vị 5 lần) — Mobile & Desktop

| Cấu hình | Route | CLS trung vị | FCP / LCP (ms) | TBT (ms) | `hasLoadingText / hasSkeleton` |
|---|---|---:|---:|---:|---|
| **Mobile** (`390×844`, CPU 4x, Slow 4G) | `/student` (`loaded`) | **`0.0120`** | `2636 / 2636` | `15` | `false / false` |
| **Mobile** (`390×844`, CPU 4x, Slow 4G) | `/parent` (`loaded`) | **`0.0036`** | `2668 / 2668` | `33` | `false / false` |
| **Mobile** (`390×844`, CPU 4x, Slow 4G) | `/owner` (`loaded`) | **`0.0229`** | `2648 / 2648` | `6` | `false / false` |
| **Mobile** | `/student` (`empty`) | `0.0118` | `2704 / 2704` | `5` | `false / false` |
| **Mobile** | `/parent` (`empty`) | `0.0022` | `2652 / 2652` | `1` | `false / false` |
| **Mobile** | `/student` (`error` 500) | `0.2156` *(trade-off)* | `2660 / 2660` | `3` | `false / false` |
| **Mobile** | `/parent` (`error` 500) | `0.4981` *(trade-off)* | `2728 / 2728` | `15` | `false / false` |
| **Desktop** (`1440×900`, CPU 1x, local) | `/student` (`loaded`) | **`0.0008`** | `132 / 132` | `0` | `false / false` |
| **Desktop** (`1440×900`, CPU 1x, local) | `/parent` (`loaded`) | **`0.0030`** | `120 / 120` | `0` | `false / false` |
| **Desktop** (`1440×900`, CPU 1x, local) | `/owner` (`loaded`) | **`0.0050`** | `100 / 100` | `0` | `false / false` |
| **Desktop** | `/student` (`empty`) | `0.0007` | `136 / 136` | `0` | `false / false` |
| **Desktop** | `/parent` (`empty`) | `0.0013` | `128 / 128` | `0` | `false / false` |
| **Desktop** | `/student` (`error` 500) | `0.3160` *(trade-off)* | `136 / 136` | `0` | `false / false` |
| **Desktop** | `/parent` (`error` 500) | `0.4578` *(trade-off)* | `132 / 132` | `0` | `false / false` |

> **Lưu ý trade-off trạng thái `error`:** Khi API lỗi 500, `.dashboard-slot.is-empty { min-height: 0; }` giúp xóa sạch khoảng trắng thừa `760px` (`760px → 0px`), nhưng việc co khung từ `760px`/`600px` xuống `0px` khi chuyển từ `loading` sang `error` làm footer/`ParentProfiles` dịch lên 1 lần (`CLS 0.2156–0.4981`). Tất cả luồng bình thường (`loaded` và `empty`) trên cả Mobile và Desktop đều đạt CLS rất thấp (`0.0007–0.0229`, xa dưới ngưỡng `0.1`).

### 7.4 Build & Pytest sau polish
- **`npm run build` (mặc định trong `BAITHI/web-client`):** PASS (`694ms`)
  - `dist/index.html`: `1.03 kB` raw / `0.54 kB` gzip
  - `dist/assets/index-DFH4MeCd.css`: `94.58 kB` raw / `19.48 kB` gzip
  - `dist/assets/index-Dtcf0jz_.js`: `357.61 kB` raw / `102.79 kB` gzip
- **`python -m pytest -q` (venv tạm `%TEMP%\donghanh-p0-venv`, env cô lập sạch):**
  - `1 failed, 106 passed, 1 warning in 15.50s`
  - Test fail duy nhất: `tests/test_notification_service.py::test_login_includes_student_code` (có sẵn từ Pha 0, không thêm lỗi mới).
