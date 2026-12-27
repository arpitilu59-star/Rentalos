import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createPool } from "./server-pool.mjs";
const listen = (s) =>
  new Promise((resolve) => s.listen(0, "127.0.0.1", () => resolve(s.address().port)));
test("equal rotation, busy worker avoidance, failed worker and recovery", async (t) => {
  let unblock, started;
  const held = new Promise((r) => {
      unblock = r;
    }),
    busy = new Promise((r) => {
      started = r;
    });
  let failed = -1;
  const workers = [0, 1, 2].map((i) =>
    createServer(async (req, res) => {
      if (req.url === "/api/ready") {
        res.writeHead(failed === i ? 503 : 204);
        res.end();
        return;
      }
      if (req.url === "/slow") {
        started(i);
        await held;
      }
      res.end(String(i));
    }),
  );
  const ports = await Promise.all(workers.map(listen));
  const pool = createPool(ports);
  const port = await listen(pool.server);
  t.after(() => {
    unblock();
    for (const s of [...workers, pool.server]) {
      s.close();
      s.closeAllConnections();
    }
  });
  const read = async (path = "/") => (await fetch("http://127.0.0.1:" + port + path)).text();
  await pool.probe();
  for (let i = 0; i < 30; i++) await read();
  assert.deepEqual(
    pool.nodes.map((n) => n.served),
    [10, 10, 10],
  );
  const slow = read("/slow");
  const active = await busy;
  for (let i = 0; i < 10; i++) assert.notEqual(await read(), String(active));
  unblock();
  await slow;
  failed = 1;
  await pool.probe();
  for (let i = 0; i < 6; i++) assert.notEqual(await read(), "1");
  failed = -1;
  await pool.probe();
  assert.equal(new Set([await read(), await read(), await read()]).size, 3);
  for (const n of pool.nodes) n.healthy = false;
  assert.equal((await fetch("http://127.0.0.1:" + port)).status, 503);
});
