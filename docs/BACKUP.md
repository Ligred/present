# Backups

The free plan has no backups, so [backup.yml](../.github/workflows/backup.yml) makes one every night: our tables, the record of migrations and the accounts (`auth.users`, `auth.identities`). The dump is encrypted to a public key before it leaves the runner. It is stored as `day-1` to `day-7`, and on the first of a month also as `month-01` to `month-12`, so old ones are overwritten and nothing has to be cleaned up.

[health.yml](../.github/workflows/health.yml) reads the database once a day. GitHub mails the owner when either fails, and switches both off after 60 days without a commit.

The scripts need Docker and OpenSSL 3. The `openssl` that comes with macOS is LibreSSL; install the real one with `brew install openssl` and put it first in `PATH`.

## Set up once

After [SETUP.md](SETUP.md) and the first deploy to production, because there must be tables to copy and an address to ask.

1. Make the key pair on your own computer. Keep `backup-private.pem`, its passphrase and a copy of `APP_ENCRYPTION_KEY` offline. Without the first two no dump can be opened; without the third, owners must reset their share links after a restore.
   ```sh
   openssl req -x509 -newkey rsa:4096 -subj /CN=present-backup -days 36500 -keyout backup-private.pem -out backup-public.pem
   ```
2. In another Supabase project than the one that is backed up (the preview one will do), make a private storage bucket, for example `backups`.
3. In GitHub, add these **variables** to the repository:
   - `APP_URL`: the address of the app.
   - `BACKUP_PUBLIC_KEY`: the text of `backup-public.pem`.
   - `BACKUP_STORAGE_URL`: `https://<other project>.supabase.co/storage/v1/object/backups`.
4. Add the **secret** `BACKUP_STORAGE_KEY`, the secret key of the other project, to the `production` environment. `MIGRATION_DATABASE_URL` is there already, from SETUP.md. The environment must not ask for a reviewer, or every night's backup waits for one.
5. Run **Backup** and **Health** once by hand in the Actions tab. Then prove that the stored file opens with your real key: download it from the bucket and run the command below. It lists the tables and changes nothing. The number in the name is today's day of the week in UTC, where 1 is Monday.
   ```sh
   openssl cms -decrypt -binary -inform DER -in day-N.dump.cms -inkey backup-private.pem | docker run --rm -i postgres:17 pg_restore --list
   ```

## Prove that it restores

`vp run restore-drill` dumps a database, encrypts, decrypts and restores it into an empty server and compares every table. CI does this with what the browser tests leave behind. It reaches the databases through the host's network, so run it on Linux; on a Mac, Docker Desktop needs host networking switched on. For a hosted database, which is only read: `SOURCE_DATABASE_URL=... vp run restore-drill`.

## Restore

1. In the bucket, download the file with the **newest date**. The number is the day of the week in UTC (1 is Monday), not how many days ago it was made.
2. Make a new Supabase project and run no migrations on it. Take the address of its session pooler.
3. ```sh
   TARGET_DATABASE_URL=... scripts/restore.sh day-1.dump.cms backup-private.pem
   ```
   If it stops half way, start again with another new project: the accounts may be in already.
4. Set the new project up like the old one ([SETUP.md](SETUP.md): sign-in methods, CAPTCHA, mail), put its addresses and keys into Vercel and GitHub, keep the old `APP_ENCRYPTION_KEY`, and deploy.

Everyone has to sign in again, with the password or the Google account they had. **Guests cannot**: they have no password, and sessions are not in the dump. Their lists and claims stay but nobody can use them, until the cleanup removes them after 90 days. They join again by a new invite.
