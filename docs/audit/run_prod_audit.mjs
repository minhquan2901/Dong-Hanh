import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const FRONTEND_BASE = "https://dong-hanh-two.vercel.app";
const SCREENS = ["/", "/demo", "/owner"];
const RUNS_PER_SCREEN = 5;
const PAUSE_MS = 1200;
const SETTLE_MS = 1200;
const OUT_JSON = process.argv[2] || path.join(os.tmpdir(), "donghanh_prod_audit.json");

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

function findEdge() {
  for (const p of EDGE_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Microsoft Edge not found in standard paths.");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round(((s[mid - 1] + s[mid]) / 2) * 10) / 10;
};
const round1 = (n) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 10) / 10 : null);

function classifyType(mime, url, resourceType) {
  const m = (mime || "").toLowerCase();
  const u = (url || "").toLowerCase();
  if (resourceType === "Document" || m.includes("text/html")) return "HTML";
  if (resourceType === "Script" || m.includes("javascript") || u.endsWith(".js") || u.endsWith(".mjs")) return "JS";
  if (resourceType === "Stylesheet" || m.includes("text/css") || u.endsWith(".css")) return "CSS";
  if (resourceType === "Font" || m.includes("font") || /\.(woff2?|ttf|otf)(\?|$)/.test(u)) return "Font";
  if (resourceType === "Image" || m.startsWith("image/") || /\.(png|jpe?g|webp|svg|ico|gif)(\?|$)/.test(u)) return "Image";
  if (resourceType === "Fetch" || resourceType === "XHR" || u.includes("onrender.com") || u.includes("/api/")) return "API";
  return "Other";
}

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  offAll(method) {
    this.listeners.delete(method);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

const OBSERVER_INIT_SCRIPT = `
(() => {
  window.__AUDIT__ = { fcp: null, lcp: null, cls: 0, longTasks: [] };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.name === 'first-contentful-paint' && window.__AUDIT__.fcp === null) {
          window.__AUDIT__.fcp = e.startTime;
        }
      }
    }).observe({ type: 'paint', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      if (entries.length) {
        window.__AUDIT__.lcp = entries[entries.length - 1].startTime;
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) window.__AUDIT__.cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__AUDIT__.longTasks.push({ start: e.startTime, duration: e.duration });
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
})();
`;

async function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) return await res.json();
    } catch {}
    await sleep(250);
  }
  throw new Error(`Edge DevTools port ${port} did not become ready.`);
}

async function applyProfile(cdp, profile) {
  if (profile === "mobile") {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: Math.floor((1.6 * 1024 * 1024) / 8),
      uploadThroughput: Math.floor((750 * 1024) / 8),
      connectionType: "cellular4g",
    });
  } else {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  }
}

