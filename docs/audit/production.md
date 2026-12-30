# Báo cáo hiệu năng PRODUCTION (CHỈ ĐỌC) — StudySync / Đồng Hành

> **Ngày đo:** `2026-12-30` (11:22–11:25 `+07:00` / 04:22–04:25 UTC)
> **Công cụ:** Microsoft Edge headless + CDP (`docs/audit/run_prod_audit.mjs`), Node `v26.15.1` (`WebSocket`, `fetch`)
> **Chế độ:** **CHỈ ĐỌC** — không tạo/sửa/xóa dữ liệu, không gọi AI/email, không chạy song song, không load test.

---

## 1. Xác nhận URL thật, An toàn & Tài khoản test

- **Frontend production (đã xác nhận):** `https://dong-hanh-two.vercel.app`
  - Cấu hình repo: `BAITHI/web-client/vercel.json` (SPA rewrite `/(.*) -> /`).
  - Xác nhận thực tế: `GET https://dong-hanh-two.vercel.app/` → HTTP `200`, `server: Vercel`, `x-vercel-cache: HIT`, `x-vercel-id: hkg1::...`.
- **Backend API production (đã xác nhận):** `https://dong-hanh.onrender.com`
  - Cấu hình repo: `render.yaml` (`services[].name: dong-hanh`, `runtime: python`, `plan: free`, `healthCheckPath: /health`).
  - Xác nhận từ bundle JS đang chạy trên Vercel (`https://dong-hanh-two.vercel.app/assets/index-Bk6GDeQL.js`, 354,602 ký tự): URL Render duy nhất tìm thấy là `https://dong-hanh.onrender.com`.
- **Tài khoản test từ biến môi trường:**
  - Đã kiểm tra **tên** biến môi trường trong process (không đọc `.env`, không in giá trị): **không có** biến môi trường tài khoản test nào được cấp.
  - Toàn bộ màn hình/thao tác sau đăng nhập: **`CHƯA ĐO` (chưa cấp tài khoản test qua biến môi trường)**.
  - Không tự đăng ký tài khoản, không lưu token/cookie/mật khẩu.
- **Quy tắc chỉ đọc:** Đã tuân thủ tuyệt đối (chỉ `GET` trang công khai + `GET /health`, tuần tự 5 lần/màn hình, nghỉ `1200 ms` giữa các lượt, tắt hết Edge sau khi chạy).

---

## 2. Số đo chi tiết (Mục 1–4)

### 2.1. Trang công khai (`/`, `/demo`, `/owner`) — 5 mẫu + trung vị

Cấu hình:
- **Mobile (CPU 4x, Slow 4G):** viewport `390×844`, `dpr: 2`, `mobile: true`, touch enabled, CPU `4x`, `150ms` RTT, `1.6 Mbps` down, `750 kbps` up, cache disabled.
- **Desktop:** viewport `1440×900`, `dpr: 1`, `mobile: false`, CPU `1x`, mạng thật không throttle, cache disabled.
- Mỗi lượt đều `Network.clearBrowserCache` + `setCacheDisabled(true)`, chờ `Page.loadEventFired` + `1200ms` settle.

#### Bảng tổng hợp trung vị (5 lượt/màn hình)

