# Kế hoạch tối ưu Frontend — Pha 1 (Đồng Hành / StudySync)

- **Trạng thái:** **CHỜ DUYỆT (`ĐÃ DUYỆT PLAN`) — CHƯA sửa code sản phẩm hay `vercel.json`.**
- **Branch:** `minhquan2901/donghanh-audit-p0`
- **Nguồn bằng chứng:**
  - `docs/audit/baseline.md` (commit `ade6fb7`)
  - `docs/audit/probe_cold_start.mjs` (đo thực tế `GET https://dong-hanh.onrender.com/health` ngày `2026-12-30`)
  - Dữ liệu CDP Waterfall (`390×844` mobile, CPU `4x`, Slow 4G `150ms RTT / 1.6 Mbps down / 750 kbps up`, cache disabled)
- **Ràng buộc cứng:** Không đổi API contract/DB schema/URL/storage key đang dùng/auth/phân quyền; không thêm/nâng cấp dependency; không đụng `native-core`/Rust; không chạm `D:\File_BaiThi`.

---

## 1. Bảng phân quyền file (`file → router`) & File dùng chung

| Nhóm | Router | File sở hữu |
|---|---|---|
| **Performance** | R1 | `BAITHI/web-client/src/api.js`, tách route/lazy trong `BAITHI/web-client/src/main.jsx`, `BAITHI/web-client/vercel.json`, `BAITHI/web-client/vite.config.js` |
| **Theme & UI** | R2 | `BAITHI/web-client/src/styles.css`, `BAITHI/web-client/src/study-demo.css`, `BAITHI/web-client/index.html`, `BAITHI/web-client/src/InteractiveBackground.jsx`, `BAITHI/web-client/src/StudyCompanionDemo.jsx` |
| **QA & Regression** | R3 | `docs/audit/*`, `BAITHI/tests/*` (chỉ đọc/viết test độc lập, không sửa test có sẵn để cho pass) |

**File dùng chung (chỉ 1 router ghi tại 1 thời điểm / worktree riêng khi chạy song song):**
- `BAITHI/web-client/src/main.jsx`
- `BAITHI/web-client/index.html`
- `BAITHI/web-client/src/styles.css`
- `BAITHI/web-client/vercel.json`
- `BAITHI/web-client/package.json`

---

## 2. Năm hạng mục ưu tiên (Đúng thứ tự 1 → 5)

### Mục 1: Giảm CLS trang Phụ huynh (`0.7211`) và Học sinh (`0.2346`)
- **Bằng chứng (`file:dòng`, số đo):**
  - `/parent`: **CLS `0.7211`** (5/5 mẫu giống hệt nhau).
  - `/student`: **CLS `0.2346`** (5/5 mẫu giống hệt nhau).
  - `/owner`: CLS `0.0229` (đã đạt ngưỡng tốt `< 0.1`).
  - Nguyên nhân chính từ mã nguồn:
    1. `BAITHI/web-client/src/main.jsx:316-326` — khi `loading === true`, trang render `<LoadingOverlay />` rồi thay toàn bộ bằng `<ParentDashboard />` + `<ParentProfiles />` (hoặc `<StudentDashboard />`) làm đẩy `<footer className="footer">` và `<div className="legacy-callout">` xuống đột ngột.
    2. `BAITHI/web-client/src/main.jsx:1750-1751` — `<LinkRequests />` trả `null` khi chưa tải xong, sau đó chèn thêm panel vào giữa trang khi có dữ liệu.
    3. `BAITHI/web-client/index.html:12` — Google Fonts (`DM Sans`, `Manrope`) tải 5 file `.woff2` (`425–769 ms`) sau khi parse JS, gây dịch chuyển dòng khi swap font.
  - *Ghi chú truy vết node-level `sources[]`:* Script `docs/audit/inspect_cls_dups.mjs` chưa chạy lại được sau khi server restart xóa thư mục `%TEMP%\donghanh-p0-venv`; sẽ xác minh trực tiếp bằng `inspect_cls_dups.mjs` khi bắt đầu Pha 2.
- **Cách patch đề xuất:**
  - Đặt `min-height` / skeleton giữ chỗ cho vùng dashboard (`.stats-grid`, `.content-grid`, `.parent-profiles`) trong `styles.css` và `Dashboard` (`main.jsx:316-326`).
  - Dành vùng giữ chỗ hoặc render `<LinkRequests />` ở vị trí cố định dưới danh sách chính.
- **Tác động dự kiến:** Giảm CLS `/parent` từ **`0.7211` → `< 0.10`**, `/student` từ **`0.2346` → `< 0.10`**.
- **Cách đo lại:** Chạy `node docs/audit/run_p0_cdp_suite.mjs` (5 mẫu mobile `390×844`, CPU `4x`, Slow 4G).
- **Rủi ro:** Thấp (chỉ ảnh hưởng kích thước khung giữ chỗ khi đang tải).
- **Rollback:** `git revert <commit-sha>` trên `styles.css` / `main.jsx`.
- **Router phụ trách:** **R2** (phối hợp **R1** khi chạm `main.jsx`).

