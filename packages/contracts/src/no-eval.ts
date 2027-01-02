import { config } from "zod";

// Zod builds faster parsers out of text where it may. The web app's Content-Security-Policy
// forbids that, and even asking counts as a violation. Imported before the first schema is made.
config({ jitless: true });
