const URL = "https://dong-hanh.onrender.com/health";
const LAST_CALL_ISO = "2026-12-30T04:22:16Z";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function toPlus7(date) {
  const vn = new Date(date.getTime() + 7 * 3600 * 1000);
  return vn.toISOString().replace("Z", "+07:00");
}

async function probe(label) {
  const startWall = new Date();
  const startMs = performance.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 90000);
  try {
    const res = await fetch(URL, { signal: ac.signal, headers: { "Cache-Control": "no-cache" } });
    const ttfbMs = Math.round(performance.now() - startMs);
    const body = await res.text();
    const totalMs = Math.round(performance.now() - startMs);
    const headers = {};
    for (const [k, v] of res.headers.entries()) {
      if (k === "server-timing" || k.startsWith("x-render") || k === "cf-cache-status") {
        headers[k] = v;
      }
    }
    return {
      label,
      utc: startWall.toISOString(),
      localPlus7: toPlus7(startWall),
      status: res.status,
      ttfbMs,
      totalMs,
      headers,
      bodyLen: body.length,
    };
  } catch (e) {
    return {
      label,
      utc: startWall.toISOString(),
      localPlus7: toPlus7(startWall),
      error: String(e),
      elapsedMs: Math.round(performance.now() - startMs),
    };
  } finally {
    clearTimeout(timer);
  }
}

const cold = await probe("cold");
const gapMin = Number(((Date.parse(cold.utc) - Date.parse(LAST_CALL_ISO)) / 60000).toFixed(2));
const warms = [];
for (let i = 1; i <= 3; i++) {
  await sleep(1000);
  warms.push(await probe(`warm-${i}`));
}
console.log(JSON.stringify({ lastCall: "2026-12-30T11:22:16+07:00", elapsedSinceLastCallMin: gapMin, cold, warms }, null, 2));