| Màn hình | Cấu hình | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | TBT (ms) | Request | Trùng | Transfer (B) | Decoded (B)* |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | Mobile | **150.1** | **1040** | **1040** | **0.0419** | **3** | 12 | 0 | 246,099 | 479,299 |
| `/` | Desktop | **51.5** | **172** | **172** | **0.0031** | **0** | 12 | 0 | 246,028 | 479,299 |
| `/demo` | Mobile | **150.1** | **1104** | **1104** | **0.024** | **24** | 12 | 0 | 246,107 | 479,299 |
| `/demo` | Desktop | **52.1** | **196** | **196** | **0.0042** | **0** | 12 | 0 | 246,041 | 479,299 |
| `/owner` | Mobile | **150.1** | **1028** | **1028** | **0.0037** | **0** | 12 | 0 | 246,184 | 479,299 |
| `/owner` | Desktop | **51.7** | **164** | **164** | **0.0001** | **0** | 12 | 0 | 246,001 | 479,299 |
| Sau đăng nhập | Mobile / Desktop | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` | `CHƯA ĐO` |

*\*`Decoded (B)` từ Resource Timing không bao gồm `decodedBodySize` của font cross-origin (`fonts.gstatic.com`, trả `0` do không có header `Timing-Allow-Origin`).*

#### Chi tiết đủ 5 mẫu

**`/` — Mobile**
| Lượt | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | TBT (ms) | Request | Transfer (B) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 150.2 | 1356 | 1356 | 0.0419 | 5 | 12 | 247,737 |
| 2 | 150.2 | 1032 | 1032 | 0.0419 | 4 | 12 | 246,641 |
| 3 | 150.1 | 1040 | 1040 | 0.0419 | 0 | 12 | 245,822 |
| 4 | 150.1 | 1028 | 1028 | 0.0419 | 0 | 12 | 246,072 |
| 5 | 150.1 | 1232 | 1232 | 0.0419 | 3 | 12 | 246,099 |
| **Trung vị** | **150.1** | **1040** | **1040** | **0.0419** | **3** | **12** | **246,099** |

**`/` — Desktop**
| Lượt | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | TBT (ms) | Request | Transfer (B) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 51.5 | 512 | 512 | 0.0031 | 0 | 12 | 245,808 |
| 2 | 51.4 | 188 | 188 | 0.0031 | 0 | 12 | 246,045 |
| 3 | 51.5 | 172 | 172 | 0.0031 | 0 | 12 | 246,028 |
| 4 | 51.4 | 152 | 152 | 0.0031 | 0 | 12 | 245,911 |
| 5 | 51.5 | 152 | 152 | 0.0031 | 0 | 12 | 246,054 |
| **Trung vị** | **51.5** | **172** | **172** | **0.0031** | **0** | **12** | **246,028** |

**`/demo` — Mobile**
| Lượt | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | TBT (ms) | Request | Transfer (B) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 150.0 | 1248 | 1248 | 0.0240 | 57 | 12 | 246,121 |
| 2 | 150.1 | 1104 | 1104 | 0.0240 | 24 | 12 | 246,000 |
| 3 | 150.1 | 1040 | 1040 | 0.0240 | 32 | 12 | 246,139 |
| 4 | 150.1 | 1064 | 1064 | 0.0240 | 20 | 12 | 246,107 |
| 5 | 150.0 | 1524 | 1524 | 0.0240 | 20 | 12 | 245,986 |
| **Trung vị** | **150.1** | **1104** | **1104** | **0.0240** | **24** | **12** | **246,107** |

**`/demo` — Desktop**
| Lượt | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | TBT (ms) | Request | Transfer (B) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 51.3 | 184 | 184 | 0.0069 | 0 | 12 | 246,041 |
| 2 | 52.1 | 164 | 164 | 0.0042 | 0 | 12 | 246,220 |
| 3 | 345.0 | 556 | 556 | 0.0042 | 0 | 12 | 246,016 |
| 4 | 640.3 | 780 | 780 | 0.0065 | 0 | 12 | 245,997 |
| 5 | 52.0 | 196 | 196 | 0.0042 | 0 | 12 | 246,211 |
| **Trung vị** | **52.1** | **196** | **196** | **0.0042** | **0** | **12** | **246,041** |

**`/owner` — Mobile**
| Lượt | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | TBT (ms) | Request | Transfer (B) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 150.1 | 1052 | 1052 | 0.0037 | 0 | 12 | 246,184 |
| 2 | 150.0 | 1028 | 1028 | 0.0037 | 0 | 12 | 226,161 |
| 3 | 150.1 | 1028 | 1028 | 0.0037 | 0 | 12 | 246,237 |
| 4 | 150.2 | 1024 | 1024 | 0.0037 | 0 | 12 | 246,027 |
| 5 | 150.1 | 1032 | 1032 | 0.0037 | 0 | 12 | 245,979 |
| **Trung vị** | **150.1** | **1028** | **1028** | **0.0037** | **0** | **12** | **246,184** |

**`/owner` — Desktop**
| Lượt | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | TBT (ms) | Request | Transfer (B) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 51.4 | 156 | 156 | 0.0001 | 0 | 12 | 246,217 |
| 2 | 51.5 | 156 | 156 | 0.0001 | 0 | 12 | 246,001 |
| 3 | 342.8 | 820 | 820 | 0.0001 | 0 | 12 | 245,982 |
| 4 | 51.8 | 464 | 464 | 0.0001 | 0 | 12 | 246,303 |
| 5 | 51.7 | 164 | 164 | 0.0001 | 0 | 12 | 245,930 |
| **Trung vị** | **51.7** | **164** | **164** | **0.0001** | **0** | **12** | **246,001** |

#### Phân tách dung lượng theo loại tài nguyên (giống nhau trên `/`, `/demo`, `/owner`)

| Loại | Số file | Transfer (B) | Decoded (B) | Ghi chú |
|---|---:|---:|---:|---|
| JS | 1 | 106,416 | 360,224 | `index-Bk6GDeQL.js` (single bundle, chưa tách route) |
| Font | 5 | 104,272 | — | 5 file `.woff2` từ `fonts.gstatic.com` |
| CSS | 2 | 22,650 | 104,675 | `index-BeJ439mE.css` (93.9 KB decoded) + Google Fonts CSS (10.8 KB decoded) |
| Image | 2 | 12,764 | 12,291 | `studysync-icon-v2-192.png` + `favicon.svg` |
| HTML | 1 | 850 | 1,009 | SPA shell `index.html` |
| Other | 1 | 785 | 1,100 | `manifest.webmanifest` |
| API | 0 | 0 | 0 | Trang công khai không gọi backend API |

#### Waterfall đại diện — `/` Mobile (lượt trung vị)

| URL | Loại | Status | Start (ms) | Duration (ms) | Transfer (B) | Chặn render |
|---|---|---:|---:|---:|---:|---|
| `https://dong-hanh-two.vercel.app/` | HTML | 200 | 0.0 | 166.1 | 646 | — |
| `https://fonts.googleapis.com/css2?family=DM+Sans:...&family=Manrope:...` | CSS | 200 | 184.2 | 185.0 | 923 | **blocking** |
| `https://dong-hanh-two.vercel.app/assets/index-Bk6GDeQL.js` | JS | 200 | 185.2 | **790.8** | **106,285** | non-blocking |
| `https://dong-hanh-two.vercel.app/assets/index-BeJ439mE.css` | CSS | 200 | 185.7 | **384.4** | 21,303 | **blocking** |
| `https://dong-hanh-two.vercel.app/manifest.webmanifest` | Other | 200 | 194.2 | 175.1 | 579 | non-blocking |
| `https://fonts.gstatic.com/s/dmsans/v17/...K4.woff2` | Font | 200 | 998.9 | **743.1** | 37,017 | — |
| `https://fonts.gstatic.com/s/manrope/v23/...exSg.woff2` | Font | 200 | 1000.1 | **694.2** | 24,608 | — |
| `https://fonts.gstatic.com/s/dmsans/v17/...h9Q.woff2` | Font | 200 | 1000.6 | **632.2** | 18,304 | — |
| `https://fonts.gstatic.com/s/manrope/v23/...SuXd.woff2` | Font | 200 | 1001.5 | 585.8 | 15,226 | — |
| `https://fonts.gstatic.com/s/manrope/v23/...ixSuXd.woff2` | Font | 200 | 1001.7 | 429.1 | 8,451 | — |
| `https://dong-hanh-two.vercel.app/favicon.svg` | Image | 200 | 1029.9 | 196.4 | 545 | non-blocking |
| `https://dong-hanh-two.vercel.app/static/studysync-icon-v2-192.png` | Image | 200 | 1043.1 | 483.0 | 11,935 | non-blocking |

