import { z } from "zod";

// format characters other than the two joiners, and the characters that only look like nothing:
// Hangul fillers, Braille blank, combining grapheme joiner, tags, line and paragraph separators
const hidden =
  /(?!\u200c|\u200d)\p{Cf}|[\u034f\u115f\u1160\u2028\u2029\u2800\u3164\uffa0\u{e0000}-\u{e007f}]/u;
// a region's flag is written as a black flag, tags and a closing tag
const flagOrHidden = new RegExp(
  `(\\u{1f3f4}[\\u{e0020}-\\u{e007e}]+\\u{e007f})|${hidden.source}`,
  "gu",
);
// a joiner with nothing to join on one side
const loneJoiner = /(?<=^|\s)(?:\u200c|\u200d)+|(?:\u200c|\u200d)+(?=\s|$)/gu;
// something a reader can see: not only spaces, marks and ignorable characters
const visible = /[^\p{Default_Ignorable_Code_Point}\p{M}\s]/u;

/** Removes invisible format characters (bidi overrides, zero-width) from a name. */
export const stripFormat = (value: string): string =>
  value
    .replace(flagOrHidden, (_match, flag: string | undefined) => flag ?? "")
    .replace(loneJoiner, "");

export const isVisible = (value: string): boolean => visible.test(value);

/** A name shown to people: visible, no control characters, at most `max` characters. */
export const nameSchema = (max: number) =>
  z
    .string()
    .overwrite(stripFormat)
    .trim()
    .regex(visible)
    .regex(/^\P{Cc}*$/u)
    // characters, not UTF-16 units: an emoji counts once
    .refine((value) => [...value].length <= max);

/** Free text of several lines: no control characters but new lines; empty means none. */
export const noteSchema = (max: number) =>
  z
    .string()
    .overwrite((value) => stripFormat(value.replace(/\r\n?/g, "\n")))
    .trim()
    .regex(/^[\P{Cc}\n\t]*$/u)
    .refine((value) => [...value].length <= max)
    .nullable()
    .transform((value) => (value && isVisible(value) ? value : null));

/** An id in one spelling, because ids are also compared as text. */
export const idSchema = z.uuid().toLowerCase();

/** Several of them, each once. */
export const idsSchema = (min: number, max: number) =>
  z
    .array(idSchema)
    .min(min)
    .max(max)
    .transform((values) => [...new Set(values)]);

/** An address a browser may open: `http` or `https` only (FR-025). */
export const webUrlSchema = z
  .string()
  .trim()
  .refine((value) => URL.canParse(value) && /^https?:$/.test(new URL(value).protocol))
  // the encoded form holds no spaces or control characters
  .transform((value) => new URL(value).href)
  .pipe(z.string().max(2048));
