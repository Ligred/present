// The release check of SC-005 on the local stack: Lighthouse on Home, signed in, on a phone, and
// axe on every screen in both themes, there and in a window. The web app is served the way Vercel serves it: compressed, on
// one origin with the API, with the headers of vercel.json, whose policy may stop nothing. Needs
// `supabase start` and `vp run api#db:migrate`, best on an empty database: it fills it with the
// demo data.
import AxeBuilder from "@axe-core/playwright";
import { chromium, devices } from "@playwright/test";
import lighthouse from "lighthouse";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { gzipSync } from "node:zlib";

const least = { performance: 90, accessibility: 90 };
const runs = 3;
const [apiPort, webPort, debugPort] = [3299, 4273, 9333];
const site = `http://localhost:${webPort}`;
const api = `http://localhost:${apiPort}`;
const bin = "node_modules/.bin";
const out = "test-results/release-check";

const status = JSON.parse(
  execFileSync(`${bin}/supabase`, ["status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const env = {
  ...process.env,
  PORT: String(apiPort),
  DATABASE_URL: status.DB_URL,
  SUPABASE_URL: status.API_URL,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  VITE_SUPABASE_URL: status.API_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  // Cloudflare's published test key, which always passes
  VITE_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
};

const types = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};
const dist = "apps/web/dist";

/** The headers of every page on Vercel; only the address of Supabase is the local one. */
const [{ headers: onVercel }] = JSON.parse(readFileSync("vercel.json", "utf8")).headers;
const security = Object.fromEntries(
  onVercel.map(({ key, value }) => [
    key,
    value.replace("connect-src 'self'", `$& ${new URL(status.API_URL).origin}`),
  ]),
);

/** The files of the built app by their address, ready to send. */
const files = new Map();

function readFile(name, type) {
  const body = readFileSync(join(dist, name));
  if (!/text|json/.test(type)) return { body, headers: { "content-type": type } };
  return {
    body: gzipSync(body),
    headers: { "content-type": type, "content-encoding": "gzip" },
  };
}

function readFiles() {
  for (const name of readdirSync(dist, { recursive: true, encoding: "utf8" })) {
    const type = types[extname(name)];
    if (type) files.set(`/${name}`, readFile(name, type));
  }
}

function passToApi(incoming, response) {
  const { url, method, headers } = incoming;
  const onward = request(`${api}${url}`, { method, headers }, (answer) => {
    response.writeHead(answer.statusCode, answer.headers);
    answer.pipe(response);
  });
  onward.on("error", () => response.writeHead(502).end());
  incoming.pipe(onward);
}

const web = createServer((incoming, response) => {
  const path = new URL(incoming.url, site).pathname;
  if (path.startsWith("/api/")) return passToApi(incoming, response);
  // every address of the app itself is its one page
  const { headers, body } = files.get(path) ?? files.get("/index.html");
  response.writeHead(200, { ...security, ...headers }).end(body);
});

async function untilReady(url) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const answer = await fetch(url).catch(() => undefined);
    if (answer?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${url} does not answer`);
}

/** What the Content-Security-Policy stops on any page from now on, Lighthouse's visits included. */
async function watchPolicy(context) {
  const stopped = new Set();
  await context.exposeBinding("policyStopped", (_source, what) => {
    // at once, because a page that misses something may also stop the check
    if (!stopped.has(what)) say(what);
    stopped.add(what);
  });
  await context.addInitScript(() => {
    // Turnstile's frame has a policy of its own
    if (window !== window.top) return;
    document.addEventListener(
      "securitypolicyviolation",
      ({ effectiveDirective, blockedURI, sourceFile, lineNumber, columnNumber }) =>
        window.policyStopped(
          `Content-Security-Policy on ${location.pathname}: ${effectiveDirective} stopped ` +
            `${blockedURI} (${sourceFile}:${lineNumber}:${columnNumber})`,
        ),
    );
  });
  return stopped;
}

async function signIn(page) {
  await page.goto(`${site}/welcome`);
  await page.getByRole("button", { name: "Увійти з поштою" }).click();
  await page.getByLabel("Пошта").fill("bob@example.test");
  await page.getByLabel("Пароль").fill("local-test-password");
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
  await page.getByRole("navigation").waitFor();
}

/** Every screen of the app with something on it; the addresses are read off the screens. */
async function everyScreen(page) {
  const first = async (from, prefix) => {
    await page.goto(`${site}${from}`);
    const link = page.locator(`main a[href^="${prefix}"]:not([href$="/new"])`).first();
    return link.getAttribute("href");
  };
  return [
    "/",
    "/lists",
    await first("/lists", "/lists/"),
    "/new",
    "/gifting",
    "/gifting?tab=together",
    "/gifting?tab=past",
    await first("/gifting?tab=together", "/pools/"),
    "/events",
    "/events/new",
    await first("/events", "/events/"),
    "/people",
    await first("/people", "/people/"),
    await first("/people", "/groups/"),
    "/profile",
    "/nowhere",
  ];
}

/** A screen as it is meant to be: an error would have no faults either, and is quick to show. */
async function settled(page, path) {
  await page.locator("h1").first().waitFor();
  await page.waitForLoadState("networkidle");
  // a read that fails is asked again for some seconds before it says so
  await page.getByText("Завантажуємо").first().waitFor({ state: "hidden" });
  const wrong = page.getByRole("alert").or(page.getByRole("heading", { name: "Прокидаємось" }));
  const missing = page.getByRole("heading", { name: "Тут нічого немає" });
  const isWrong = (await wrong.count()) + (path === "/nowhere" ? 0 : await missing.count()) > 0;
  if (isWrong) throw new Error(`${path} did not show what it is for`);
  // what Home is measured with
  if (path === "/") await page.getByRole("region", { name: "Ти даруєш" }).waitFor();
}

const phone = { width: 390, height: 844 };
const sizes = [phone, { width: 1280, height: 800 }];

/** The faults axe finds on one screen, in words. */
async function faultsOf(page, path, theme, width) {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.goto(`${site}${path}`);
  await settled(page, path);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(
    ({ id, nodes }) => `${path} (${theme}, ${width} px): ${id} on ${String(nodes[0].target)}`,
  );
}

async function checkScreens(page) {
  const screens = await everyScreen(page);
  const faults = [];
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const theme of ["light", "dark"]) {
      for (const path of screens) faults.push(...(await faultsOf(page, path, theme, size.width)));
    }
  }
  await page.setViewportSize(phone);
  return { screens: screens.length, faults };
}

const middle = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * The middle one of several runs, because one run on a shared machine says little. Each is a first
 * visit: Lighthouse empties the caches, and only the session stays.
 */
async function measureHome() {
  const results = [];
  for (let run = 0; run < runs; run += 1) {
    const { lhr, report } = await lighthouse(`${site}/`, {
      port: debugPort,
      output: "html",
      onlyCategories: ["performance", "accessibility", "best-practices"],
    });
    if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
    if (new URL(lhr.finalDisplayedUrl).pathname !== "/") throw new Error("Home was not shown");
    writeFileSync(`${out}/home-${run + 1}.html`, report);
    results.push(lhr);
  }
  const score = (name) =>
    middle(results.map((lhr) => Math.round(lhr.categories[name].score * 100)));
  const seconds = (id) =>
    (middle(results.map((lhr) => lhr.audits[id].numericValue)) / 1000).toFixed(1);
  return {
    performance: score("performance"),
    accessibility: score("accessibility"),
    bestPractices: score("best-practices"),
    firstPaint: seconds("first-contentful-paint"),
    largestPaint: seconds("largest-contentful-paint"),
    blocked: Math.round(
      middle(results.map((lhr) => lhr.audits["total-blocking-time"].numericValue)),
    ),
    shift: middle(results.map((lhr) => lhr.audits["cumulative-layout-shift"].numericValue)).toFixed(
      3,
    ),
  };
}

const say = (line) => {
  console.log(line);
  if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Release check::${line}`);
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execFileSync(`${bin}/vp`, ["run", "api#build"], { env, stdio: "inherit" });
execFileSync(`${bin}/vp`, ["run", "web#build"], { env, stdio: "inherit" });
readFiles();

const profile = mkdtempSync(join(tmpdir(), "present-"));
const server = spawn("node", ["apps/api/dist/main.mjs"], { env, stdio: "inherit" });
let browser;
try {
  await untilReady(`${api}/api/health/db`);
  execFileSync("node", ["scripts/demo-data.mjs"], { env, stdio: "inherit" });
  await new Promise((resolve) => web.listen(webPort, resolve));
  browser = await chromium.launchPersistentContext(profile, {
    ...devices["Pixel 7"],
    viewport: phone,
    locale: "uk-UA",
    args: [`--remote-debugging-port=${debugPort}`],
  });
  // the photos of the demo data are on an outside site, which a check should not wait for
  const photo = { path: "apps/web/public/icons/icon-512.png" };
  await browser.route("https://picsum.photos/**", (route) => route.fulfill(photo));
  const stopped = await watchPolicy(browser);
  const [page] = browser.pages();
  await signIn(page);

  const { screens, faults } = await checkScreens(page);
  await page.goto("about:blank");
  const home = await measureHome();

  say(
    `Home on a phone (Lighthouse, middle of ${runs}): performance ${home.performance}, ` +
      `accessibility ${home.accessibility}, best practices ${home.bestPractices}; first paint ` +
      `${home.firstPaint} s, largest ${home.largestPaint} s, blocked ${home.blocked} ms, ` +
      `layout shift ${home.shift}`,
  );
  say(
    `axe: ${screens} screens at ${sizes.map(({ width }) => width).join(" and ")} px in the light ` +
      `and dark theme, ${faults.length} faults`,
  );
  for (const fault of faults) say(fault);
  const slow = Object.entries(least).filter(([name, value]) => home[name] < value);
  for (const [name, value] of slow) say(`${name} is under ${value}`);
  if (faults.length > 0 || stopped.size > 0 || slow.length > 0) process.exitCode = 1;
} finally {
  await browser?.close();
  web.close();
  server.kill();
  rmSync(profile, { recursive: true, force: true });
}
