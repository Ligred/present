import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import "../src/no-eval.js";

afterEach(() => void vi.unstubAllGlobals());

it("makes and uses a schema without building code from text", () => {
  const build = vi.fn();
  vi.stubGlobal("Function", build);

  expect(z.object({ name: z.string() }).parse({ name: "Family" })).toEqual({ name: "Family" });
  expect(build).not.toHaveBeenCalled();
});
