import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "BAITHI", "web-client", "dist");
const SCREENSHOT_DIR = path.join(ROOT, "docs", "audit", "screenshots");
const VENV_PY = path.join(process.env.TEMP, "donghanh-p0-venv", "Scripts", "python.exe");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const API_PORT = 18000;
const WEB_PORT = 18080;
const CDP_PORT = 9224;
const TMP_DATA = path.join(os.tmpdir(), `donghanh-p0-tmpdata-${Date.now()}`);

fs.mkdirSync(TMP_DATA, { recursive: true });
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Number(((s[m - 1] + s[m]) / 2).toFixed(2));
};

// Build isolated env (no production DB/AI/FCM/SMTP)
const cleanEnv = {
  ...process.env,
  GEMINI_API_KEY: "",
  GOOGLE_GEMINI_BASE_URL: "",
  TIMETABLE_GEMINI_API_KEY: "",
  STUDYSYNC_DATABASE_URL: "",
  FIREBASE_SERVICE_ACCOUNT_JSON: "",
  FIREBASE_PROJECT_ID: "",
  FIREBASE_VAPID_KEY: "",
  FCM_ENABLED: "false",
  REMINDER_TICK_ENABLED: "false",
  STUDYSYNC_DATA_DIR: TMP_DATA,
  STUDYSYNC_SESSION_SECRET: "local-audit-p0-ephemeral-secret-not-for-prod-12345",
  STUDYSYNC_CORS_ORIGINS: `http://127.0.0.1:${WEB_PORT}`,
  PUBLIC_APP_URL: `http://127.0.0.1:${WEB_PORT}`,
};

// Seed fake owner account in temp dir using python hashlib pbkdf2_sha256
const seedOwner = spawnSync(VENV_PY, ["-c", `
import base64, hashlib, json, os
salt = os.urandom(16)
dk = hashlib.pbkdf2_hmac("sha256", b"AuditOwner123!", salt, 310000)
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode("ascii")
pw_hash = f"pbkdf2_sha256:310000:{b64(salt)}:{b64(dk)}"
path = os.path.join(os.environ["STUDYSYNC_DATA_DIR"], "admin_accounts.json")
with open(path, "w", encoding="utf-8") as f:
    json.dump([{"username": "audit_owner", "password_hash": pw_hash, "role": "owner", "is_active": True}], f)
`], { env: cleanEnv, stdio: "inherit" });
if (seedOwner.status !== 0) throw new Error("Failed to seed fake owner account");

