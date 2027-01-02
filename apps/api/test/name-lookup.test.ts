import { createSocket, type Socket } from "node:dgram";
import { lookup } from "node:dns/promises";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { internet, PageReader, type Network } from "../src/modules/link-preview/page-reader.js";

const open: Socket[] = [];
afterEach(() => {
  for (const socket of open.splice(0)) socket.close();
});

type Records = Partial<Record<"A" | "AAAA", string[]>>;
const kinds = { A: 1, AAAA: 28 };

/** An address as the bytes of a record; IPv6 is written out in full here. */
const bytesOf = (address: string) =>
  address.includes(":")
    ? Buffer.from(address.replaceAll(":", ""), "hex")
    : Buffer.from(address.split(".").map(Number));

/** The answer of a name server to one question: the question again, and the records. */
function answerTo(query: Buffer, records: Records): Buffer {
  const end = query.indexOf(0, 12) + 5;
  const kind = query.readUInt16BE(end - 4);
  const found = (kind === kinds.A ? records.A : records.AAAA) ?? [];
  const head = Buffer.alloc(12);
  query.copy(head, 0, 0, 2);
  head.writeUInt16BE(0x8180, 2);
  head.writeUInt16BE(1, 4);
  head.writeUInt16BE(found.length, 6);
  const answers = found.map(bytesOf).map((bytes) =>
    // the name of the question, kind, class, a life of nothing, length, address
    Buffer.concat([Buffer.from([0xc0, 12, 0, kind, 0, 1, 0, 0, 0, 0, 0, bytes.length]), bytes]),
  );
  return Buffer.concat([head, query.subarray(12, end), ...answers]);
}

const answers = (records?: Records) => (query: Buffer) => records && answerTo(query, records);

/** A name server on this machine; where there is no answer it hears the question and is silent. */
async function nameServer(
  records?: Records,
  answer: (query: Buffer, question: number) => Buffer | undefined = answers(records),
) {
  const socket = createSocket("udp4");
  open.push(socket);
  let questions = 0;
  socket.on("message", (query, { port, address }) => {
    questions += 1;
    const found = answer(query, questions);
    if (found) socket.send(found, port, address);
  });
  await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
  const network = internet([`127.0.0.1:${socket.address().port}`]);
  return { network, questions: () => questions };
}

describe("looking up the address of a shop (FR-030)", () => {
  const signal = () => AbortSignal.timeout(1000);

  it("finds the addresses of both kinds, so that each of them is judged", async () => {
    const inside = "fd00:0000:0000:0000:0000:0000:0000:0001";
    const { network } = await nameServer({ A: ["93.184.216.34", "10.0.0.1"], AAAA: [inside] });
    const found = await network.resolve("shop.test", signal());
    expect(found.map(({ address }) => address)).toEqual(["93.184.216.34", "10.0.0.1", "fd00::1"]);
  });

  it("is content with one kind, as most shops have", async () => {
    const { network } = await nameServer({ A: ["93.184.216.34"] });
    expect(await network.resolve("shop.test", signal())).toEqual([{ address: "93.184.216.34" }]);
  });

  /** Where a page would have been asked for; nothing goes out. */
  const readFrom = async ({ network }: { network: Network }) => {
    const request = vi.fn(() => {
      throw new Error("no way out");
    });
    await new PageReader({ ...network, request }).read("http://shop.test/");
    return request.mock.calls.map((call: unknown[]) => call[1]);
  };
  const shop = "93.184.216.34";
  const mapped = "0000:0000:0000:0000:0000:ffff:0a00:0001";

  it("goes nowhere when one address of either kind leads inside", async () => {
    for (const records of [{ A: [shop], AAAA: [mapped] }, { A: [shop, "127.0.0.1"] }]) {
      expect(await readFrom(await nameServer(records))).toEqual([]);
    }
  });

  it("goes nowhere on an answer without addresses, a broken one or one to another question", async () => {
    const strange = [
      (query: Buffer) => answerTo(query, {}),
      () => Buffer.from("not an answer"),
      (query: Buffer) => {
        const other = answerTo(query, { A: [shop] });
        other[0] = ~(other[0] ?? 0);
        return other;
      },
    ];
    const asked = strange.map(async (each) => readFrom(await nameServer(undefined, each)));
    expect(await Promise.all(asked)).toEqual([[], [], []]);
  }, 10_000);

  it("goes to the address that was judged when the next answer is another one", async () => {
    const server = await nameServer(undefined, (query, question) =>
      answerTo(query, question > 2 ? { A: ["127.0.0.1"] } : { A: [shop] }),
    );
    expect(await readFrom(server)).toEqual([expect.objectContaining({ host: shop })]);
    expect(server.questions()).toBe(2);
  });

  it("gives up after five seconds on a server that never answers, and holds up nobody", async () => {
    const { network, questions } = await nameServer();
    const start = performance.now();
    const passed = () => performance.now() - start;
    // more of them than Node has threads for lookups
    const lost = Array.from({ length: 8 }, (_each, index) =>
      new PageReader(network).read(`http://never-${index}.test/`),
    );
    await lookup("localhost");
    expect(passed()).toBeLessThan(1000);

    expect(await Promise.all(lost)).toEqual(lost.map(() => null));
    expect(passed()).toBeGreaterThan(4500);
    expect(passed()).toBeLessThan(6500);

    // nothing goes on asking behind everyone's back, once the last questions have arrived
    await new Promise((resolve) => setTimeout(resolve, 250));
    const asked = questions();
    expect(asked).toBeGreaterThanOrEqual(lost.length * 2);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(questions()).toBe(asked);
  }, 15_000);
});
