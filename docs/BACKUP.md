# Backups

The free plan has no backups, so [backup.yml](../.github/workflows/backup.yml) makes one every night: our tables, the record of migrations and the accounts (`auth.users`, `auth.identities`). The dump is encrypted to a public key before it leaves the runner. It is stored as `day-1` to `day-7`, and on the first of a month also as `month-01` to `month-12`, so old ones are overwritten and nothing has to be cleaned up.

[health.yml](../.github/workflows/health.yml) reads the database once a day. GitHub mails the owner when either fails, and switches both off after 60 days without a commit.

## Set up once (part of T000)

1. Make the key pair on your own computer and keep `backup-private.pem` and its passphrase offline. Without them no dump can be opened.
   ```sh
   openssl req -x509 -newkey rsa:4096 -subj /CN=present-backup -days 36500 -keyout backup-private.pem -out backup-public.pem
   ```
2. Make a private storage bucket that accepts `POST <address>/<name>` with a bearer key and an `x-upsert` header, as Supabase Storage does: `https://<project>.supabase.co/storage/v1/object/<bucket>`. Use another project than the one that is backed up.
3. In GitHub, add the variables `BACKUP_PUBLIC_KEY` (the text of `backup-public.pem`), `BACKUP_STORAGE_URL` and `APP_URL`, and in the `production` environment the secrets `BACKUP_STORAGE_KEY` and `MIGRATION_DATABASE_URL`.

## Prove that it restores

`vp run restore-drill` dumps a database, encrypts, decrypts and restores it into an empty server and compares every table. CI does this with what the browser tests leave behind. For a hosted database, which is only read: `SOURCE_DATABASE_URL=... vp run restore-drill`.

## Restore

Into a new Supabase project, with no migrations run:

```sh
TARGET_DATABASE_URL=... scripts/restore.sh day-1.dump.cms backup-private.pem
```

The project has its own `auth` tables, so only their rows come back. People sign in again with the password they had.
