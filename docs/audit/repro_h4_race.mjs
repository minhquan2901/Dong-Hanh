import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "BAITHI", "web-client", "dist");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const DEBUG_PORT = 9333;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

let dashboardReqCount = 0;
const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (urlPath === "/api/dashboard/student") {
    dashboardReqCount += 1;
    const reqNum = dashboardReqCount;
    const isSlowOld = reqNum === 1;
    const delayMs = isSlowOld ? 1500 : 40;
    const payload = {
      stats: { completion_rate: isSlowOld ? 10 : 90, pending_tasks: 1, completed_tasks: isSlowOld ? 0 : 1 },
      schedule: [],
      assignments: [
        {
          id: isSlowOld ? "old-1" : "new-2",
          title: isSlowOld ? "OLD_STALE_TASK_V1" : "NEW_FRESH_TASK_V2",
          subject: "Toán",
          due_date: "2026-12-31",
          due_time: "20:00",
          priority: "Cao",
          completed: !isSlowOld,
        },
      ],
    };
    setTimeout(() => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    }, delayMs);
    return;
  }

  if (urlPath.startsWith("/api/")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ requests: [], schedule: [] }));
    return;
  }

  let filePath = path.join(DIST_DIR, urlPath === "/" ? "index.html" : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error("CDP endpoint not ready");
}

function createCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });
  const ready = new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  async function send(method, params = {}) {
    await ready;
    const msgId = ++id;
    return new Promise((resolve, reject) => {
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }
  return { send, close: () => ws.close() };
}

server.listen(18000, "127.0.0.1", async () => {
  const baseUrl = "http://127.0.0.1:18000";
  const profileDir = path.join(process.env.TEMP, `edge-h4-${Date.now()}`);
  const edge = spawn(EDGE_PATH, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${DEBUG_PORT}`,
    "about:blank",
  ], { stdio: "ignore" });

  try {
    const wsUrl = await getWsUrl();
    const cdp = createCdp(wsUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        localStorage.setItem("study_sync_user", JSON.stringify({ username: "hs_race", full_name: "HS Race", role: "student", class_name: "8/1" }));
        localStorage.setItem("study_sync_session_token", "mock-token-h4");
      `,
    });

    await cdp.send("Page.navigate", { url: `${baseUrl}/student` });
    await sleep(300);

    // Trigger 2nd request (fast, returns NEW_FRESH_TASK_V2 in 40ms) while 1st (slow, 1500ms) is still in-flight
    // (Simulates concurrent refresh triggered by onChanged() / tab focus / retry while req 1 is still pending)
    await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const btn = document.querySelector(".nav-refresh");
        if (!btn) return false;
        btn.disabled = false;
        btn.click();
        return true;
      })()`,
    });
    await sleep(400);

    const afterFast = await cdp.send("Runtime.evaluate", {
      expression: `document.body.innerText`,
      returnByValue: true,
    });
    const sawNewFirst = afterFast.result.value.includes("NEW_FRESH_TASK_V2");

    // Wait for slow 1st request to arrive and overwrite state
    await sleep(1600);
    const afterSlow = await cdp.send("Runtime.evaluate", {
      expression: `document.body.innerText`,
      returnByValue: true,
    });
    const overwrittenByOld = afterSlow.result.value.includes("OLD_STALE_TASK_V1")
      && !afterSlow.result.value.includes("NEW_FRESH_TASK_V2");

    cdp.close();
    console.log(JSON.stringify({
      dashboardReqCount,
      sawNewFirst,
      overwrittenByOld,
      reproduced: sawNewFirst && overwrittenByOld,
    }, null, 2));
    process.exitCode = sawNewFirst && overwrittenByOld ? 0 : 1;
  } finally {
    edge.kill();
    server.close();
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
});
