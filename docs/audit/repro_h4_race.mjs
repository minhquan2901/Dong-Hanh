import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "BAITHI", "web-client", "dist");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const DEBUG_PORT = 9335;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

let scheduleGetCount = 0;
let releaseOldGet = null;
const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (urlPath === "/api/schedule/slots" && req.method === "GET") {
    scheduleGetCount += 1;
    const reqNum = scheduleGetCount;
    const isSlowOld = reqNum === 1;
    const delayMs = isSlowOld ? 2200 : 40;
    const payload = {
      schedule: [
        {
          id: isSlowOld ? "old-1" : "new-2",
          session: "morning",
          day: "2",
          period: 1,
          subject: isSlowOld ? "OLD_STALE_SUBJECT_V1" : "NEW_FRESH_SUBJECT_V2",
          lecturer: "",
        },
      ],
    };
    if (isSlowOld) {
      const sendOld = () => {
        console.error(`[mock] GET #${reqNum} respond (OLD) at ${Date.now()}`);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      releaseOldGet = sendOld;
      setTimeout(() => {
        if (releaseOldGet === sendOld) {
          releaseOldGet = null;
          sendOld();
        }
      }, 6000);
    } else {
      setTimeout(() => {
        console.error(`[mock] GET #${reqNum} respond (NEW) at ${Date.now()}`);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
        if (releaseOldGet) {
          const fn = releaseOldGet;
          releaseOldGet = null;
          setTimeout(fn, 250);
        }
      }, 40);
    }
    return;
  }

  if (urlPath === "/api/schedule/slots" && req.method === "POST") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ message: "Đã lưu tiết học." }));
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  return {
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

server.listen(18000, "127.0.0.1", async () => {
  const baseUrl = "http://127.0.0.1:18000";
  const profileDir = path.join(os.tmpdir(), `edge-h4-${Date.now()}`);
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
        if (location.origin === "${baseUrl}") {
          localStorage.setItem("study_sync_user", JSON.stringify({ username: "hs_race", full_name: "HS Race", role: "student", class_name: "8/1" }));
          localStorage.setItem("study_sync_session_token", "mock-token-h4");
        }
      `,
    });

    await cdp.send("Page.navigate", { url: `${baseUrl}/student/schedule` });
    await sleep(300);

    // Wait for edit button and click it while GET #1 (1500ms) is still in-flight
    await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const editBtn = document.querySelector(".schedule-edit-button");
        if (editBtn) editBtn.click();
        return Boolean(editBtn);
      })()`,
    });
    await sleep(150);

    // Fill subject input and click "Lưu tiết học ngay" (triggers POST + GET #2 fast 40ms)
    await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const input = document.querySelector('input[name="subject"]');
        if (input) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
          setter.call(input, "NEW_FRESH_SUBJECT_V2");
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const saveBtn = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Lưu tiết học ngay"));
        if (saveBtn) saveBtn.click();
        return Boolean(input && saveBtn);
      })()`,
    });
    // Wait for GET #2 (NEW) to be issued and respond, then verify NEW is shown before OLD overwrites it
    for (let i = 0; i < 40 && scheduleGetCount < 2; i++) await sleep(50);
    await sleep(120);
    const beforeOld = await cdp.send("Runtime.evaluate", {
      expression: `document.body.innerText`,
      returnByValue: true,
    });
    const sawNewFirst = beforeOld.result.value.includes("NEW_FRESH_SUBJECT_V2");
    await sleep(800);
    const afterSlow = await cdp.send("Runtime.evaluate", {
      expression: `document.body.innerText`,
      returnByValue: true,
    });
    const hasOldAfterSlow = afterSlow.result.value.includes("OLD_STALE_SUBJECT_V1");
    const hasNewAfterSlow = afterSlow.result.value.includes("NEW_FRESH_SUBJECT_V2");
    const overwrittenByOld = hasOldAfterSlow && !hasNewAfterSlow;

    cdp.close();
    console.log(JSON.stringify({
      scheduleGetCount,
      sawNewFirst,
      hasOldAfterSlow,
      hasNewAfterSlow,
      overwrittenByOld,
      reproduced: scheduleGetCount >= 2 && sawNewFirst && overwrittenByOld,
    }, null, 2));
    process.exitCode = (scheduleGetCount >= 2 && sawNewFirst && overwrittenByOld) ? 0 : 1;
  } finally {
    edge.kill();
    server.close();
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
});
