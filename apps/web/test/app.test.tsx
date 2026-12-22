import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { App } from "../src/app.js";

describe("App", () => {
  it("renders the product name", () => {
    expect(renderToStaticMarkup(<App />)).toContain("<h1>present</h1>");
  });
});
