import { startPool } from "./server-pool.mjs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
process.env.RENTALOS_PG_INVITES_ENABLED = "true";
process.env.RENTALOS_PG_PROVIDER = "fake";
const port = 3980;
const pool = await startPool({ port, base: 3981 });
try {
  for (let i = 0; i < 30 && !pool.nodes.every((n) => n.healthy); i++) {
    await delay(450);
    await pool.probe();
  }
  assert.equal(pool.nodes.filter((n) => n.healthy).length, 3);
  for (let i = 0; i < 30; i++) {
    const page = await fetch("http://127.0.0.1:" + port + "/join/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Open Tenant app/);
  }
  const counts = pool.nodes.map((n) => n.served);
  assert.deepEqual(counts, [10, 10, 10]);
  console.log("30 successful requests across 3 RentalOS workers", counts);
} finally {
  pool.close();
}
