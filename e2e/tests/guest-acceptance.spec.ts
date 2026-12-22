import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { emailCode, newEmail } from "./account.js";
import { localSupabase } from "./local-supabase.js";

// T014 acceptance against the real auth server: a guest's own token is refused group creation,
// invites and administration (US8.4); an upgraded guest keeps the membership and may invite
// (US8.5); merging needs no live invite (US8.6); DELETE /me deletes the auth user (FR-012).
// US8.2 on screen: a guest sees the group and its people and no administration.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const password = "a-password-123";
// the token Cloudflare's always-pass test keys produce and accept
const captchaToken = `${"X".repeat(4)}.DUMMY.TOKEN.${"X".repeat(4)}`;

interface Person {
  id: string;
  token: string;
}

interface Session {
  access_token: string;
  refresh_token: string;
  user: { id: string };
}

interface Member {
  displayName: string;
  role: string;
  isGuest: boolean;
}

/** A call to the local auth server, made the way the browser's client makes it. */
function authServer(method: string, path: string, body: object, token?: string) {
  const { url, publishableKey } = localSupabase();
  return fetch(`${url}/auth/v1/${path}`, {
    method,
    headers: {
      apikey: publishableKey,
      "content-type": "application/json",
      ...(token && { authorization: `Bearer ${token}` }),
    },
    // the client sends the CAPTCHA token with every POST; the server checks it where it applies
    body: JSON.stringify(
      method === "POST" ? { ...body, gotrue_meta_security: { captcha_token: captchaToken } } : body,
    ),
  });
}

async function session(response: Response): Promise<Session> {
  expect(response.status).toBe(200);
  return (await response.json()) as Session;
}

/** Whether the auth server still has the user, asked with the server-only key. */
async function authUserStatus(id: string) {
  const { url, secretKey } = localSupabase();
  const response = await fetch(`${url}/auth/v1/admin/users/${id}`, {
    headers: { apikey: secretKey, authorization: `Bearer ${secretKey}` },
  });
  return response.status;
}

/** A confirmed email account, signed in. */
async function register(name: string) {
  const email = newEmail();
  const signedUp = await authServer("POST", "signup", { email, password, data: { name } });
  expect(signedUp.status).toBe(200);
  const code = await emailCode(email);
  const signedIn = await session(
    await authServer("POST", "verify", { type: "email", email, token: code }),
  );
  return { id: signedIn.user.id, token: signedIn.access_token, email };
}

/** An anonymous session, as "Continue as guest" creates it. */
async function anonymous() {
  const created = await session(await authServer("POST", "signup", { data: {} }));
  return { id: created.user.id, token: created.access_token };
}

const call = (
  request: APIRequestContext,
  method: string,
  path: string,
  who: Person,
  data?: object,
) =>
  request.fetch(`/api/${path}`, {
    method,
    headers: { authorization: `Bearer ${who.token}` },
    data,
  });

async function newGroup(request: APIRequestContext, owner: Person) {
  const response = await call(request, "POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function newInvite(
  request: APIRequestContext,
  owner: Person,
  id: string,
  options: object = {},
) {
  const response = await call(request, "POST", `groups/${id}/invites`, owner, options);
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; token: string };
}

async function accept(request: APIRequestContext, guest: Person, token: string) {
  const response = await call(request, "POST", "invites/accept", guest, { token, name: "Гість" });
  expect(response.status()).toBe(200);
}

async function members(request: APIRequestContext, id: string, viewer: Person) {
  const response = await call(request, "GET", `groups/${id}`, viewer);
  const { members: list } = (await response.json()) as { members: Member[] };
  return list.map(({ displayName, role, isGuest }) => ({ displayName, role, isGuest }));
}

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("a guest's own token is refused what a guest may not do, then deletes itself", async ({
  request,
}) => {
  const owner = await register("Оля");
  const id = await newGroup(request, owner);
  const invite = await newInvite(request, owner, id);
  const guest = await anonymous();
  // outside every group a guest may only join or delete itself (FR-013)
  expect((await call(request, "GET", "groups", guest)).status()).toBe(403);
  await accept(request, guest, invite.token);

  const statuses = [
    await call(request, "POST", "groups", guest, { name: "Моя", emoji: "🎁" }),
    await call(request, "POST", `groups/${id}/invites`, guest, {}),
    await call(request, "GET", `groups/${id}/invites`, guest),
    await call(request, "PATCH", `groups/${id}`, guest, { name: "Інша" }),
    await call(request, "DELETE", `invites/${invite.id}`, guest),
    await call(request, "PATCH", `groups/${id}/members/${guest.id}`, owner, { role: "admin" }),
    await call(request, "POST", `groups/${id}/transfer`, owner, { userId: guest.id }),
  ].map((response) => response.status());

  expect(statuses).toEqual([403, 403, 403, 403, 403, 403, 403]);
  expect(await members(request, id, owner)).toEqual([
    { displayName: "Оля", role: "owner", isGuest: false },
    { displayName: "Гість", role: "member", isGuest: true },
  ]);

  expect((await call(request, "DELETE", "me", guest)).status()).toBe(204);
  expect((await call(request, "GET", "me", guest)).status()).toBe(401);
  expect(await authUserStatus(guest.id)).toBe(404);
  expect(await members(request, id, owner)).toEqual([
    { displayName: "Оля", role: "owner", isGuest: false },
  ]);
});

