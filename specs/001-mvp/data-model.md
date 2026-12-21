# Data model

All ids are UUIDs, all tables have `created_at`, timestamps are `timestamptz`.

```mermaid
erDiagram
  profiles ||--o{ group_members : joins
  groups ||--o{ group_members : has
  groups ||--o{ group_invites : has
  profiles ||--o{ wishlists : owns
  wishlists ||--o{ items : contains
  wishlists ||--o{ wishlist_people : "shared with"
  wishlists ||--o{ wishlist_groups : "shared with"
  wishlists ||--o{ link_grants : "opened by"
  items ||--o{ claims : receives
  items |o--o{ gift_pools : "funded by"
  gift_pools ||--o{ pool_members : has
  events ||--o{ event_participants : has
  events ||--o{ santa_exclusions : has
  events ||--o{ santa_assignments : has
```

| Table | Columns | Rules |
| --- | --- | --- |
| profiles | id (auth user id), display_name, avatar_url, locale | |
| groups | id, name, emoji | |
| group_members | group_id, user_id, role `owner\|admin\|member` | PK (group, user); one owner per group (partial unique index) |
| group_invites | id, group_id, token_hash, expires_at, max_uses, uses, revoked_at, created_by | |
| wishlists | id, owner_id, title, description, visibility `private\|people\|groups\|connections\|link`, share_token_hash, archived_at | |
| wishlist_people | wishlist_id, user_id | |
| wishlist_groups | wishlist_id, group_id | |
| link_grants | wishlist_id, user_id | signed-in users who opened the link; deleted on rotate or when visibility leaves `link` |
| items | id, wishlist_id, title, url, image_url, price_minor, currency, note, priority 1–3, quantity ≥ 1, position, removed_at | price and currency both set or both null |
| claims | id, item_id, user_id, quantity, status `reserved\|bought` | unique (item, user); quantity checked in a transaction holding a lock on the item row |
| gift_pools | id, recipient_id, organizer_id, item_id null, title, target_minor, currency, status `open\|closed` | recipient never a member; one open pool per item |
| pool_members | pool_id, user_id, pledge_minor null, received_at | |
| events | id, type `occasion\|secret_santa`, title, date, group_id null, organizer_id, budget_minor, currency, drawn_at | |
| event_participants | event_id, user_id, rsvp `invited\|yes\|no` | |
| santa_exclusions | event_id, giver_id, receiver_id | |
| santa_assignments | event_id, giver_id, receiver_id | unique (event, giver), unique (event, receiver), giver ≠ receiver |
| rate_limits | key, window_start, count | |
