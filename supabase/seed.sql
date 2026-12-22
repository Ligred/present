-- Test users for local development and CI. Never run against a hosted project.
-- Addresses use the reserved .test domain; every password is "local-test-password".
with seeded(id, email, name) as (
  values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'alice@example.test', 'Alice Test'),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'bob@example.test', 'Bob Test'),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'carol@example.test', 'Carol Test')
),
users as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    -- the auth server cannot read NULL in these columns
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  select
    '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
    extensions.crypt('local-test-password', extensions.gen_salt('bf')), now(),
    '{"provider": "email", "providers": ["email"]}', jsonb_build_object('name', name), now(), now(),
    '', '', '', ''
  from seeded
  returning id, email
)
insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
select
  gen_random_uuid(), id, id::text, 'email',
  jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now()
from users;
