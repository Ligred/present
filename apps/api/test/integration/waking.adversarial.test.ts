import net, { type AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi } from "./api-app.js";

// T062 with the real Postgres behind a door that this test opens and shuts.

let api: Awaited<ReturnType<typeof startApi>>;
let awake: Awaited<ReturnType<typeof api.instances>>[number];
let door: net.Server;
let isOpen = true;
const pairs = new Set<net.Socket>();

beforeAll(async () => {
  api = await startApi();
  const real = new URL(process.env.DATABASE_URL ?? "");
  door = net.createServer((socket) => {
    socket.on("error", () => undefined);
    if (!isOpen) return void socket.resetAndDestroy();
    const inside = net.connect(Number(real.port), real.hostname);
    inside.on("error", () => socket.destroy());
    socket.on("close", () => inside.destroy());
    pairs.add(socket);
    socket.pipe(inside).pipe(socket);
  });
  await new Promise<void>((resolve) => door.listen(0, "127.0.0.1", resolve));
  const through = new URL(real);
  through.host = `127.0.0.1:${(door.address() as AddressInfo).port}`;
  process.env.DATABASE_URL = through.href;
  const [, second] = await api.instances(2);
  if (!second) throw new Error("no second server");
  awake = second;
  process.env.DATABASE_URL = real.href;
}, 60_000);
afterAll(async () => {
  await api?.stop();
  door?.close();
});

function shut() {
  isOpen = false;
  for (const socket of pairs) socket.resetAndDestroy();
  pairs.clear();
}

describe("a database that falls asleep and wakes up", () => {
  it("is a 503 only while it sleeps, and the same server goes on afterwards", async () => {
    const who = await api.person("Оля");
    const values = { title: "Свята", audience: { visibility: "private" } };
    expect((await awake("POST", "wishlists", who, values)).status).toBe(201);

    shut();
    for (const [method, path, body] of [
      ["GET", "me"],
      ["GET", "wishlists"],
      ["POST", "wishlists", values],
      ["POST", "link-preview", { url: "http://127.0.0.1/" }],
      ["GET", "health/db"],
    ] as const) {
      const answer = await awake(method, path, who, body);
      expect([path, answer.status, answer.body.code]).toEqual([path, 503, "DATABASE_UNAVAILABLE"]);
      expect(answer.headers["cache-control"]).toBe("no-store");
    }
    // what never needs it still answers
    expect((await awake("GET", "health")).status).toBe(200);

    isOpen = true;
    // the driver waits a little longer after each failure, so it is asked as the app asks
    const start = Date.now();
    let status = 0;
    while (status !== 200 && Date.now() - start < 10_000) {
      ({ status } = await awake("GET", "me", who));
      if (status !== 200) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(status).toBe(200);
    const lists = await awake("GET", "wishlists", who);
    // what was refused was not done half
    expect(lists.body).toHaveLength(1);
  }, 20_000);
});