> Chuỗi nối tiếp (sequential waterfall): `HTML (0–166ms)` → `JS/CSS (184–976ms)` → `5 Font .woff2 + Images (999–1742ms)`. Trên `/demo` và `/owner` có cấu trúc waterfall gần như giống hệt.

---

### 2.2. API chậm nhất, request trùng, request nối tiếp, header cache & nén

- **API trên trang công khai (`/`, `/demo`, `/owner`):** **0 request API** (không gọi `dong-hanh.onrender.com`).
- **Request trùng:** **0** trên cả 3 trang × 2 cấu hình.
- **Tài nguyên chậm nhất trên Mobile Slow 4G:**
  1. `assets/index-Bk6GDeQL.js`: `790.8 ms` (`106,285 B` br / `360,224 B` decoded)
  2. `fonts.gstatic.com/...dmsans...K4.woff2`: `743.1 ms` (`37,017 B`)
  3. `fonts.gstatic.com/...manrope...exSg.woff2`: `694.2 ms` (`24,608 B`)
  4. `assets/index-BeJ439mE.css`: `384.4 ms` (`21,303 B` br / `93,888 B` decoded, **blocking**)
- **Header cache & nén:**

| Tài nguyên | `Cache-Control` | `Content-Encoding` | `ETag` | `Vary` | `Server` / Cache |
|---|---|---|---|---|---|
| HTML (`/`, `/demo`, `/owner`) | `public, max-age=0, must-revalidate` | `br` | Weak ETag | — | `Vercel` / `x-vercel-cache: HIT` |
| JS (`/assets/index-Bk6GDeQL.js`) | `public, max-age=0, must-revalidate` ⚠️ | `br` | Weak ETag | — | `Vercel` / `x-vercel-cache: HIT` |
| CSS (`/assets/index-BeJ439mE.css`) | `public, max-age=0, must-revalidate` ⚠️ | `br` | Weak ETag | — | `Vercel` / `x-vercel-cache: HIT` |
| Google Fonts CSS | `private, max-age=86400, stale-while-revalidate=604800` | `gzip` | — | `Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site` | `ESF` |
| Font `.woff2` (`fonts.gstatic.com`) | `public, max-age=31536000` | — (đã nén woff2) | — | — | `sffe` |
| Image (`favicon.svg`, `studysync-icon-v2-192.png`) | `public, max-age=0, must-revalidate` ⚠️ | — | Strong ETag | — | `Vercel` / `x-vercel-cache: HIT` |
| Manifest (`manifest.webmanifest`) | `public, max-age=0, must-revalidate` | `br` | Weak ETag | — | `Vercel` / `x-vercel-cache: HIT` |
| API (`GET /health`) | — | `br` | — | `Origin, Accept-Encoding` | `cloudflare` (`cf-cache-status: DYNAMIC`, `x-render-origin-server: uvicorn`, `server-timing: app;dur=11.65`) |