### Mục 2: Cache `immutable` cho `/assets/` trong `BAITHI/web-client/vercel.json`
- **Bằng chứng (`file:dòng`):**
  - `BAITHI/web-client/vercel.json:1-8` hiện chỉ có `rewrites`, **chưa có cấu hình `headers`**.
  - `dist/assets/index-D9zMUvpi.js` (`360.458 B`, `2365–2377 ms` Slow 4G) và `dist/assets/index-BeJ439mE.css` (`94.080 B`, `1080–1104 ms` Slow 4G) đều có hash nội dung từ Vite.
- **Cách patch đề xuất:**
  - Thêm block `headers` **chỉ áp dụng cho `/assets/(.*)`**:
    `Cache-Control: public, max-age=31536000, immutable`.
  - **KHÔNG** đặt `immutable` cho `/index.html`, `/manifest.webmanifest`, `/firebase-messaging-sw.js`, hay ảnh không hash trong `/static/`.
- **Tác động dự kiến:** Từ lần truy cập thứ 2 trở đi, tải JS/CSS từ disk cache (`0 ms` mạng thay vì `~2.4 s` trên Slow 4G).
- **Cách đo lại:** Kiểm tra response header `Cache-Control` cho `/assets/*` và `/index.html` trên Vercel preview hoặc bản deploy.
- **Rủi ro:** Rất thấp (tài sản dưới `/assets/` đều được Vite gắn content hash).
- **Rollback:** Xóa block `headers` trong `BAITHI/web-client/vercel.json`.
- **Router phụ trách:** **R1**.

### Mục 3: Request trùng sau đăng nhập (`2 dup` HS/PH, `4 dup` Owner)
- **Bằng chứng (từ CDP Waterfall đã đo):**
  - **Học sinh (`/student`, `2 dup`):**
    - `[api]/api/dashboard/student?username=hs_audit01` — 1 call `duration: 1 ms, bytes: 0` + 1 call `duration: 239 ms, bytes: 2154`.
    - `[api]/api/student/link-requests?username=hs_audit01` — 1 call `duration: 197 ms, bytes: 541` + 1 call `duration: 1 ms, bytes: 0`.
  - **Owner (`/owner`, `4 dup`):**
    - `/api/owner/overview`, `/api/owner/users`, `/api/owner/reports`, `/api/owner/username-bot` — mỗi URL đều có 1 call `0–1 ms, 0 B` đi kèm 1 call `191–219 ms`.
    - Ngược lại `[api]/health/data` **không có** request thứ 2 vì không gửi header `Authorization`.
  - **Kết luận:** Toàn bộ `2 dup` (HS/PH) và `4 dup` (Owner) là **cặp CORS preflight `OPTIONS` + `GET`** (tất yếu khi frontend Vercel gọi cross-origin kèm `Authorization: Bearer`), **KHÔNG phải** do React gọi lặp `GET`.
- **Cách patch đề xuất:**
  - Phương án nhỏ nhất: cấu hình `max_age=86400` trong `CORSMiddleware` backend để trình duyệt cache kết quả preflight `OPTIONS` 24 giờ (hoặc dùng rewrite proxy `/api/*` cùng origin trên Vercel nếu muốn loại bỏ hoàn toàn preflight).
- **Tác động dự kiến:** Giảm request mạng mỗi lần mở lại portal từ `15 → 13` (HS/PH) và `20 → 16` (Owner) khi preflight đã được cache, bớt 1 RTT (~`150 ms` trên Slow 4G) cho API đầu tiên.
- **Cách đo lại:** Chạy lại `run_p0_cdp_suite.mjs` và kiểm tra danh sách `Network.requestWillBeSent` (`OPTIONS` count).
- **Rủi ro:** Thấp (không đổi auth hay quyền truy cập).
- **Rollback:** Revert cấu hình `max_age` trong `CORSMiddleware`.
- **Router phụ trách:** **R1**.

### Mục 4: Cold start backend Render (`GET /health` sau `29.73` phút idle)
- **Bằng chứng thực đo (`node docs/audit/probe_cold_start.mjs`):**
  - Lần gọi cuối trước đó: `2026-12-30T11:22:16+07:00` (`04:22:16Z`).
  - Khoảng cách thực tế: **`29.73` phút**.

  | Lần gọi | Thời gian (`+07:00`) | HTTP | TTFB (ms) | Tổng (ms) | `server-timing` | `cf-cache-status` |
  |---|---|---:|---:|---:|---|---|
  | **Request #1 (cold probe)** | `11:51:59.668+07:00` | `200` | **291** | **294** | `app;dur=1.03` | `DYNAMIC` |
  | Warm #1 | `11:52:00.970+07:00` | `200` | 95 | 96 | `app;dur=0.81` | `DYNAMIC` |
  | Warm #2 | `11:52:02.081+07:00` | `200` | 242 | 243 | `app;dur=1.76` | `DYNAMIC` |
  | Warm #3 | `11:52:03.336+07:00` | `200` | 116 | 116 | `app;dur=1.00` | `DYNAMIC` |

