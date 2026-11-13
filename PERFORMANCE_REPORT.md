# Performance Report

## Measurement Notes

- Measurements were taken on 2026-10-02 against loopback HTTP servers, using disposable data directories and benchmark-only student accounts.
- This is the baseline of the current worktree, which already contains earlier local changes. No historical pre-change timings were available; none are inferred.
- Local timings exclude Internet, Render spin-up, Neon cold-start, and production data volume. Browser timing is from a headless browser on this workstation.
- UI was inspected but not changed for this baseline.

## Baseline

| Application / feature | Requests | API / render timing | Total duration | Sample |
|---|---:|---:|---:|---|
| StudySync login to student schedule ready | 12 same-origin | Login API median 90.2 ms; dashboard API 50.1 ms; DOMContentLoaded 99 ms; load 125.3 ms | 877 ms median (range 844-997 ms) | 5 browser trials for total; component timings from one browser run; APIs repeated 12/25 times |
| DongHanh login to Main ready | 4 same-origin | Login API median 98.6 ms; session API 5.3 ms; Main DOMContentLoaded 56.9 ms; load 109.1 ms | 323 ms | One browser run; API 12/15 requests |
| StudySync schedule save API | 10 successful requests | Median 14.9 ms; P95 19.1 ms | Not a page flow | Local JSON store; temporary student |
| StudySync assignment create API | 10 successful requests | Median 20.6 ms; P95 54.3 ms | Not a page flow | Local JSON store; temporary student |
| StudySync profile update API | 10 successful requests | Median 10.9 ms; P95 22.1 ms | Not a page flow | Local JSON store; temporary student |
| StudySync parent dashboard API | 25 requests | Median 7.6 ms; P95 12 ms | Not a page flow | Temporary parent with no linked children |
| StudySync owner APIs | 25 requests each | Overview median 3.2 ms/P95 6.2 ms; users median 4.9 ms/P95 7 ms | Not a page flow | Temporary owner and local JSON store |
| StudySync tab switch: schedule/assignments | No network requests | Median 7.2 ms; P95 12.5 ms from click to active view | Not a page flow | 20 browser interactions after final retry adjustment |
| Gemini timetable image import | Not measured against live Gemini | Not measured | Not measured | Requires `TIMETABLE_GEMINI_API_KEY`; third-party latency/quota are outside local loopback benchmarks |

## Current Test Baseline

- DongHanh: 26 passed.
- StudySync: 89 passed, 16 skipped.
- Parent-children endpoint now requires a parent bearer session and binds the query username to the authenticated parent.

## Bottlenecks Identified

1. StudySync login JavaScript waits a fixed 600 ms after successful authentication before navigating. The measured login-to-dashboard median is 877 ms, while the API login median is about 90 ms.
2. StudySync makes 12 same-origin requests from login click through dashboard readiness. The startup calls include push status, OCR availability, parent-link inbox, and dashboard data. Some are independent/background work.
3. DongHanh login-to-dashboard is 323 ms locally. PBKDF2 account verification accounts for most of the measured login API time; its cost will not be weakened.
4. Production Render/Neon latency was not benchmarked in this report; local numbers cannot predict cold-start or public-network latency.

## Changes

### Applied after baseline

- Removed the fixed 600 ms post-login timer; navigation starts immediately after successful authentication. No markup, text, styling, or auth behavior changed.
- Student and parent schedule/task dashboards refresh every 60 seconds while the page is visible and the user is not editing. Concurrent refreshes share one in-flight promise.
- Parent-link inbox and owner username-bot status are normal-priority data and refresh every 180 seconds. The link inbox only polls while Overview is visible; link actions still force an immediate refresh.
- Login and registration remain event-driven: they run on form submission, not on a background polling cycle.
- Secured `/api/parent/children` with session/role checks after the baseline exposed an unauthenticated data leak.
- No database indexes or schema changes were needed; local API timings were already below 55 ms P95 for the tested fixtures.

## Final Benchmark

| Feature | Before | After | Improvement |
|---|---:|---:|---:|
| StudySync login to schedule ready | 877 ms median, 12 requests | 240 ms median, 11 requests | 637 ms faster (72.6%); one fewer request |
| StudySync schedule/assignment tab switch | Not measured before | 7.2 ms median, 12.5 ms P95 | After-only measurement |