test("a guest who adds an email is the same person, keeps the group and may invite", async ({
  request,
}) => {
  const owner = await register("Оля");
  const id = await newGroup(request, owner);
  const guest = await anonymous();
  await accept(request, guest, (await newInvite(request, owner, id)).token);
  const email = newEmail();

  expect((await authServer("PUT", "user", { email }, guest.token)).status).toBe(200);
  const code = await emailCode(email);
  const verified = await session(
    await authServer("POST", "verify", { type: "email_change", email, token: code }),
  );
  const refreshed = await session(
    await authServer("POST", "token?grant_type=refresh_token", {
      refresh_token: verified.refresh_token,
    }),
  );
  const upgraded = { id: refreshed.user.id, token: refreshed.access_token };

  expect(upgraded.id).toBe(guest.id);
  expect(await (await call(request, "GET", "me", upgraded)).json()).toMatchObject({
    displayName: "Гість",
    isGuest: false,
  });
  expect(await (await call(request, "GET", "groups", upgraded)).json()).toEqual([
    expect.objectContaining({ id, role: "member" }),
  ]);
  expect((await call(request, "POST", `groups/${id}/invites`, upgraded, {})).status()).toBe(201);
  expect(await members(request, id, owner)).toEqual([
    { displayName: "Оля", role: "owner", isGuest: false },
    { displayName: "Гість", role: "member", isGuest: false },
  ]);
});

test("a guest merges into an account although its invite is used up and revoked", async ({
  request,
}) => {
  const owner = await register("Оля");
  const id = await newGroup(request, owner);
  const invite = await newInvite(request, owner, id, { maxUses: 1 });
  const guest = await anonymous();
  await accept(request, guest, invite.token);
  expect((await call(request, "DELETE", `invites/${invite.id}`, owner)).status()).toBe(204);
  const preview = await request.post("/api/invites/preview", { data: { token: invite.token } });
  expect(preview.status()).toBe(404);
  const account = await register("Андрій");

  const merged = await call(request, "POST", "me/merge-guest", account, {
    guestToken: guest.token,
  });

  expect(merged.status()).toBe(204);
  expect(await (await call(request, "GET", "groups", account)).json()).toEqual([
    expect.objectContaining({ id, role: "member" }),
  ]);
  expect(await members(request, id, owner)).toEqual([
    { displayName: "Оля", role: "owner", isGuest: false },
    { displayName: "Андрій", role: "member", isGuest: false },
  ]);
  expect((await call(request, "GET", "me", guest)).status()).toBe(401);
  expect(await authUserStatus(guest.id)).toBe(404);
});

test("deleting an account removes its sign-in and refuses its old token", async ({ request }) => {
  const person = await register("Оля");
  expect(await authUserStatus(person.id)).toBe(200);

  expect((await call(request, "DELETE", "me", person)).status()).toBe(204);

  expect((await call(request, "GET", "me", person)).status()).toBe(401);
  expect(await authUserStatus(person.id)).toBe(404);
  const signIn = await authServer("POST", "token?grant_type=password", {
    email: person.email,
    password,
  });
  expect(signIn.status).toBe(400);
});

test("a guest sees the group and its people, and no administration", async ({ page, request }) => {
  const owner = await register("Оля");
  const id = await newGroup(request, owner);
  const invite = await newInvite(request, owner, id);

  await page.goto(`/invite#${invite.token}`);
  await button(page, "Продовжити як гість").click();
  await page.getByLabel("Ім’я").fill("Гість Петро");
  await button(page, "Приєднатися").click();

  await expect(heading(page, "🏠 Сім’я")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Оля" })).toContainText("Власник");
  await expect(page.getByRole("listitem").filter({ hasText: "Петро" })).toContainText("гість");
  await expect(button(page, "Налаштування групи")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Дії:/ })).toHaveCount(0);
  await page.goto("/people");
  await expect(heading(page, "Люди")).toBeVisible();
  await expect(button(page, "Нова група")).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Оля" })).toContainText("Сім’я");
});
