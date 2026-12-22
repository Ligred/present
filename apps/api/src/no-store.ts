interface Response {
  setHeader(name: string, value: string): void;
}

/** No API response may be stored by a browser or a proxy (FR-042). */
export function noStore(_request: unknown, response: Response, next: () => void): void {
  response.setHeader("Cache-Control", "no-store");
  next();
}
