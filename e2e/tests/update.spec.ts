import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";

// An installed app over a deploy (#28): the built app from a server of its own, which then serves
// a second build of it.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const dist = "apps/web/dist";
const types: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

let server: Server;
let site: string;
let build: number;

/** A file of the current build; the second one differs from the first in its page. */
function file(name: string): string | Buffer {
  const body = readFileSync(join(dist, name));
  if (name === "index.html") {
    return body.toString().replace("<head>", `<head><meta name="build" content="${build}">`);
  }
  // the worker tells by the revision that the page is another one
  if (name === "sw.js") {
    return body.toString().replace(/(?<=url:"index\.html",revision:")/, String(build));
  }
  return body;
}

test.beforeEach(async () => {
  build = 1;
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const name = types[extname(pathname)] ? pathname.slice(1) : "index.html";
    response
      .writeHead(200, { "content-type": types[extname(name)], "cache-control": "no-cache" })
      .end(file(name));
  });
  await new Promise<void>((ready) => server.listen(0, "localhost", ready));
  site = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterEach(() => void server.close());

const running = (page: Page) => page.locator('meta[name="build"]').getAttribute("content");
const comeBack = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
const isWaiting = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration?.waiting);
  });

test("the app goes over to a new version by itself, but not while a form is open", async ({
  page,
}) => {
  await page.goto(`${site}/welcome`);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  expect(await running(page)).toBe("1");

  await page.getByRole("button", { name: "Увійти з поштою" }).click();
  await page.getByLabel("Пошта").fill("olya@example.test");
  build = 2;
  await comeBack(page);
  await expect.poll(() => isWaiting(page)).toBe(true);
  await comeBack(page);
  await expect(page.getByLabel("Пошта")).toHaveValue("olya@example.test");
  expect(await running(page)).toBe("1");

  await page.getByRole("button", { name: "Назад" }).click();
  await comeBack(page);
  await expect.poll(() => running(page)).toBe("2");
  await expect(page.getByRole("button", { name: "Увійти з поштою" })).toBeVisible();
});
