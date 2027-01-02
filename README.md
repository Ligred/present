# present

Wishlists for family and friends that keep the surprise: private lists, groups, group gifts and Secret Santa. Mobile-first PWA.

**Status:** in development. Sign-in, groups, guests, wishlists, reserving gifts, group gifts, events and Secret Santa work, and a wish can be filled in from a shop's link. What is left before the first deploy is in the [first milestone](https://github.com/Ligred/present/milestone/1).

- [What it does](docs/PRODUCT.md), [how it is built](ARCHITECTURE.md), [how it is developed](docs/DEVELOPMENT_PIPELINE.md)
- [What is left to do](https://github.com/Ligred/present/issues)

Stack: React, NestJS, Supabase (Postgres, Auth), Tailwind, ui-sdk, Vite+, Vitest, Playwright.

## Run it on your computer

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) running, [Node.js 24 or newer](https://nodejs.org/) and pnpm (`npm install -g pnpm`, with `sudo` in front if it is refused). In a terminal:

```sh
git clone https://github.com/Ligred/present.git
cd present
pnpm install
pnpm db:start      # local Supabase: the first time it downloads its images
pnpm db:migrate
pnpm local-env     # writes .env for this local stack
pnpm dev           # the API on 3000 and the app on 5173; leave it running
```

In a second terminal, in the same folder, fill it with people, lists, gifts and events:

```sh
pnpm demo-data
```

Open <http://localhost:5173> and choose "Увійти з поштою" ("Sign in with email" in English). The password is `local-test-password`:

| Email | Who |
| --- | --- |
| `alice@example.test` | Оля: runs the group and a drawn Secret Santa; there is a birthday for her |
| `bob@example.test` | Андрій: gives her a cup, runs a group gift and her birthday |
| `carol@example.test` | Ірина: is invited to both events and has bought a gift |

Signing in needs the internet, also here: the check against bots asks Cloudflare with its public test keys.

To see two people at once, open the second one in a private window. For the size of a phone, use the device mode of the browser's developer tools. Codes sent by email are at <http://localhost:54324>.

`pnpm db:stop` stops the database and keeps the data; `pnpm db:reset` empties it. After pulling new code, run `pnpm install` and `pnpm db:migrate` again.
