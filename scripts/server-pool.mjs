// Optional loopback-only Node deployment behind a trusted TLS ingress. Vercel
// owns its own worker scheduling and does not launch this script.
import { createServer } from "node:http";
import { fork } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createProxyServer } from "httpxy";

export function createPool(ports, { maxActive = 32, probeTimeout = 1500 } = {}) {
  const nodes = ports.map((port) => ({
    origin: "http://127.0.0.1:" + port,
    healthy: false,
    active: 0,
    served: 0,
  }));
  const proxy = createProxyServer({});
  let cursor = 0;
  const probe = () =>
    Promise.all(
      nodes.map(async (n) => {
        try {
          const r = await fetch(n.origin + "/api/ready", {
            signal: AbortSignal.timeout(probeTimeout),
            redirect: "error",
          });
          n.healthy = r.status === 204;
          await r.body?.cancel();
        } catch {
          n.healthy = false;
        }
      }),
    );
  function choose() {
    let winner;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[(cursor + i) % nodes.length];
      if (n.healthy && n.active < maxActive && (!winner || n.active < winner.active)) winner = n;
    }
    if (winner) cursor = (nodes.indexOf(winner) + 1) % nodes.length;
    return winner;
  }
  const server = createServer(async (req, res) => {
    if (!/^\/(?![\/\\])/.test(req.url || "") || req.headers.upgrade) {
      res.writeHead(400);
      res.end();
      return;
    }
    const node = choose();
    if (!node) {
      res.writeHead(503, { "retry-after": "2", "cache-control": "no-store" });
      res.end("Please retry shortly.");
      return;
    }
    node.active++;
    node.served++;
    let done = false;
    function release() {
      if (!done) {
        done = true;
        node.active--;
      }
    }
    res.once("finish", release);
    res.once("close", release);
    // Never re-submit a write on an uncertain network failure.
    try {
      await proxy.web(req, res, { target: node.origin, proxyTimeout: 300000 });
    } catch {
      node.healthy = false;
      release();
      if (!res.headersSent) {
        res.writeHead(502, { "cache-control": "no-store" });
        res.end("Check status before retrying.");
      } else res.destroy();
    }
  });
  return { server, nodes, probe };
}

export async function startPool({ port = 3900, count = 3, base = 3910 } = {}) {
  if (!existsSync(".output/server/index.mjs")) throw Error("Run npm run build first");
  if (
    !Number.isInteger(count) ||
    count < 2 ||
    count > 8 ||
    ![port, base].every((p) => Number.isSafeInteger(p) && p >= 1024 && p < 65525) ||
    (port >= base && port < base + count)
  )
    throw Error("Invalid pool address");
  const ports = Array.from({ length: count }, (_, i) => base + i);
  const pool = createPool(ports);
  const children = new Map();
  let closing = false;
  function boot(p) {
    if (closing) return;
    const child = fork(".output/server/index.mjs", [], {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(p),
        NITRO_HOST: "127.0.0.1",
        NITRO_PORT: String(p),
      },
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    children.set(p, child);
    child.once("exit", () => {
      children.delete(p);
      pool.nodes[p - base].healthy = false;
      if (!closing) setTimeout(() => boot(p), 3000).unref();
    });
  }
  await new Promise((resolve, reject) => {
    pool.server.once("error", reject);
    pool.server.listen(port, "127.0.0.1", resolve);
  });
  ports.forEach(boot);
  const monitor = setInterval(() => void pool.probe(), 2000);
  function close() {
    closing = true;
    clearInterval(monitor);
    pool.server.close(() => {
      for (const child of children.values()) child.kill();
    });
  }
  return { ...pool, close };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = await startPool();
  console.info("RentalOS · 3 workers on http://127.0.0.1:3900");
  process.once("SIGINT", pool.close);
  process.once("SIGTERM", pool.close);
}