The five post-change login trials were 504, 222, 240, 375, and 221 ms. Inbox verification measured 0 inbox requests on initial schedule view and 1 request on entering Overview. Both browser probes reported zero console errors and zero failed requests. Component API times were not re-collected in the post-change run; the comparison is limited to total flow and request count.

## Regression

- UI redesign: none; no CSS or visual properties changed.
- Security: authentication, authorization, and password hashing remain enabled; parent-child listing now checks its session.
- Browser: StudySync login/dashboard and tab switching passed; zero console errors and failed requests.
- DongHanh tests: PASS (26/26).
- StudySync tests: PASS (89 passed, 16 skipped).

## Remaining Bottlenecks

- Public Render Free cold-start and Neon idle-compute latency are outside this loopback baseline.
- Gemini image extraction is an external API call; latency and quota depend on Google's service and are not claimed to meet 1-2 seconds.
- Local assignment/profile/parent/owner API timings are recorded above; production data-volume and hosted-service timings remain unmeasured.
- The earlier HTTP benchmark endpoint and test account ran against disposable local storage, not PostgreSQL or Render.

## Request Timing Instrumentation (2026-11-13)

- FastAPI adds `Server-Timing: app;dur=<milliseconds>` to `/api/*` and `/health` responses and exposes the header through the configured CORS policy.
- The value measures elapsed time inside the ASGI app, including downstream waits such as database/network calls. It is not pure Python CPU time and does not include DNS/TCP/TLS, client-to-server network latency, or Render cold start before the app begins handling the request.
- Use browser DevTools → Network → response headers to inspect `Server-Timing`; compare it with browser TTFB/total duration from the same request. The difference is an approximate network/proxy/runtime remainder, not a precise network-only measurement.
- Do not log request query strings, bodies, usernames, tokens, or student data for latency measurement. The timing header contains only an elapsed duration.
- This instrumentation is a measurement baseline, not evidence that Rust is required. Profile any CPU-heavy endpoint before considering a PyO3 implementation.

## Isolated Local API Benchmark (2026-11-13)

- Measured FastAPI on loopback with Python 3.14.10, a disposable `STUDYSYNC_DATA_DIR`, empty JSON/SQLite stores, one-use benchmark accounts, no Neon URL, and no production data. Each operation had 3 warm-up calls followed by 40 timed calls; schedule/assignment dashboard fixtures contained 5 schedule slots and 30 tasks. Parent dashboard used one linked student with 30 tasks.
- `wall` is client-observed loopback request duration. `app` is the `Server-Timing` duration inside ASGI. p95 uses nearest-rank over 40 samples. These measurements exclude real Internet, Render cold starts, Neon, Gemini and FCM.

| API flow | Wall p50 | Wall p95 | App p50 | App p95 |
|---|---:|---:|---:|---:|
| Login | 31.0 ms | 32.3 ms | 29.5 ms | 30.8 ms |
| Student dashboard, 30 tasks | 5.6 ms | 6.6 ms | 4.0 ms | 4.6 ms |
| Schedule read, 5 slots | 5.2 ms | 6.2 ms | 3.5 ms | 4.4 ms |
| Schedule upsert | 8.8 ms | 10.2 ms | 7.3 ms | 8.4 ms |
| Assignment create | 11.4 ms | 12.9 ms | 9.9 ms | 11.4 ms |
| Assignment completion toggle | 12.6 ms | 15.6 ms | 10.9 ms | 13.4 ms |
| Parent dashboard, 1 linked student/30 tasks | 6.3 ms | 10.0 ms | 4.6 ms | 7.6 ms |

- Browser login/dashboard route still loaded with HTTP 200, zero failed requests and zero console errors in the local React/Vite preview. This is a startup/render smoke check, not a 40-sample browser-flow benchmark.
- Compared with the older October baseline, these local figures are lower for several overlapping endpoints, but runtime, fixture, sample count and storage conditions were not held constant. Do not attribute the difference to a specific code change or claim production latency improved from this comparison alone.
- Owner, push delivery, Gemini image import, production PostgreSQL, Render cold start and user-visible browser flows after authentication were not measured in this run. No UI or application behavior was changed for the benchmark.
