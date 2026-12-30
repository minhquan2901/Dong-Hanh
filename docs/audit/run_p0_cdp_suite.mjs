import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "BAITHI", "web-client", "dist");
const SCREENSHOT_DIR = path.join(ROOT, "docs", "audit", "screenshots");
const VENV_PY = path.join(process.env.TEMP, "donghanh-p0-venv", "Scripts", "python.exe");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const API_PORT = 18000;
const WEB_PORT = 18080;
const CDP_PORT = 9225;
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

// Isolated clean env: no production DB, AI, FCM, email, Render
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
  OWNER_USERNAME: "audit_owner",
  OWNER_PASSWORD: "AuditOwner123!",
  STUDYSYNC_DATA_DIR: TMP_DATA,
  STUDYSYNC_SESSION_SECRET: "local-audit-p0-ephemeral-secret-not-for-prod-12345",
  STUDYSYNC_CORS_ORIGINS: `http://127.0.0.1:${WEB_PORT}`,
  PUBLIC_APP_URL: `http://127.0.0.1:${WEB_PORT}`,
};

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

  // Seed 4 fake accounts: Student A, Student B, Parent, Owner
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit01", password: "AuditPass123!", role: "student", full_name: "Nguyen Audit A", class_name: "8/1" }),
  });
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit02", password: "AuditPass123!", role: "student", full_name: "Le Audit B", class_name: "8/2" }),
  });
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "ph_audit01", password: "AuditPass123!", role: "parent", full_name: "Tran Phu Huynh", class_name: "" }),
  });

  const sLogin = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit01", password: "AuditPass123!" }),
  });
  const s2Login = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit02", password: "AuditPass123!" }),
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
  const s2Token = s2Login.data.token;
  const pToken = pLogin.data.token;
  const oToken = oLogin.data.token;

  // Seed schedule & tasks for Student A
  const slots = [
    { session: "morning", day: "2", period: 1, subject: "Toán", lecturer: "Thầy A" },
    { session: "morning", day: "2", period: 2, subject: "Văn", lecturer: "Cô B" },
    { session: "morning", day: "3", period: 1, subject: "Anh", lecturer: "Cô C" },
    { session: "morning", day: "3", period: 2, subject: "Lý", lecturer: "Thầy D" },
  ].map((s) => ({ ...s, username: "hs_audit01" }));
  await apiJson(`${apiBase}/api/schedule/slots`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sToken}` },
    body: JSON.stringify({ slots }),
  });

  await apiJson(`${apiBase}/api/assignments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sToken}` },
    body: JSON.stringify({
      username: "hs_audit01",
      title: "TASK_ONLY_USER_A",
      subject: "Toán",
      due_date: "2026-12-28",
      due_time: "20:00",
      priority: "Cao",
    }),
  });
  await apiJson(`${apiBase}/api/assignments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${s2Token}` },
    body: JSON.stringify({
      username: "hs_audit02",
      title: "TASK_ONLY_USER_B",
      subject: "Anh",
      due_date: "2026-12-29",
      due_time: "20:00",
      priority: "Trung bình",
    }),
  });

  // Link parent -> Student A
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
    loginStudent: sLogin.status,
    loginStudent2: s2Login.status,
    loginParent: pLogin.status,
    loginOwner: oLogin.status,
    loginAll3Roles: sLogin.ok && pLogin.ok && oLogin.ok,
    unauthDashboardStatus: (await apiJson(`${apiBase}/api/dashboard/student?username=hs_audit01`)).status,
    studentHitsOwnerUsersStatus: (await apiJson(`${apiBase}/api/owner/users`, { headers: { Authorization: `Bearer ${sToken}` } })).status,
    parentHitsStudentScheduleStatus: (await apiJson(`${apiBase}/api/schedule/slots?username=hs_audit01`, { headers: { Authorization: `Bearer ${pToken}` } })).status,
    studentAHitsStudentBDashboardStatus: (await apiJson(`${apiBase}/api/dashboard/student?username=hs_audit02`, { headers: { Authorization: `Bearer ${sToken}` } })).status,
  };

  // Start Edge CDP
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

  // Observers ALWAYS installed first in isolated try/catch; storage seeded ONLY on webBase origin
  const perfScript = `
    window.__p0 = { lcp: 0, fcp: 0, cls: 0, tbt: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (e.name === "first-contentful-paint") window.__p0.fcp = e.startTime;
      }).observe({ type: "paint", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__p0.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__p0.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.duration > 50 && e.startTime >= window.__p0.fcp) window.__p0.tbt += (e.duration - 50);
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {}
  `;

  async function measurePortal(name, urlPath, expectedText, seedJs, screenshotName) {
    const trials = [];
    let waterfall = [];

    for (let t = 0; t < 5; t++) {
      const reqMap = new Map();
      cdp.clearListeners("Network.requestWillBeSent");
      cdp.clearListeners("Network.responseReceived");
      cdp.clearListeners("Network.loadingFinished");
      let t0 = null;

      cdp.on("Network.requestWillBeSent", (p) => {
        if (!p?.request?.url) return;
        if (t0 === null) t0 = p.timestamp;
        reqMap.set(p.requestId, {
          url: p.request.url.replace(webBase, "").replace(apiBase, "[api]"),
          startMs: Math.round((p.timestamp - t0) * 1000),
          status: 0,
          durationMs: 0,
          bytes: 0,
        });
      });
      cdp.on("Network.responseReceived", (p) => {
        const entry = reqMap.get(p.requestId);
        if (entry) entry.status = p.response.status;
      });
      cdp.on("Network.loadingFinished", (p) => {
        const entry = reqMap.get(p.requestId);
        if (entry && t0 !== null) {
          entry.durationMs = Math.max(0, Math.round((p.timestamp - t0) * 1000) - entry.startMs);
          entry.bytes = p.encodedDataLength || 0;
        }
      });

      const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `${perfScript}\n if (location.origin === "${webBase}") { ${seedJs} }`,
      });

      await cdp.send("Page.navigate", { url: `${webBase}${urlPath}` });
      // Wait up to 15s for expected dashboard text
      let rendered = false;
      for (let i = 0; i < 60; i++) {
        const check = await cdp.send("Runtime.evaluate", {
          expression: `document.body ? document.body.innerText : ""`,
          returnByValue: true,
        });
        if (check.result?.value?.includes(expectedText)) {
          rendered = true;
          break;
        }
        await sleep(250);
      }
      await sleep(1200);

      const evalRes = await cdp.send("Runtime.evaluate", {
        expression: `window.__p0`,
        returnByValue: true,
      });
      const m = evalRes.result.value || { lcp: 0, fcp: 0, cls: 0, tbt: 0 };
      const reqList = [...reqMap.values()].filter((r) => !r.url.startsWith("data:"));
      const urlSet = new Set(reqList.map((r) => r.url));
      trials.push({
        rendered,
        fcpMs: Math.round(m.fcp),
        lcpMs: Math.round(m.lcp),
        cls: Number(m.cls.toFixed(4)),
        tbtMs: Math.round(m.tbt),
        requests: reqList.length,
        duplicates: reqList.length - urlSet.size,
      });

      if (t === 4) {
        waterfall = reqList;
        if (screenshotName) {
          const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
          fs.writeFileSync(path.join(SCREENSHOT_DIR, screenshotName), Buffer.from(shot.data, "base64"));
        }
      }
      await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }

    return {
      portal: name,
      trials,
      median: {
        fcpMs: median(trials.map((x) => x.fcpMs)),
        lcpMs: median(trials.map((x) => x.lcpMs)),
        cls: median(trials.map((x) => x.cls)),
        tbtMs: median(trials.map((x) => x.tbtMs)),
        requests: median(trials.map((x) => x.requests)),
        duplicates: median(trials.map((x) => x.duplicates)),
      },
      waterfall,
    };
  }

  const studentRes = await measurePortal(
    "student",
    "/student",
    "Nguyen Audit A",
    `localStorage.clear(); sessionStorage.clear(); localStorage.setItem("study_sync_user", ${JSON.stringify(JSON.stringify(sLogin.data.user))}); localStorage.setItem("study_sync_session_token", ${JSON.stringify(sToken)});`,
    "student-dashboard-mobile.png",
  );
  const parentRes = await measurePortal(
    "parent",
    "/parent",
    "Tran Phu Huynh",
    `localStorage.clear(); sessionStorage.clear(); localStorage.setItem("study_sync_user", ${JSON.stringify(JSON.stringify(pLogin.data.user))}); localStorage.setItem("study_sync_session_token", ${JSON.stringify(pToken)});`,
    "parent-dashboard-mobile.png",
  );
  const ownerRes = await measurePortal(
    "owner",
    "/owner",
    "Xin chào audit_owner",
    `localStorage.clear(); sessionStorage.clear(); localStorage.setItem("study_sync_owner_username", "audit_owner"); localStorage.setItem("study_sync_owner_token", ${JSON.stringify(oToken)});`,
    "owner-dashboard-mobile.png",
  );

  // Measure post-login interactions on Owner (tab switch + search) at CPU 4x
  const ownerInteractions = await cdp.send("Runtime.evaluate", {
    expression: `(async () => {
      const waitFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const t0 = performance.now();
      const usersTab = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Tài khoản"));
      if (usersTab) usersTab.click();
      await waitFrame();
      const tabSwitchMs = Math.round(performance.now() - t0);

      const input = document.querySelector(".user-filter input");
      let searchMs = -1;
      if (input) {
        const t1 = performance.now();
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, "hs_audit01");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await waitFrame();
        searchMs = Math.round(performance.now() - t1);
      }
      return { tabSwitchMs, searchMs, bodyHasUserA: document.body.innerText.includes("hs_audit01") };
    })()`,
    awaitPromise: true,
    returnByValue: true,
  });

  // Account switch check: Student A -> Sign out -> Student B
  await cdp.send("Runtime.evaluate", {
    expression: `localStorage.clear(); sessionStorage.clear(); localStorage.setItem("study_sync_user", ${JSON.stringify(JSON.stringify(sLogin.data.user))}); localStorage.setItem("study_sync_session_token", ${JSON.stringify(sToken)});`,
  });
  await cdp.send("Page.navigate", { url: `${webBase}/student` });
  let sawTaskA = false;
  for (let i = 0; i < 40; i++) {
    const check = await cdp.send("Runtime.evaluate", { expression: `document.body ? document.body.innerText : ""`, returnByValue: true });
    if (check.result?.value?.includes("TASK_ONLY_USER_A")) { sawTaskA = true; break; }
    await sleep(200);
  }
  const afterSignOut = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const btn = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Đăng xuất"));
      if (btn) btn.click();
      return {
        clickedSignOut: Boolean(btn),
        remainingLocalKeys: Object.keys(localStorage),
        remainingSessionKeys: Object.keys(sessionStorage),
      };
    })()`,
    returnByValue: true,
  });
  await sleep(300);
  await cdp.send("Runtime.evaluate", {
    expression: `localStorage.setItem("study_sync_user", ${JSON.stringify(JSON.stringify(s2Login.data.user))}); localStorage.setItem("study_sync_session_token", ${JSON.stringify(s2Token)});`,
  });
  await cdp.send("Page.navigate", { url: `${webBase}/student` });
  let sawTaskB = false;
  let leakedTaskA = false;
  for (let i = 0; i < 40; i++) {
    const check = await cdp.send("Runtime.evaluate", { expression: `document.body ? document.body.innerText : ""`, returnByValue: true });
    if (check.result?.value?.includes("TASK_ONLY_USER_B")) {
      sawTaskB = true;
      leakedTaskA = check.result.value.includes("TASK_ONLY_USER_A");
      break;
    }
    await sleep(200);
  }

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
    ownerInteractions: ownerInteractions.result.value,
    accountSwitchAB: {
      sawTaskA,
      ...afterSignOut.result.value,
      sawTaskB,
      leakedTaskA,
    },
  }, null, 2));
} finally {
  if (edge) edge.kill();
  staticServer.close();
  uvicorn.kill();
  await sleep(300);
  try { fs.rmSync(TMP_DATA, { recursive: true, force: true }); } catch {}
}
