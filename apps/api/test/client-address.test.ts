import { describe, expect, it } from "vite-plus/test";
import { clientAddress } from "../src/modules/access/client-address.js";

const request = (headers: Record<string, string>) => ({
  headers,
  socket: { remoteAddress: "10.0.0.1" },
});
const forged = request({
  "x-forwarded-for": "1.1.1.1",
  "x-vercel-forwarded-for": "2.2.2.2, 3.3.3.3",
});

describe("the address a limit is counted against", () => {
  it("is the socket's outside Vercel, whatever the headers claim", () => {
    expect(clientAddress(forged, {})).toBe("10.0.0.1");
  });

  it("is what Vercel's own header says on Vercel", () => {
    expect(clientAddress(forged, { VERCEL: "1" })).toBe("2.2.2.2");
    expect(clientAddress(request({ "x-forwarded-for": "1.1.1.1" }), { VERCEL: "1" })).toBe(
      "10.0.0.1",
    );
  });
});
