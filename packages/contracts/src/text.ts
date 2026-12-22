// joiners and emoji tags are format characters too, but words and emoji are written with them
const hidden = /(?![\u200c\u200d\u{e0020}-\u{e007f}])\p{Cf}/gu;
// a joiner with nothing to join on one side
const loneJoiner = /(?<=^|\s)[\u200c\u200d]+|[\u200c\u200d]+(?=\s|$)/gu;

/** Removes invisible format characters (bidi overrides, zero-width) from a name. */
export const stripFormat = (value: string): string =>
  value.replace(hidden, "").replace(loneJoiner, "");
