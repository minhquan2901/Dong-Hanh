import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "BAITHI", "web-client", "dist");
const SHOT_DIR = path.join(ROOT, "docs", "audit", "screenshots", "m1-states");
const OUT_JSON = path.join(ROOT, "docs", "audit", "m1_states_evidence.json");
const VENV_PY = path.join(process.env.TEMP, "donghanh-p0-venv", "Scripts", "python.exe");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const API_PORT = 18000;
const WEB_PORT = 18080;
const CDP_PORT = 9227;
const TMP_DATA = path.join(os.tmpdir(), `donghanh-m1-states-${Date.now()}`);

const labelArg = process.argv.find((a) => a.startsWith("--label="));
const LABEL = labelArg ? labelArg.split("=")[1] : "before";
const RUN_CLS = process.argv.includes("--cls");
const SAMPLES = 5;

fs.mkdirSync(TMP_DATA, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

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
const round4 = (n) => Number((n || 0).toFixed(4));
const round2 = (n) => Number((n || 0).toFixed(2));
const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Number(((s[m - 1] + s[m]) / 2).toFixed(4));
};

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
  STUDYSYNC_SESSION_SECRET: "local-audit-m1-polish-ephemeral-secret-12345",
  STUDYSYNC_CORS_ORIGINS: `http://127.0.0.1:${WEB_PORT}`,
  PUBLIC_APP_URL: `http://127.0.0.1:${WEB_PORT}`,
};

async function waitForHealth(url, tries = 50) {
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

const OBSERVER_INIT = `
(() => {
  window.__AUDIT_PERF__ = { fcp: null, lcp: null, cls: 0, shifts: [], longTasks: [] };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.name === "first-contentful-paint") window.__AUDIT_PERF__.fcp = e.startTime;
      }
    }).observe({ type: "paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__AUDIT_PERF__.lcp = e.startTime;
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) {
          window.__AUDIT_PERF__.cls += e.value;
          window.__AUDIT_PERF__.shifts.push({ startTime: Math.round(e.startTime), value: Number(e.value.toFixed(4)) });
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__AUDIT_PERF__.longTasks.push(e.duration);
    }).observe({ type: "longtask", buffered: true });
  } catch {}
})();
`;

async function setViewport(cdp, vp) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: vp.dpr,
    mobile: vp.mobile,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile });
  if (vp.throttle) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
  } else {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  }
}

async function resetAndAuth(cdp, webBase, authSetup) {
  await cdp.send("Network.clearBrowserCache");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Page.navigate", { url: `${webBase}/favicon.svg` });
  await sleep(120);
  await cdp.send("Runtime.evaluate", {
    expression: `localStorage.clear(); sessionStorage.clear(); ${authSetup || ""}`,
  });
}