---

### 2.3. Cold start vs Warm (`GET https://dong-hanh.onrender.com/health`)

Thực hiện **ĐẦU TIÊN** ngay sau khi xác nhận URL từ bundle Vercel, trước mọi request khác tới backend.

| Mẫu | Thời điểm (UTC) | Thời điểm (`+07:00`) | HTTP | TTFB (ms) | Total (ms) |
|---|---|---|---:|---:|---:|
| **Request #1** | `2026-12-30T04:22:10.359Z` | `2026-12-30T11:22:10.359+07:00` | 200 | **270.8** | **272.9** |
| Warm #1 | `2026-12-30T04:22:11.645Z` | — | 200 | 110.7 | 111.2 |
| Warm #2 | `2026-12-30T04:22:12.771Z` | — | 200 | 212.6 | 213.1 |
| Warm #3 | `2026-12-30T04:22:13.988Z` | — | 200 | 119.4 | 119.8 |
| Warm #4 | `2026-12-30T04:22:15.119Z` | — | 200 | 93.4 | 94.1 |
| Warm #5 | `2026-12-30T04:22:16.218Z` | — | 200 | 112.3 | 112.7 |
| **Trung vị Warm (5 lần)** | — | — | 200 | **112.3** | **112.7** |

- **Response body:** `{"status":"ok","service":"StudySync Unified App"}` (`content-length: 52`, `content-encoding: br`, `server-timing: app;dur=11.65`).
- **Kết luận trung thực về cold start:** Request #1 trả về trong `272.9 ms` (nhanh ngang warm, chỉ chênh `~160 ms` do thiết lập TLS/kết nối đầu tiên). Do đó:
  > **Cold start sau nghỉ ≥ 20 phút: `CHƯA ĐO` (backend đã ở trạng thái warm tại thời điểm đo; chưa chờ idle 20 phút).**

---

### 2.4. Thao tác không ghi dữ liệu (Read-only interactions)

- **Điều hướng giữa `/`, `/demo`, `/owner`:** cả 3 route đều là SPA (tải cùng `index-Bk6GDeQL.js`), render client-side nhanh, không phát sinh request API.
- **Tương tác cục bộ trên `/demo`:** Script tự động quét button/tab văn bản ngắn trên `/demo` chỉ thấy nút `AI` (bị loại theo quy tắc an toàn: **không gọi AI**). Chưa đo được thao tác mở tab/lọc bài tập cục bộ trên `/demo` qua selector text tự động → ghi **`CHƯA ĐO`**.
- **Thao tác yêu cầu đăng nhập tài khoản thật:** **`CHƯA ĐO` (chưa cấp tài khoản test qua biến môi trường)**.

---

## 3. Bảng xếp từ chậm nhất đến nhanh nhất

