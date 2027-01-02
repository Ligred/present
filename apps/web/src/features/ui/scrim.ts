/** What lies over the page while a sheet or a question is open. */
export const scrim = "fixed inset-0 bg-scrim";
/** The same under a window; the one under a sheet follows the sheet itself. */
export const fadingScrim = `${scrim} transition-opacity duration-250 data-ending-style:opacity-0 data-starting-style:opacity-0`;