- **Kết luận trung thực:** Tại thời điểm đo, backend Render **vẫn đang warm** (`294 ms` vs `96–243 ms` warm; `app;dur=1.03 ms`, header `x-render-origin-server: uvicorn`). Không kiểm soát được traffic bên ngoài có thể đang giữ backend thức trên gói Render Free.
- **Cách patch đề xuất (phương án dự phòng cho Render Free):**
  - Khi người dùng mở màn hình đăng nhập (`/` hoặc `/owner`), gửi **1 `GET /health` nhẹ fire-and-forget** với cooldown `5 phút` lưu trong `sessionStorage` — không chặn render UI, không spam, không gọi khi đã đăng nhập.
- **Tác động dự kiến:** Nếu backend đang ngủ, rút ngắn thời gian chờ khi người dùng bấm "Đăng nhập" thêm vài giây (song song với thời gian gõ tài khoản/mật khẩu).
- **Cách đo lại:** Gọi `probe_cold_start.mjs` sau khi xác nhận không có traffic > 20 phút trên Render Dashboard.
- **Rủi ro:** Rất thấp (chỉ 1 `GET /health` có cooldown).
- **Rollback:** Gỡ `useEffect` pre-warm ở `AuthPanel` / `OwnerPortal`.
- **Router phụ trách:** **R1**.

### Mục 5: Tách route (`React.lazy`) và tối ưu Google Fonts *(ưu tiên thấp)*
- **Bằng chứng (`file:dòng`, số đo):**
  - `BAITHI/web-client/src/main.jsx` (`1.826` dòng) import tĩnh `StudyCompanionDemo` (`42 kB` src), `AiTutorChat` (`5.5 kB` src), `InteractiveBackground` (`4 kB` src), `materialCatalog.json` (`5 kB` src) và chứa cả 3 portal → **1 chunk JS duy nhất `103.91 kB` gzip (`360.22 kB` raw, mất `2.37 s` trên Slow 4G)**.
  - `BAITHI/web-client/index.html:12` tải Google Fonts `DM Sans` + `Manrope` (5 file `.woff2`, `425–769 ms` sau khi parse JS).
- **Cách patch đề xuất:**
  - Dùng `React.lazy` + `Suspense` tách `OwnerPortal`, `ParentDashboard`, `StudyCompanionDemo`, `StudentMaterialsPage` thành chunk riêng.
  - Rút gọn font weights thực sự sử dụng hoặc dùng `font-display: swap` + fallback metric.
- **Tác động dự kiến:** Giảm chunk JS ban đầu khoảng **`25–35 kB` gzip** (~**`300–500 ms`** cải thiện FCP/LCP ước tính ở băng thông Slow 4G `1.6 Mbps`), giảm số `.woff2` tải lúc đầu.
- **Cách đo lại:** `npm run build` kiểm tra kích thước chunk + `run_p0_cdp_suite.mjs`.
- **Rủi ro:** Trung bình (cần test chuyển route mượt, không lỗi fallback `Suspense`).
- **Rollback:** `git revert <commit-sha>` trên `main.jsx`.
- **Router phụ trách:** **R1** (split route) + **R2** (fonts).

---

## 3. Phụ lục — Đợt sau (Pha 2B–2D) & Lỗi có sẵn từ Pha 0

| Mục | Mô tả | `file:dòng` | Router |
|---|---|---|---|
| (a) Cache còn sót sau đăng xuất | Xóa thêm `study_sync_schedule_cache_v1:*` và `study_sync_tutor_history_v1:*` trong `signOut()` | `BAITHI/web-client/src/main.jsx:104-110` | R1 |
| (b) Race condition H4 | Hủy request cũ hoặc thêm sequence/generation guard trước `setState` | `BAITHI/web-client/src/api.js:97-117` | R1 |
| (c) Dark/Light + anti-FOUC + WCAG AA | Pha 2B — theo `styles.css` và `index.html` | `BAITHI/web-client/index.html`, `styles.css` | R2 |
| (d) Motion `transform/opacity` | Pha 2C — tôn trọng `prefers-reduced-motion` | `BAITHI/web-client/src/styles.css` | R2 |
| (e) UI cleanup mobile 44px | Pha 2D — tối ưu TKB/thẻ bài tập trên `390×844` | `BAITHI/web-client/src/styles.css` | R2 |
| (f) Lỗi `pytest` có sẵn | `FAILED tests/test_notification_service.py::test_login_includes_student_code` (`401 == 200`, KHÔNG sửa test để cho pass) | `BAITHI/tests/test_notification_service.py:41` | R3 |

---

## 4. Xác nhận kiểm soát Router 3 (QA Gate Pha 1)

- Kế hoạch tuân thủ đủ ràng buộc cứng (chỉ patch tại chỗ, không đổi API/DB/storage key/auth, không thêm dependency, không đụng `native-core`/Rust).
- Phân quyền file rõ ràng, file dùng chung được khóa tuần tự.
- Mọi mục đều có bằng chứng, cách đo lại, rủi ro và cách rollback.
- **Trạng thái:** **DỪNG CHỜ OWNER DUYỆT (`ĐÃ DUYỆT PLAN`) — chưa sửa bất kỳ file code sản phẩm nào.**
