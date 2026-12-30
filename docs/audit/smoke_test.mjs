import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "BAITHI", "web-client", "dist");
const SCREENSHOT_DIR = path.join(ROOT, "docs", "audit", "screenshots");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

if (!fs.existsSync(DIST_DIR)) {
  console.error(`Missing dist dir: ${DIST_DIR}. Run 'npm run build' in BAITHI/web-client first.`);
  process.exit(1);
}

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let filePath = path.join(DIST_DIR, urlPath === "/" ? "index.html" : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

const routes = [
  { name: "auth-login-mobile", path: "/" },
  { name: "student-demo-mobile", path: "/demo" },
  { name: "owner-login-mobile", path: "/owner" },
];

function runEdge(args, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const proc = spawn(EDGE_PATH, args, { stdio: "ignore" });
    const timer = setTimeout(() => {
      proc.kill();
      resolve({ status: null, elapsedMs: Date.now() - start });
    }, timeoutMs);
    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code, elapsedMs: Date.now() - start });
    });
  });
}

server.listen(0, "127.0.0.1", async () => {
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const results = [];

  for (const route of routes) {
    const outFile = path.join(SCREENSHOT_DIR, `${route.name}.png`);
    const args = [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      "--window-size=390,844",
      `--screenshot=${outFile}`,
      `${baseUrl}${route.path}`,
    ];
    const { status, elapsedMs } = await runEdge(args);
    const exists = fs.existsSync(outFile);
    const sizeBytes = exists ? fs.statSync(outFile).size : 0;
    results.push({
      route: route.path,
      status: status === 0 && exists && sizeBytes > 0 ? "PASS" : "FAIL",
      elapsedMs,
      screenshot: outFile,
      sizeBytes,
    });
  }

  server.close();
  console.log(JSON.stringify({ baseUrl, results }, null, 2));
  const failed = results.some((r) => r.status !== "PASS");
  process.exit(failed ? 1 : 0);
});