async function captureCase(cdp, webBase, route, vpName, state, authSetup, options = {}) {
  const { pattern = null, mode = "normal" } = options;
  await resetAndAuth(cdp, webBase, authSetup);

  let fetchEnabled = false;
  if (pattern && (mode === "error" || mode === "hang")) {
    await cdp.send("Fetch.enable", {
      patterns: [{ urlPattern: pattern, requestStage: "Request" }],
    });
    fetchEnabled = true;
    cdp.clearListeners("Fetch.requestPaused");
    cdp.on("Fetch.requestPaused", async (params) => {
      if (mode === "error") {
        try {
          await cdp.send("Fetch.fulfillRequest", {
            requestId: params.requestId,
            responseCode: 500,
            responseHeaders: [
              { name: "Content-Type", value: "application/json" },
              { name: "Access-Control-Allow-Origin", value: webBase },
              { name: "Access-Control-Allow-Credentials", value: "true" },
            ],
            body: Buffer.from(JSON.stringify({ detail: "Simulated 500 error for visual audit" })).toString("base64"),
          });
        } catch {}
      }
      // For "hang", intentionally leave the request paused so skeleton stays visible
    });
  }

  await cdp.send("Page.navigate", { url: `${webBase}${route}` });
  await sleep(mode === "hang" ? 1000 : 1800);

  const metricsRes = await cdp.send("Runtime.evaluate", {
    returnByValue: true,
    expression: `(() => {
      const slot = document.querySelector(".dashboard-slot");
      const slotRect = slot ? slot.getBoundingClientRect() : null;
      const children = slot ? [...slot.children] : [];
      let innerContentHeight = 0;
      if (children.length > 0 && slotRect) {
        const minTop = Math.min(...children.map((c) => c.getBoundingClientRect().top));
        const maxBottom = Math.max(...children.map((c) => c.getBoundingClientRect().bottom));
        innerContentHeight = Math.max(0, Math.round(maxBottom - minTop));
      }
      const slotHeight = slotRect ? Math.round(slotRect.height) : 0;
      const bodyText = (document.body?.innerText || "").replace(/\\s+/g, " ").trim();
      const hasLoadingText = /đang tải|loading/i.test(bodyText);
      const hasSkeleton = !!document.querySelector(".dashboard-skeleton, [aria-busy='true']");
      return {
        slotHeight,
        innerContentHeight,
        extraWhitespacePx: Math.max(0, slotHeight - innerContentHeight),
        childCount: children.length,
        hasLoadingText,
        hasSkeleton,
        textSample: bodyText.slice(0, 140),
      };
    })()`,
  });

  const fileName = `${route.slice(1)}-${vpName}-${state}.png`;
  const shotPath = path.join(SHOT_DIR, fileName);
  const { data } = await cdp.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    fromSurface: true,
  });
  fs.writeFileSync(shotPath, Buffer.from(data, "base64"));

  if (fetchEnabled) {
    cdp.clearListeners("Fetch.requestPaused");
    await cdp.send("Fetch.disable");
  }

  return {
    route,
    viewport: vpName,
    state,
    file: `docs/audit/screenshots/m1-states/${fileName}`,
    ...metricsRes.result.value,
  };
}

async function measureCls(cdp, webBase, route, authSetup, options = {}) {
  const { waitMs = 3500, forceErrorPattern = null } = options;
  await resetAndAuth(cdp, webBase, authSetup);

  let fetchEnabled = false;
  if (forceErrorPattern) {
    await cdp.send("Fetch.enable", {
      patterns: [{ urlPattern: forceErrorPattern, requestStage: "Request" }],
    });
    fetchEnabled = true;
    cdp.clearListeners("Fetch.requestPaused");
    cdp.on("Fetch.requestPaused", async (params) => {
      try {
        await cdp.send("Fetch.fulfillRequest", {
          requestId: params.requestId,
          responseCode: 500,
          responseHeaders: [
            { name: "Content-Type", value: "application/json" },
            { name: "Access-Control-Allow-Origin", value: webBase },
            { name: "Access-Control-Allow-Credentials", value: "true" },
          ],
          body: Buffer.from(JSON.stringify({ detail: "Simulated 500 error for CLS check" })).toString("base64"),
        });
      } catch {}
    });
  }

  await cdp.send("Page.navigate", { url: `${webBase}${route}` });
  await sleep(waitMs);

  const evalRes = await cdp.send("Runtime.evaluate", {
    returnByValue: true,
    expression: `(() => {
      const p = window.__AUDIT_PERF__ || { fcp: null, lcp: null, cls: 0, shifts: [], longTasks: [] };
      const tbt = (p.longTasks || []).reduce((acc, d) => acc + Math.max(0, d - 50), 0);
      const bodyText = (document.body?.innerText || "").replace(/\\s+/g, " ").trim();
      return {
        fcp: p.fcp ? Number(p.fcp.toFixed(2)) : null,
        lcp: p.lcp ? Number(p.lcp.toFixed(2)) : null,
        cls: Number((p.cls || 0).toFixed(4)),
        tbt: Number(tbt.toFixed(2)),
        shiftCount: (p.shifts || []).length,
        hasLoadingText: /đang tải|loading/i.test(bodyText),
        hasSkeleton: !!document.querySelector(".dashboard-skeleton, [aria-busy='true']"),
      };
    })()`,
  });

  if (fetchEnabled) {
    cdp.clearListeners("Fetch.requestPaused");
    await cdp.send("Fetch.disable");
  }

  return evalRes.result.value;
}