async function waitForHealth(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Backend not healthy at ${url}`);
}

async function apiJson(url, opts = {}) {
  const r = await fetch(url, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, data };
}

function createCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  });
  const ready = new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  return {
    ready,
    on(method, fn) {
      if (!listeners.has(method)) listeners.set(method, []);
      listeners.get(method).push(fn);
    },
    clearListeners(method) {
      listeners.delete(method);
    },
    async send(method, params = {}) {
      await ready;
      const msgId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(msgId, { resolve, reject });
        ws.send(JSON.stringify({ id: msgId, method, params }));
      });
    },
    close: () => ws.close(),
  };
}

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error("CDP endpoint not ready");
}

const staticServer = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let filePath = path.join(DIST_DIR, urlPath === "/" ? "index.html" : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

const uvicorn = spawn(VENV_PY, ["-m", "uvicorn", "web_app:app", "--host", "127.0.0.1", "--port", String(API_PORT)], {
  cwd: path.join(ROOT, "BAITHI"),
  env: cleanEnv,
  stdio: "ignore",
});

let edge;
try {
  await waitForHealth(`http://127.0.0.1:${API_PORT}/health`);
  await new Promise((r) => staticServer.listen(WEB_PORT, "127.0.0.1", r));
  const apiBase = `http://127.0.0.1:${API_PORT}`;
  const webBase = `http://127.0.0.1:${WEB_PORT}`;

  // Seed fake Student, Parent, Owner
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit01", password: "AuditPass123!", role: "student", full_name: "Nguyen Audit A", class_name: "8/1" }),
  });
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "ph_audit01", password: "AuditPass123!", role: "parent", full_name: "Tran Phu Huynh", class_name: "" }),
  });

  const sLogin = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit01", password: "AuditPass123!" }),
  });
  const pLogin = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "ph_audit01", password: "AuditPass123!" }),
  });
  const oLogin = await apiJson(`${apiBase}/api/owner/login`, {
    method: "POST",
    body: JSON.stringify({ username: "audit_owner", password: "AuditOwner123!" }),
  });

  const sToken = sLogin.data.token;
  const pToken = pLogin.data.token;
  const oToken = oLogin.data.token;

  // Seed schedule & tasks for student
  const slots = [
    { session: "morning", day: "2", period: 1, subject: "Toán", lecturer: "Thầy A" },
    { session: "morning", day: "2", period: 2, subject: "Văn", lecturer: "Cô B" },
    { session: "morning", day: "3", period: 1, subject: "Anh", lecturer: "Cô C" },
    { session: "morning", day: "3", period: 2, subject: "Lý", lecturer: "Thầy D" },
    { session: "morning", day: "4", period: 1, subject: "Hóa", lecturer: "Cô E" },
    { session: "afternoon", day: "4", period: 1, subject: "Sử", lecturer: "Thầy F" },
  ].map((s) => ({ ...s, username: "hs_audit01" }));
  await apiJson(`${apiBase}/api/schedule/slots`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sToken}` },
    body: JSON.stringify({ slots }),
  });

  for (let i = 1; i <= 8; i++) {
    await apiJson(`${apiBase}/api/assignments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({
        username: "hs_audit01",
        title: `Bài tập Audit ${i}`,
        subject: i % 2 === 0 ? "Toán" : "Anh",
        due_date: `2026-12-${String(20 + (i % 10)).padStart(2, "0")}`,
        due_time: "20:00",
        priority: i <= 2 ? "Cao" : "Trung bình",
      }),
    });
  }

  // Link parent -> student
  const studentId = sLogin.data.user?.student_id;
  if (studentId) {
    await apiJson(`${apiBase}/api/parent/link-student`, {
      method: "POST",
      headers: { Authorization: `Bearer ${pToken}` },
      body: JSON.stringify({ parent_username: "ph_audit01", student_id: studentId }),
    });
    const reqs = await apiJson(`${apiBase}/api/student/link-requests?username=hs_audit01`, {
      headers: { Authorization: `Bearer ${sToken}` },
    });
    const firstReq = (reqs.data.requests || [])[0];
    if (firstReq) {
      await apiJson(`${apiBase}/api/student/link-requests/respond`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sToken}` },
        body: JSON.stringify({ student_username: "hs_audit01", request_id: firstReq.id, accept: true }),
      });
    }
  }

  // RBAC checks
  const rbac = {
    unauthDashboardStatus: (await apiJson(`${apiBase}/api/dashboard/student?username=hs_audit01`)).status,
    studentHitsOwnerUsersStatus: (await apiJson(`${apiBase}/api/owner/users`, { headers: { Authorization: `Bearer ${sToken}` } })).status,
    parentHitsStudentScheduleStatus: (await apiJson(`${apiBase}/api/schedule/slots?username=hs_audit01`, { headers: { Authorization: `Bearer ${pToken}` } })).status,
    loginAll3Roles: sLogin.ok && pLogin.ok && oLogin.ok,
  };

  // Start Edge with CDP
  const profileDir = path.join(os.tmpdir(), `edge-p0-${Date.now()}`);
  edge = spawn(EDGE_PATH, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${CDP_PORT}`,
    "about:blank",
  ], { stdio: "ignore" });

  const wsUrl = await getWsUrl();
  const cdp = createCdp(wsUrl);
  await cdp.send("Page.enable");
  await cdp.send("Network.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });

  const perfObserverScript = `
    window.__p0 = { lcp: 0, cls: 0, tbt: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__p0.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__p0.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.duration > 50) window.__p0.tbt += (e.duration - 50);
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {}
  `;

  async function measurePortal(name, urlPath, seedStorageJs, screenshotName) {
    const trials = [];
    let lastReqs = 0;
    let lastDuplicates = 0;

    for (let t = 0; t < 5; t++) {
      const reqUrls = [];
      cdp.clearListeners("Network.requestWillBeSent");
      cdp.on("Network.requestWillBeSent", (p) => {
        if (p?.request?.url?.startsWith("http://127.0.0.1:")) reqUrls.push(p.request.url);
      });

      const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `${seedStorageJs}\n${perfObserverScript}`,
      });
      await cdp.send("Page.navigate", { url: `${webBase}${urlPath}` });
      await sleep(2200);
      const evalRes = await cdp.send("Runtime.evaluate", {
        expression: `window.__p0`,
        returnByValue: true,
      });
      const metrics = evalRes.result.value || { lcp: 0, cls: 0, tbt: 0 };
      const uniqueUrls = new Set(reqUrls);
      lastReqs = reqUrls.length;
      lastDuplicates = reqUrls.length - uniqueUrls.size;
      trials.push({
        lcpMs: Math.round(metrics.lcp),
        cls: Number(metrics.cls.toFixed(4)),
        tbtMs: Math.round(metrics.tbt),
        requests: reqUrls.length,
        duplicates: lastDuplicates,
      });

      if (t === 4 && screenshotName) {
        const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(SCREENSHOT_DIR, screenshotName), Buffer.from(shot.data, "base64"));
      }
      await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }

    return {
      portal: name,
      trials,
      median: {
        lcpMs: median(trials.map((x) => x.lcpMs)),
        cls: median(trials.map((x) => x.cls)),
        tbtMs: median(trials.map((x) => x.tbtMs)),
        requests: median(trials.map((x) => x.requests)),
        duplicates: median(trials.map((x) => x.duplicates)),
      },
      lastReqs,
      lastDuplicates,
    };
  }

  const studentRes = await measurePortal(
    "student",
    "/student",
    `localStorage.clear(); sessionStorage.clear(); localStorage.setItem("study_sync_user", ${JSON.stringify(JSON.stringify(sLogin.data.user))}); localStorage.setItem("study_sync_session_token", ${JSON.stringify(sToken)});`,
    "student-dashboard-mobile.png",
  );
  const parentRes = await measurePortal(
    "parent",
    "/parent",
    `localStorage.clear(); sessionStorage.clear(); localStorage.setItem("study_sync_user", ${JSON.stringify(JSON.stringify(pLogin.data.user))}); localStorage.setItem("study_sync_session_token", ${JSON.stringify(pToken)});`,
    "parent-dashboard-mobile.png",
  );
  const ownerRes = await measurePortal(
    "owner",
    "/owner",
    `localStorage.clear(); sessionStorage.clear(); localStorage.setItem("study_sync_owner_username", "audit_owner"); localStorage.setItem("study_sync_owner_token", ${JSON.stringify(oToken)});`,
    "owner-dashboard-mobile.png",
  );

  // Account switch cache isolation check (Student -> Sign out)
  await cdp.send("Page.navigate", { url: `${webBase}/student` });
  await sleep(800);
  const signOutCheck = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      localStorage.setItem("study_sync_user", ${JSON.stringify(JSON.stringify(sLogin.data.user))});
      localStorage.setItem("study_sync_session_token", ${JSON.stringify(sToken)});
      const btn = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Đăng xuất"));
      if (btn) btn.click();
      return {
        clickedSignOut: Boolean(btn),
        remainingUserKey: localStorage.getItem("study_sync_user"),
        remainingTokenKey: localStorage.getItem("study_sync_session_token"),
        remainingSessionKeys: Object.keys(sessionStorage),
      };
    })()`,
    returnByValue: true,
  });

  cdp.close();
  console.log(JSON.stringify({
    config: {
      viewport: "390x844 mobile touch",
      cpuThrottle: "4x",
      network: "Slow 4G (150ms RTT, 1.6 Mbps down, 750 kbps up, cache disabled)",
      trialsPerPortal: 5,
    },
    rbac,
    portals: [studentRes, parentRes, ownerRes],
    accountSwitchCheck: signOutCheck.result.value,
  }, null, 2));
} finally {
  if (edge) edge.kill();
  staticServer.close();
  uvicorn.kill();
  await sleep(300);
  try { fs.rmSync(TMP_DATA, { recursive: true, force: true }); } catch {}
}