async function measureLoad(cdp, url) {
  const reqs = new Map();
  let t0 = null;
  let loadFired = null;
  const loadPromise = new Promise((resolve) => {
    loadFired = resolve;
  });

  const onReq = (p) => {
    if (t0 === null) t0 = p.timestamp;
    reqs.set(p.requestId, {
      id: p.requestId,
      url: p.request.url,
      method: p.request.method,
      resourceType: p.type || "Other",
      startSec: p.timestamp,
      status: null,
      mime: null,
      headers: {},
      encodedBytes: 0,
      endSec: null,
      failed: false,
    });
  };
  const onRes = (p) => {
    const r = reqs.get(p.requestId);
    if (!r) return;
    r.status = p.response.status;
    r.mime = p.response.mimeType;
    r.resourceType = p.type || r.resourceType;
    const h = {};
    for (const [k, v] of Object.entries(p.response.headers || {})) {
      const lk = k.toLowerCase();
      if (["cache-control", "etag", "content-encoding", "vary", "server", "x-vercel-cache", "cf-cache-status", "server-timing", "content-length", "content-type"].includes(lk)) {
        h[lk] = v;
      }
    }
    r.headers = h;
  };
  const onFin = (p) => {
    const r = reqs.get(p.requestId);
    if (!r) return;
    r.encodedBytes = p.encodedDataLength || 0;
    r.endSec = p.timestamp;
  };
  const onFail = (p) => {
    const r = reqs.get(p.requestId);
    if (!r) return;
    r.failed = true;
    r.endSec = p.timestamp;
  };
  const onLoad = () => loadFired();

  cdp.on("Network.requestWillBeSent", onReq);
  cdp.on("Network.responseReceived", onRes);
  cdp.on("Network.loadingFinished", onFin);
  cdp.on("Network.loadingFailed", onFail);
  cdp.on("Page.loadEventFired", onLoad);

  try {
    await cdp.send("Network.clearBrowserCache");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Page.navigate", { url });
    await Promise.race([loadPromise, sleep(25000)]);
    await sleep(SETTLE_MS);

    const evalRes = await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const resources = performance.getEntriesByType('resource').map(r => ({
          name: r.name,
          initiatorType: r.initiatorType,
          renderBlockingStatus: r.renderBlockingStatus || null,
          transferSize: r.transferSize || 0,
          encodedBodySize: r.encodedBodySize || 0,
          decodedBodySize: r.decodedBodySize || 0,
          startTime: r.startTime,
          duration: r.duration,
        }));
        const a = window.__AUDIT__ || { fcp: null, lcp: null, cls: 0, longTasks: [] };
        const fcp = a.fcp ?? 0;
        const tbt = a.longTasks.reduce((sum, t) => sum + (t.start >= fcp && t.duration > 50 ? t.duration - 50 : 0), 0);
        const totalLongTaskMs = a.longTasks.reduce((sum, t) => sum + (t.duration > 50 ? t.duration - 50 : 0), 0);
        return {
          ttfb: nav ? nav.responseStart - nav.requestStart : null,
          dcl: nav ? nav.domContentLoadedEventEnd : null,
          load: nav ? nav.loadEventEnd : null,
          docTransfer: nav ? nav.transferSize : 0,
          docDecoded: nav ? nav.decodedBodySize : 0,
          fcp: a.fcp,
          lcp: a.lcp,
          cls: a.cls,
          tbt,
          totalLongTaskMs,
          longTaskCount: a.longTasks.length,
          resources,
          title: document.title,
        };
      })()`,
      returnByValue: true,
    });

    const perf = evalRes.result.value;
    const resMap = new Map(perf.resources.map((r) => [r.name, r]));
    const byType = { HTML: { count: 0, transfer: 0, decoded: 0 }, JS: { count: 0, transfer: 0, decoded: 0 }, CSS: { count: 0, transfer: 0, decoded: 0 }, Font: { count: 0, transfer: 0, decoded: 0 }, Image: { count: 0, transfer: 0, decoded: 0 }, API: { count: 0, transfer: 0, decoded: 0 }, Other: { count: 0, transfer: 0, decoded: 0 } };
    const urlCounts = new Map();
    const waterfall = [];
    let totalTransfer = 0;
    let totalDecoded = 0;

    for (const r of reqs.values()) {
      const key = `${r.method} ${r.url}`;
      urlCounts.set(key, (urlCounts.get(key) || 0) + 1);
      const t = classifyType(r.mime, r.url, r.resourceType);
      const pr = resMap.get(r.url);
      const decoded = t === "HTML" ? (perf.docDecoded || 0) : (pr?.decodedBodySize || 0);
      const transfer = r.encodedBytes || (t === "HTML" ? (perf.docTransfer || 0) : (pr?.transferSize || 0));
      byType[t].count += 1;
      byType[t].transfer += transfer;
      byType[t].decoded += decoded;
      totalTransfer += transfer;
      totalDecoded += decoded;
      waterfall.push({
        url: r.url,
        method: r.method,
        type: t,
        status: r.status,
        startMs: t0 !== null ? round1((r.startSec - t0) * 1000) : 0,
        durationMs: r.endSec !== null ? round1((r.endSec - r.startSec) * 1000) : null,
        transferBytes: transfer,
        decodedBytes: decoded,
        renderBlocking: pr?.renderBlockingStatus || null,
        headers: r.headers,
        failed: r.failed,
      });
    }
    waterfall.sort((a, b) => a.startMs - b.startMs);
    const duplicates = [...urlCounts.entries()].filter(([, c]) => c > 1).map(([url, count]) => ({ url, count }));

    return {
      url,
      title: perf.title,
      ttfbMs: round1(perf.ttfb),
      fcpMs: round1(perf.fcp),
      lcpMs: round1(perf.lcp),
      cls: perf.cls !== null ? Math.round(perf.cls * 10000) / 10000 : null,
      tbtMs: round1(perf.tbt),
      totalBlockingMs: round1(perf.totalLongTaskMs),
      longTaskCount: perf.longTaskCount,
      dclMs: round1(perf.dcl),
      loadMs: round1(perf.load),
      requestCount: reqs.size,
      duplicateCount: duplicates.reduce((s, d) => s + (d.count - 1), 0),
      duplicates,
      totalTransferBytes: totalTransfer,
      totalDecodedBytes: totalDecoded,
      byType,
      waterfall,
    };
  } finally {
    cdp.offAll("Network.requestWillBeSent");
    cdp.offAll("Network.responseReceived");
    cdp.offAll("Network.loadingFinished");
    cdp.offAll("Network.loadingFailed");
    cdp.offAll("Page.loadEventFired");
  }
}

async function measureDemoInteractions(cdp, profile) {
  await applyProfile(cdp, profile);
  await cdp.send("Page.navigate", { url: `${FRONTEND_BASE}/demo` });
  await sleep(2500);

  const labelsRes = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button, [role="tab"]')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          const txt = (el.innerText || '').trim();
          return r.width > 0 && r.height > 0 && txt.length > 0 && txt.length <= 40;
        })
        .map(el => (el.innerText || '').trim().replace(/\\s+/g, ' '));
      return [...new Set(btns)].slice(0, 15);
    })()`,
    returnByValue: true,
  });
  const available = labelsRes.result.value || [];
  const targets = available.filter((t) =>
    !/đăng nhập|đăng ký|gửi|xóa|lưu|tạo|upload|ảnh|ai|email|logout|đăng xuất/i.test(t)
  ).slice(0, 4);

  const results = [];
  for (const label of targets) {
    const samples = [];
    for (let i = 0; i < 3; i++) {
      const r = await cdp.send("Runtime.evaluate", {
        expression: `(async () => {
          const btn = [...document.querySelectorAll('button, [role="tab"]')].find(el => (el.innerText || '').trim().replace(/\\s+/g, ' ') === ${JSON.stringify(label)});
          if (!btn) return null;
          let longTasks = [];
          const obs = new PerformanceObserver((list) => {
            for (const e of list.getEntries()) longTasks.push(e.duration);
          });
          try { obs.observe({ type: 'longtask', buffered: false }); } catch {}
          const t0 = performance.now();
          btn.click();
          await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
          const paintMs = performance.now() - t0;
          await new Promise(res => setTimeout(res, 150));
          obs.disconnect();
          return { paintMs: Math.round(paintMs * 10) / 10, longTaskMaxMs: longTasks.length ? Math.round(Math.max(...longTasks) * 10) / 10 : 0, longTaskCount: longTasks.filter(d => d > 50).length };
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.result.value) samples.push(r.result.value);
      await sleep(400);
    }
    if (samples.length) {
      results.push({
        label,
        samples,
        medianPaintMs: median(samples.map((s) => s.paintMs)),
        maxLongTaskMs: Math.max(...samples.map((s) => s.longTaskMaxMs)),
        longTasksOver50: samples.reduce((s, x) => s + x.longTaskCount, 0),
      });
    }
  }
  return { available, interactions: results };
}

async function main() {
  const edgePath = findEdge();
  const port = 9222 + Math.floor(Math.random() * 1000);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edge-prod-audit-"));
  const edge = spawn(edgePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ], { stdio: "ignore" });

  let cdp;
  try {
    const targets = await waitForPort(port);
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) throw new Error("No CDP page target found.");
    cdp = new CDP(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Network.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVER_INIT_SCRIPT });

    const output = {
      timestampUtc: new Date().toISOString(),
      frontendBase: FRONTEND_BASE,
      runsPerScreen: RUNS_PER_SCREEN,
      screens: {},
      demoInteractions: {},
    };

    for (const screen of SCREENS) {
      output.screens[screen] = {};
      for (const profile of ["mobile", "desktop"]) {
        await applyProfile(cdp, profile);
        const runs = [];
        for (let i = 0; i < RUNS_PER_SCREEN; i++) {
          const m = await measureLoad(cdp, `${FRONTEND_BASE}${screen}`);
          runs.push(m);
          console.log(`[${profile}] ${screen} run ${i + 1}/${RUNS_PER_SCREEN}: TTFB=${m.ttfbMs} FCP=${m.fcpMs} LCP=${m.lcpMs} CLS=${m.cls} TBT=${m.tbtMs} req=${m.requestCount} transfer=${m.totalTransferBytes}B`);
          if (i < RUNS_PER_SCREEN - 1) await sleep(PAUSE_MS);
        }
        const summary = {
          ttfbMs: median(runs.map((r) => r.ttfbMs).filter((v) => v !== null)),
          fcpMs: median(runs.map((r) => r.fcpMs).filter((v) => v !== null)),
          lcpMs: median(runs.map((r) => r.lcpMs).filter((v) => v !== null)),
          cls: median(runs.map((r) => r.cls).filter((v) => v !== null)),
          tbtMs: median(runs.map((r) => r.tbtMs).filter((v) => v !== null)),
          requestCount: median(runs.map((r) => r.requestCount)),
          duplicateCount: median(runs.map((r) => r.duplicateCount)),
          totalTransferBytes: median(runs.map((r) => r.totalTransferBytes)),
          totalDecodedBytes: median(runs.map((r) => r.totalDecodedBytes)),
        };
        const sortedByLcp = [...runs].sort((a, b) => (a.lcpMs || 0) - (b.lcpMs || 0));
        const representative = sortedByLcp[Math.floor(sortedByLcp.length / 2)];
        output.screens[screen][profile] = {
          summary,
          runs: runs.map((r) => ({
            ttfbMs: r.ttfbMs,
            fcpMs: r.fcpMs,
            lcpMs: r.lcpMs,
            cls: r.cls,
            tbtMs: r.tbtMs,
            longTaskCount: r.longTaskCount,
            requestCount: r.requestCount,
            duplicateCount: r.duplicateCount,
            totalTransferBytes: r.totalTransferBytes,
            totalDecodedBytes: r.totalDecodedBytes,
            byType: r.byType,
          })),
          representativeWaterfall: representative.waterfall,
          duplicates: representative.duplicates,
        };
      }
    }

    for (const profile of ["mobile", "desktop"]) {
      console.log(`[interactions] /demo ${profile}`);
      output.demoInteractions[profile] = await measureDemoInteractions(cdp, profile);
    }

    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(OUT_JSON, JSON.stringify(output, null, 2), "utf8");
    console.log(`SAVED: ${OUT_JSON}`);
  } finally {
    try { cdp?.close(); } catch {}
    try { edge.kill(); } catch {}
    await sleep(300);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
