# Set up the accounts

Issue [#54](https://github.com/Ligred/present/issues/54). Everything here is done by the owner, in this order: later steps need values from earlier ones. All of it is free. Put values only where the tables say, never in a chat, an issue or this repository. Dashboards change, so a button may have moved.

Keep a private note (a password manager) with the values as you collect them. "Both projects" means production and preview.

## 1. Vercel: get the addresses

1. Sign in at vercel.com with GitHub and import this repository as a project. Its root directory is the repository root, not `apps/api`: only there does Vercel read `vercel.json`, which turns its automatic deploys off. Leave the other build settings as they are; the deploy workflow ([#55](https://github.com/Ligred/present/issues/55)) brings them. If a first deploy starts anyway and fails, that is fine.
2. Under **Settings → Domains**, note the production address, `https://<name>.vercel.app`. Add a second one for previews, for example `<name>-preview.vercel.app`, and in its **Edit** window choose **Connect to an environment → Preview** with a branch that is not `main`; otherwise every production deploy takes this address too. The preview workflow always moves it to the newest preview, so that Supabase, Google and Cloudflare need to know just two addresses.
3. Under **Settings → Deployment Protection**, create a secret for **Protection Bypass for Automation**: `VERCEL_AUTOMATION_BYPASS_SECRET`. On the same page, add the preview address to **Deployment Protection Exceptions**. Without that Vercel asks everyone but you to sign in to Vercel, so nobody could try the app as a guest or on another phone. The preview has its own database, with no real people in it. If the page does not take the address yet, do this after the first preview.
4. Create a token in the account's settings: `VERCEL_TOKEN`. Note the project's id (`VERCEL_PROJECT_ID`, in its settings) and the team's or account's (`VERCEL_ORG_ID`).

## 2. Supabase: two projects

The free plan allows two active projects per owner. If both places are taken, pause or delete an old one first. Name them `present` and `present-preview`, choose an EU region and keep both database passwords. Make them of letters and digits only: a `#`, `/` or `@` would break the addresses of step 3.

In **each** project:

1. **Data API**: turn it off. The app reads only through its own API.
2. **JWT keys**: the current key must be asymmetric (ECC P-256 or RSA). If the project still signs with the legacy secret, press **Migrate JWT secret**, then **Rotate keys**. The API trusts nothing else, so with the old kind every request is a 401.
3. **Connect**: copy two addresses and put the database password into them. The _transaction pooler_ (port 6543) is `DATABASE_URL`; the _session pooler_ (port 5432) is `MIGRATION_DATABASE_URL`. The direct address works only over IPv6.
4. **API keys**: the project's address is `SUPABASE_URL` and `VITE_SUPABASE_URL`, the publishable key `VITE_SUPABASE_PUBLISHABLE_KEY`, the secret key `SUPABASE_SECRET_KEY`.

## 3. Mail, before anything else of sign-in

A new free project cannot change its email templates until it has its own mail server, and Supabase's own one writes only to the project's team.

1. Make a separate Gmail account for the app, turn on 2-step verification and create an app password.
2. In **each** Supabase project, under **Authentication → Emails → SMTP**: host `smtp.gmail.com`, port `465`, user and sender the new address, password the app password.
3. Then the templates, with the text of these files. Without them people get a link, and the app waits for a code.

   | Template | Subject | Text |
   | --- | --- | --- |
   | Confirm signup | present: код підтвердження | [confirmation.html](../supabase/templates/confirmation.html) |
   | Reset password | present: код для нового пароля | [recovery.html](../supabase/templates/recovery.html) |
   | Change email address | present: код, щоб додати пошту | [email_change.html](../supabase/templates/email_change.html) |

With its own mail server a project sends 30 letters an hour; the limit is under **Authentication → Rate limits**.

## 4. Sign-in settings

In **each** Supabase project, under **Authentication**:

1. **Email** provider: on, with email confirmation, the shortest password **8**, the code's length **6** (the app's field takes exactly six) and its life 3600 seconds.
2. Allow **anonymous sign-ins** (guests) and **manual linking** (a guest keeps their account).
3. **URL configuration**: the site URL is the project's own address from step 1, and the redirect URLs are that address with `/**` at the end. Give the preview project the preview address, not the production one.

## 5. Cloudflare Turnstile

1. At dash.cloudflare.com make a Turnstile widget in **Managed** mode with both addresses of step 1 as its hostnames.
2. Its site key is `VITE_TURNSTILE_SITE_KEY`.
3. Its secret key goes into **each** Supabase project: **Authentication → Attack protection → CAPTCHA**, provider Turnstile. From then on nobody signs in without the check, so do it after the site key is in Vercel or at least in your note.

## 6. Google sign-in

It can wait: with `VITE_GOOGLE_SIGN_IN` empty the app shows no Google button. The app is ready for it, so these steps switch it on:

1. In Google Cloud, make a project, its consent screen (external, only the basic scopes: address, name, photo) and **publish** it. While it is in testing, only listed people can sign in.
2. Make an OAuth client of the type web application. The JavaScript origins are the two addresses of step 1. The redirect URIs are `https://<project ref>.supabase.co/auth/v1/callback`, one for each Supabase project.
3. Put the client's id and secret into the **Google** provider of both Supabase projects. Manual linking and the redirect URLs of step 4 are needed for it too: Google leads back to `/google` of the app.
4. Set `VITE_GOOGLE_SIGN_IN` to `true` in Vercel (step 8) and deploy again, because the value is built into the page. Try it on the preview first: [RELEASE_CHECK.md](RELEASE_CHECK.md).

## 7. Two keys of our own

Make each of them twice, once for production and once for preview:

- `APP_ENCRYPTION_KEY`: `openssl rand -base64 32`. Never change it later: every share link stops opening. Keep a copy of the production one offline.
- `CRON_SECRET`: `openssl rand -hex 32`.

## 8. Put the values in

**Vercel**, Settings → Environment Variables. Each has one value for Production and another for Preview, except the Turnstile key:

`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `APP_ENCRYPTION_KEY`, `CRON_SECRET`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_TURNSTILE_SITE_KEY`, and `VITE_GOOGLE_SIGN_IN` when step 6 is done.

Mark the first five as sensitive. The ones with `VITE_` are built into the page and are public by nature; never give a secret such a name.

**GitHub**, Settings → Environments: make `production` and `preview`. Neither may ask for a reviewer, because the nightly backup would wait for one. Let `production` deploy from `main` only.

| Where | Secrets |
| --- | --- |
| each environment, with its own value | `MIGRATION_DATABASE_URL` |
| the repository | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_AUTOMATION_BYPASS_SECRET` |

The backup has its own four values: [BACKUP.md](BACKUP.md).

## 9. GitHub: guard the repository

1. Settings → Advanced Security: secret scanning, push protection, Dependabot alerts and Dependabot security updates on.
2. Settings → Rules: protect `main`. Require a pull request and the checks `Standard gate and build`, `Integration tests`, `End-to-end tests` and `Speed and accessibility`.

## Then

Say that the accounts are ready. The first deploy ([#55](https://github.com/Ligred/present/issues/55)) comes next, then [BACKUP.md](BACKUP.md) and the check by hand in [RELEASE_CHECK.md](RELEASE_CHECK.md). Invite real people only after the backup has run once and its file has been opened.