| Màn hình hoặc API | Số đo | Nguyên nhân | Cách sửa đề xuất | Tác động | Rủi ro |
|---|---|---|---|---|---|
| `/demo` (Mobile Slow 4G, CPU 4x) | FCP/LCP **1104 ms**, TBT **24 ms** (max **57 ms**), 12 req, **246.1 KB** transfer | Nghi ngờ: bundle đơn `index-Bk6GDeQL.js` (360.2 KB decoded) + 2 CSS chặn render + 5 font `.woff2` tải nối tiếp sau JS/CSS | Code-splitting theo route (`React.lazy` cho `/demo`, `/owner`), giảm trọng lượng font/CSS | Cao (giảm TBT & LCP mobile) | Thấp |
| `/` (Mobile Slow 4G, CPU 4x) | FCP/LCP **1040 ms**, CLS **0.0419**, TBT **3 ms**, 12 req, **246.1 KB** transfer | Nghi ngờ: 2 CSS chặn render (`index-BeJ439mE.css` 384ms + Google Fonts CSS 185ms), 5 font `.woff2` tải muộn ở `t≈1000ms` gây CLS nhẹ | Thêm `preload` cho font chính + `font-display: swap`, gộp/tối ưu CSS critical | Trung bình–Cao | Thấp |
| `/owner` (Mobile Slow 4G, CPU 4x) | FCP/LCP **1028 ms**, CLS **0.0037**, TBT **0 ms**, 12 req, **246.2 KB** transfer | Nghi ngờ: tải nguyên bundle chính `index-Bk6GDeQL.js` dù là trang riêng | Code-splitting route `/owner` | Trung bình | Thấp |
| `assets/index-Bk6GDeQL.js` & `assets/index-BeJ439mE.css` (header cache) | `Cache-Control: public, max-age=0, must-revalidate` (mọi lượt quay lại phải revalidate) | `BAITHI/web-client/vercel.json` chưa cấu hình `headers` cho `/assets/*` | Thêm `headers` cho `/assets/(.*)` với `Cache-Control: public, max-age=31536000, immutable` | Cao (cho repeat visit) | Rất thấp (file đã hash) |
| `GET /health` (Backend Render, Request #1) | TTFB **270.8 ms**, Total **272.9 ms** (`app;dur=11.65`) | Backend đang warm sẵn; độ trễ chủ yếu do RTT mạng + TLS handshake đầu tiên | Cold start sau nghỉ ≥ 20 phút cần đo riêng; với Render Free có thể cân nhắc keep-alive/upgrade nếu cần SLA | Thấp (warm) / Cao (nếu cold) | Trung bình |
| `/demo` (Desktop) | FCP/LCP **196 ms** (outlier 556/780 ms do TTFB), CLS **0.0042**, TBT **0 ms** | TTFB Desktop dao động 51–640 ms (lượt 3–4) | Theo dõi thêm độ trễ cạnh Vercel `hkg1` | Thấp | Không |
| `/` (Desktop) | FCP/LCP **172 ms**, CLS **0.0031**, TBT **0 ms** | Mạng thật không throttle, edge `HIT` | Giữ nguyên | — | — |
| `/owner` (Desktop) | FCP/LCP **164 ms**, CLS **0.0001**, TBT **0 ms** | Mạng thật không throttle, edge `HIT` | Giữ nguyên | — | — |
| `GET /health` (Backend Render, Warm) | TTFB **112.3 ms**, Total **112.7 ms** (trung vị 5 lượt) | `app;dur=11.65 ms`, phần lớn là RTT Cloudflare HKG → Render | Không cần tối ưu endpoint `/health` | — | — |

---

## 4. 3 việc nên làm trước

1. **Bật immutable cache cho tài nguyên đã hash (`/assets/*`) trong `BAITHI/web-client/vercel.json`:**
   - Hiện tại cả `index-Bk6GDeQL.js` (106 KB br) và `index-BeJ439mE.css` (21 KB br) đều trả `Cache-Control: public, max-age=0, must-revalidate`. Đặt `public, max-age=31536000, immutable` cho `/assets/(.*)` giúp người dùng quay lại không phải revalidate. *(Tác động cao, rủi ro rất thấp.)*
2. **Tách code theo route (`React.lazy` / dynamic `import()`) cho `/demo` và `/owner`:**
   - Hiện cả 3 route tải chung 1 bundle `360.2 KB` decoded (`790.8 ms` trên Mobile Slow 4G). Tách route giúp giảm JS ban đầu và hạ TBT trên `/demo` mobile (`24 ms` trung vị, peak `57 ms`). *(Tác động cao, rủi ro thấp.)*
3. **Giảm chuỗi waterfall font (5 file `.woff2`, ~104 KB, bắt đầu tải ở `t≈1000 ms`):**
   - Rút gọn weight không dùng trong request Google Fonts CSS hoặc self-host/preload font chính để giảm FCP/LCP và CLS nhẹ (`0.0419` trên `/`, `0.0240` trên `/demo`). *(Tác động trung bình–cao, rủi ro thấp.)*
