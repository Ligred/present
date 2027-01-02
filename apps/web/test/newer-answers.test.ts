import * as contracts from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";

// An installed app is older than the API for a while after each deploy (#28). Every schema that
// the client reads an answer with is taken from its sources, and gets answers made from itself.

const sources = Object.values(
  import.meta.glob<string>("../src/api/*.ts", { query: "?raw", import: "default", eager: true }),
).join("\n");
const found = (pattern: RegExp) => [
  ...new Set([...sources.matchAll(pattern)].map((match) => match[1] ?? "")),
];
const read = found(/readAnswer\(\s*(\w+Schema)/g);

interface Def {
  type: string;
  format?: string;
  shape: Record<string, Schema>;
  element: Schema;
  innerType: Schema;
  options: Schema[];
  values: unknown[];
  entries: Record<string, string>;
}
interface Schema {
  _zod: { def: Def };
}

const texts = new Map([
  ["uuid", "00000000-0000-4000-8000-000000000001"],
  ["url", "https://shop.example.test/a"],
  ["date", "2027-01-02"],
  ["datetime", "2027-01-02T10:00:00Z"],
]);

/** Every kind of value that each type can have. */
const kinds: Record<string, (def: Def) => unknown[]> = {
  object: ({ shape }) => {
    const fields = Object.entries(shape).map(([name, field]) => [name, answers(field)] as const);
    const most = Math.max(...fields.map(([, values]) => values.length));
    return Array.from({ length: most }, (_, index) =>
      Object.fromEntries(fields.map(([name, values]) => [name, values[index % values.length]])),
    );
  },
  array: ({ element }) => [answers(element)],
  union: ({ options }) => options.flatMap(answers),
  nullable: ({ innerType }) => [...answers(innerType), null],
  optional: ({ innerType }) => [...answers(innerType), undefined],
  enum: ({ entries }) => Object.values(entries),
  literal: ({ values }) => values,
  boolean: () => [true],
  number: () => [1],
  // a currency too, where the text has to be one
  string: ({ format = "" }) => [texts.get(format) ?? "UAH"],
};

/** Answers that together go through every kind of everything in a schema. */
function answers({ _zod: { def } }: Schema): unknown[] {
  const make = kinds[def.type];
  if (!make) throw new Error(`no answer for ${def.type}`);
  return make(def);
}

/** The same answer from an API that says more, everywhere. */
function newer(answer: unknown): unknown {
  if (Array.isArray(answer)) return answer.map(newer);
  if (typeof answer !== "object" || answer === null) return answer;
  const fields = Object.entries(answer).map(([name, value]) => [name, newer(value)]);
  return { ...Object.fromEntries(fields), addedLater: { as: ["anything"] } };
}

describe("an answer with fields that came later", () => {
  it("is read by everything in the client that reads one", () => {
    expect(read.length).toBeGreaterThan(15);
    expect(read.toSorted()).toEqual(found(/\b(\w+Schema)\b/g).toSorted());
    expect(sources).not.toMatch(/\.(?:safeP|p)arse\(/);
  });

  it.each(read)("%s: the new fields are dropped, and the rest is as it was", (name) => {
    const schema = contracts[name as "meSchema"];
    const all = answers(schema as unknown as Schema);
    expect(all.length).toBeGreaterThan(0);
    for (const answer of all) {
      expect(schema.parse(answer)).toEqual(answer);
      expect(schema.safeParse(newer(answer)).success).toBe(false);
      expect(contracts.readAnswer(schema, newer(answer))).toEqual(answer);
    }
  });

  it("is still refused when something it needs is missing or wrong", () => {
    const answer = { code: 1, addedLater: true };
    expect(() => contracts.readAnswer(contracts.meSchema, answer)).toThrow();
    expect(() => contracts.readAnswer(contracts.meSchema, null)).toThrow();
  });
});
