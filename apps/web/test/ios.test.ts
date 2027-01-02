import { describe, expect, it } from "vite-plus/test";
import { shareButtonAt } from "../src/features/profile/ios.js";

// The steps on an iPhone are those of Safari, which alone is told about them (#25).

const webKit = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
const iphone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${webKit}`;
const mac = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${webKit}`;
const safari = "Version/18.5 Mobile/15E148 Safari/604.1";
const at = (userAgent: string, maxTouchPoints = 5) => shareButtonAt({ userAgent, maxTouchPoints });

describe("the button that shares a page", () => {
  it("is at the bottom on an iPhone and at the top on an iPad", () => {
    expect(at(`${iphone} ${safari}`)).toBe("atBottom");
    expect(at(`Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) ${webKit} ${safari}`)).toBe("atTop");
    // which calls itself a Mac
    expect(at(`${mac} Version/18.5 Safari/605.1.15`)).toBe("atTop");
  });

  it.each([
    ["Safari on a Mac", `${mac} Version/18.5 Safari/605.1.15`, 0],
    ["Chrome", `${iphone} CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1`],
    ["Firefox", `${iphone} FxiOS/131.0 Mobile/15E148 Safari/605.1.15`],
    ["Edge", `${iphone} Version/18.0 EdgiOS/130.0.2849.80 Mobile/15E148 Safari/604.1`],
    ["a page inside another app", `${iphone} Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]`],
    [
      "Android",
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
    ],
  ])("is not looked for in %s", (_name, userAgent, touch = 5) => {
    expect(at(userAgent, touch)).toBeUndefined();
  });
});
