import { describe, expect, it } from "vite-plus/test";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

/** The title of every confirm dialog: what is asked, without what follows from a yes. */
function titles(texts: object): string[] {
  return Object.entries(texts).flatMap(([key, value]: [string, unknown]) => {
    if (typeof value === "string") return key.endsWith("Question") ? [value] : [];
    const { title } = value as { title?: string };
    return key.endsWith("Question") && title ? [title] : titles(value as object);
  });
}

describe.each([
  ["Ukrainian", uk],
  ["English", en],
])("questions in %s", (_language, texts) => {
  it("ask one thing in one sentence", () => {
    const asked = titles(texts);

    expect(asked.length).toBeGreaterThan(15);
    for (const title of asked) expect(title).toMatch(/^[^.?!]+\?$/);
  });
});
