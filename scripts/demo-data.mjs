// Fills the local app with something to look at: the three seeded people, their lists, gifts, a
// pool and events. Everything goes through the running API, so it can only make what a person can.
const api = `http://localhost:${process.env.PORT ?? 3000}/api`;
const { SUPABASE_URL: authUrl, SUPABASE_SECRET_KEY: key, DATABASE_URL: database } = process.env;
if (!authUrl || !key || !database) throw new Error("no .env: run `pnpm local-env` first");
// the API writes to the one while people sign in at the other, so neither may be hosted
const isLocal = (url) => ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
if (![authUrl, database].every(isLocal)) {
  throw new Error("demo data is only for the local stack");
}

async function send(url, method, headers, body) {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

/** One of the people of supabase/seed.sql, with a Ukrainian name and a birthday. */
async function person(email, displayName, birthday) {
  // with the local secret key, because a password needs the check against robots
  const auth = (path, body) => send(`${authUrl}/auth/v1/${path}`, "POST", { apikey: key }, body);
  const link = await auth("admin/generate_link", { type: "magiclink", email });
  const { access_token: token } = await auth("verify", {
    type: "magiclink",
    token_hash: link.hashed_token,
  });
  const call = (method, path, body) =>
    send(`${api}/${path}`, method, { authorization: `Bearer ${token}` }, body);
  const { id } = await call("PATCH", "me", { displayName, birthday });
  return { id, call };
}

const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const uah = (amount) => ({ minor: amount * 100, currency: "UAH" });
const photo = (name) => `https://picsum.photos/seed/present-${name}/600/600`;

const olya = await person("alice@example.test", "Оля", { day: 14, month: 2 });
const andrii = await person("bob@example.test", "Андрій", { day: 3, month: 1 });
const friend = await person("carol@example.test", "Ірина", { day: 8, month: 3 });
if ((await olya.call("GET", "groups")).length > 0) {
  console.log("There is data already. `pnpm db:reset` empties the database.");
  process.exit(0);
}

const { id: groupId } = await olya.call("POST", "groups", { name: "Родина", emoji: "🏡" });
const { token } = await olya.call("POST", `groups/${groupId}/invites`, {});
for (const who of [andrii, friend]) await who.call("POST", "invites/accept", { token });

async function list(owner, title, wishes) {
  const audience = { visibility: "connections" };
  const { id } = await owner.call("POST", "wishlists", { title, audience });
  const ids = [];
  for (const [name, seed, price] of wishes) {
    const wish = { title: name, imageUrl: photo(seed), price: uah(price) };
    ids.push((await owner.call("POST", `wishlists/${id}/items`, wish)).id);
  }
  return ids;
}
const [cup, camera, plaid, game] = await list(olya, "День народження", [
  ["Чашка ручної роботи", "cup", 650],
  ["Камера миттєвого друку", "camera", 6500],
  ["Вовняний плед", "plaid", 1800],
  ["Настільна гра", "game", 1200],
]);
const [sneakers] = await list(andrii, "Хочу", [
  ["Кросівки", "sneakers", 4200],
  ["Навушники", "headphones", 5400],
]);
await list(friend, "Для дому", [
  ["Ароматична свічка", "candle", 420],
  ["Дошка з дуба", "board", 900],
]);

const claim = (who, itemId, values) =>
  who.call("PUT", `items/${itemId}/claim`, { quantity: 1, showName: false, ...values });
await claim(andrii, cup, { status: "reserved" });
await claim(friend, plaid, { status: "bought" });
await claim(olya, sneakers, { status: "reserved" });

const pool = { target: uah(6500), groupId, people: [friend.id] };
const { id: poolId } = await andrii.call("POST", "pools", { itemId: camera, ...pool });
await andrii.call("PUT", `pools/${poolId}/pledge`, { amountMinor: 200_000 });
await friend.call("PUT", `pools/${poolId}/pledge`, { amountMinor: 150_000 });
await andrii.call("PUT", `pools/${poolId}/members/${friend.id}/received`, { received: true });

const birthday = await andrii.call("POST", "events", {
  type: "occasion",
  title: "День народження Олі",
  date: inDays(20),
  budget: uah(1500),
  groupId,
  honoreeId: olya.id,
  people: [friend.id],
});
await andrii.call("POST", "pools", {
  recipientId: olya.id,
  title: "Квиток на концерт",
  eventId: birthday.id,
  ...pool,
});
// a wish from a list, which somebody else organizes
await friend.call("POST", "pools", {
  ...pool,
  itemId: game,
  target: uah(1200),
  eventId: birthday.id,
  people: [andrii.id],
});
const santa = await olya.call("POST", "events", {
  type: "secret_santa",
  title: "Новий рік",
  date: inDays(7),
  budget: uah(800),
  groupId,
  people: [andrii.id, friend.id],
});
for (const who of [andrii, friend]) {
  await who.call("PUT", `events/${santa.id}/rsvp`, { answer: "yes" });
}
await olya.call("POST", `events/${santa.id}/draw`, { again: false });

console.log(`Done. Sign in at http://localhost:5173 with the password "local-test-password" as
  alice@example.test (Оля), bob@example.test (Андрій) or carol@example.test (Ірина).`);
