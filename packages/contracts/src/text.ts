import { z } from "zod";

// joiners and emoji tags are format characters too, but words and emoji are written with them
const hidden = /(?!\u200c|\u200d|[\u{e0020}-\u{e007f}])\p{Cf}/gu;
// a joiner with nothing to join on one side
const loneJoiner = /(?<=^|\s)(?:\u200c|\u200d)+|(?:\u200c|\u200d)+(?=\s|$)/gu;

/** Removes invisible format characters (bidi overrides, zero-width) from a name. */
export const stripFormat = (value: string): string =>
  value.replace(hidden, "").replace(loneJoiner, "");

/** A name shown to people: visible characters only, no control characters, within a limit. */
export const nameSchema = (max: number) =>
  z
    .string()
    .overwrite(stripFormat)
    .trim()
    .min(1)
    .max(max)
    .regex(/^\P{Cc}*$/u);