function summarize(samples) {
  const fcpList = samples.map((s) => s.fcp).filter((x) => x !== null);
  const lcpList = samples.map((s) => s.lcp).filter((x) => x !== null);
  return {
    samples,
    median: {
      fcp: fcpList.length ? round2(median(fcpList)) : null,
      lcp: lcpList.length ? round2(median(lcpList)) : null,
      cls: round4(median(samples.map((s) => s.cls))),
      tbt: round2(median(samples.map((s) => s.tbt))),
    },
  };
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
let cdp;
try {
  await waitForHealth(`http://127.0.0.1:${API_PORT}/health`);
  await new Promise((r) => staticServer.listen(WEB_PORT, "127.0.0.1", r));
  const apiBase = `http://127.0.0.1:${API_PORT}`;
  const webBase = `http://127.0.0.1:${WEB_PORT}`;

  // Seed fake accounts
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit01", password: "AuditPass123!", role: "student", full_name: "Nguyen Audit A", class_name: "8/1" }),
  });
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "ph_audit01", password: "AuditPass123!", role: "parent", full_name: "Tran Phu Huynh", class_name: "" }),
  });
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_empty01", password: "AuditPass123!", role: "student", full_name: "Student Empty", class_name: "8/3" }),
  });
  await apiJson(`${apiBase}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ username: "ph_empty01", password: "AuditPass123!", role: "parent", full_name: "Parent Empty", class_name: "" }),
  });

  const sLogin = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_audit01", password: "AuditPass123!" }),
  });
  const pLogin = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "ph_audit01", password: "AuditPass123!" }),
  });
  const seLogin = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "hs_empty01", password: "AuditPass123!" }),
  });
  const peLogin = await apiJson(`${apiBase}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ username: "ph_empty01", password: "AuditPass123!" }),
  });
  const oLogin = await apiJson(`${apiBase}/api/owner/login`, {
    method: "POST",
    body: JSON.stringify({ username: "audit_owner", password: "AuditOwner123!" }),
  });

  const sToken = sLogin.data.token;
  const pToken = pLogin.data.token;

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
      title: "Bài tập Toán chương 3",
      subject: "Toán",
      due_date: "2026-12-31",
      due_time: "20:00",
      priority: "Cao",
    }),
  });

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

  edge = spawn(EDGE_PATH, [
    "--headless=new",
    `--remote-debugging-port=${CDP_PORT}`,
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    `--user-data-dir=${path.join(TMP_DATA, "edge-profile")}`,
    "about:blank",
  ], { stdio: "ignore" });

  const wsUrl = await getWsUrl();
  cdp = createCdp(wsUrl);
  await cdp.ready;
  await cdp.send("Page.enable");
  await cdp.send("Network.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVER_INIT });

  const makeAuthJs = (token, user) =>
    `localStorage.setItem("study_sync_user", JSON.stringify(${JSON.stringify(user)})); localStorage.setItem("study_sync_session_token", ${JSON.stringify(token)});`;
  const makeOwnerAuthJs = (token, username) =>
    `localStorage.setItem("study_sync_owner_token", ${JSON.stringify(token)}); localStorage.setItem("study_sync_owner_username", ${JSON.stringify(username)});`;

  const studentAuth = makeAuthJs(sToken, sLogin.data.user);
  const parentAuth = makeAuthJs(pToken, pLogin.data.user);
  const studentEmptyAuth = makeAuthJs(seLogin.data.token, seLogin.data.user);
  const parentEmptyAuth = makeAuthJs(peLogin.data.token, peLogin.data.user);
  const ownerAuth = makeOwnerAuthJs(oLogin.data.token, oLogin.data.user?.username || "audit_owner");

  const viewports = [
    { name: "mobile", width: 390, height: 844, dpr: 2, mobile: true, throttle: false },
    { name: "desktop", width: 1440, height: 900, dpr: 1, mobile: false, throttle: false },
  ];

  const whitespace = [];
  for (const vp of viewports) {
    await setViewport(cdp, vp);
    whitespace.push(await captureCase(cdp, webBase, "/student", vp.name, "loading", studentAuth, { pattern: "*api/dashboard/student*", mode: "hang" }));
    whitespace.push(await captureCase(cdp, webBase, "/student", vp.name, "loaded", studentAuth));
    whitespace.push(await captureCase(cdp, webBase, "/student", vp.name, "empty", studentEmptyAuth));
    whitespace.push(await captureCase(cdp, webBase, "/student", vp.name, "error", studentAuth, { pattern: "*api/dashboard/student*", mode: "error" }));

    whitespace.push(await captureCase(cdp, webBase, "/parent", vp.name, "loading", parentAuth, { pattern: "*api/dashboard/parent*", mode: "hang" }));
    whitespace.push(await captureCase(cdp, webBase, "/parent", vp.name, "loaded", parentAuth));
    whitespace.push(await captureCase(cdp, webBase, "/parent", vp.name, "empty", parentEmptyAuth));
    whitespace.push(await captureCase(cdp, webBase, "/parent", vp.name, "error", parentAuth, { pattern: "*api/dashboard/parent*", mode: "error" }));
  }

  let clsResults = null;
  if (RUN_CLS) {
    clsResults = {};
    const clsConfigs = [
      { key: "mobile", width: 390, height: 844, dpr: 2, mobile: true, throttle: true, waitMs: 3500 },
      { key: "desktop", width: 1440, height: 900, dpr: 1, mobile: false, throttle: false, waitMs: 2500 },
    ];
    for (const cfg of clsConfigs) {
      await setViewport(cdp, cfg);
      const sArr = [];
      const pArr = [];
      const oArr = [];
      for (let i = 0; i < SAMPLES; i++) sArr.push(await measureCls(cdp, webBase, "/student", studentAuth, { waitMs: cfg.waitMs }));
      for (let i = 0; i < SAMPLES; i++) pArr.push(await measureCls(cdp, webBase, "/parent", parentAuth, { waitMs: cfg.waitMs }));
      for (let i = 0; i < SAMPLES; i++) oArr.push(await measureCls(cdp, webBase, "/owner", ownerAuth, { waitMs: cfg.waitMs }));
      const sEmpty = await measureCls(cdp, webBase, "/student", studentEmptyAuth, { waitMs: cfg.waitMs });
      const pEmpty = await measureCls(cdp, webBase, "/parent", parentEmptyAuth, { waitMs: cfg.waitMs });
      const sErr = await measureCls(cdp, webBase, "/student", studentAuth, { waitMs: cfg.waitMs, forceErrorPattern: "*api/dashboard/student*" });
      const pErr = await measureCls(cdp, webBase, "/parent", parentAuth, { waitMs: cfg.waitMs, forceErrorPattern: "*api/dashboard/parent*" });
      clsResults[cfg.key] = {
        student: summarize(sArr),
        parent: summarize(pArr),
        owner: summarize(oArr),
        emptyStates: { student: sEmpty, parent: pEmpty },
        errorStates: { student: sErr, parent: pErr },
      };
    }
  }

  let existing = {};
  if (fs.existsSync(OUT_JSON)) {
    try { existing = JSON.parse(fs.readFileSync(OUT_JSON, "utf8")); } catch {}
  }
  existing[LABEL] = {
    measuredAt: new Date().toISOString(),
    whitespace,
    ...(clsResults ? { cls: clsResults } : {}),
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(existing, null, 2), "utf8");

  console.log(JSON.stringify({ label: LABEL, whitespace, clsSummary: clsResults ? {
    mobile: { student: clsResults.mobile.student.median, parent: clsResults.mobile.parent.median, owner: clsResults.mobile.owner.median, empty: clsResults.mobile.emptyStates, error: clsResults.mobile.errorStates },
    desktop: { student: clsResults.desktop.student.median, parent: clsResults.desktop.parent.median, owner: clsResults.desktop.owner.median, empty: clsResults.desktop.emptyStates, error: clsResults.desktop.errorStates },
  } : null }, null, 2));
} finally {
  try { cdp?.close(); } catch {}
  try { edge?.kill(); } catch {}
  try { uvicorn?.kill(); } catch {}
  try { staticServer.close(); } catch {}
  await sleep(400);
  try { fs.rmSync(TMP_DATA, { recursive: true, force: true }); } catch {}
}
