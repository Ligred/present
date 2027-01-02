import type { z } from "zod";

/** Takes out of an answer the fields that its schema does not know. */
function withoutNew(answer: unknown, issues: z.core.$ZodIssue[]): unknown {
  for (const issue of issues) {
    if (issue.code !== "unrecognized_keys") continue;
    const owner = issue.path.reduce((value, key) => Reflect.get(value as object, key), answer);
    for (const key of issue.keys) Reflect.deleteProperty(owner as object, key);
  }
  return answer;
}

/**
 * Reads an answer of the API in the web app. An installed app can be older than the API, so it
 * goes on without the fields it does not know (FR-042); the schemas stay strict for everyone else.
 * The answer is its own copy, and it is changed.
 */
export function readAnswer<Answer>(schema: z.ZodType<Answer>, answer: unknown): Answer {
  const { success, data, error } = schema.safeParse(answer);
  return success ? data : schema.parse(withoutNew(answer, error.issues));
}
