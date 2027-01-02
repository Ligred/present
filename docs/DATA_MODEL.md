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
  events |o--o{ gift_pools : groups
```

| Table | Columns | Rules |
| --- | --- | --- |
| profiles | id (auth user id), display_name, avatar_url, birth_day null, birth_month null, locale, is_guest, last_seen_at, deleted_at | birth day and month both set or both null, and a real date; a deleted profile is a tombstone with no personal data; is_guest follows the token and only goes from true to false |
| groups | id, name, emoji | |
| group_members | group_id, user_id, role `owner\|admin\|member` | PK (group, user); one owner per group (partial unique index); a guest is always `member` |
| group_invites | id, group_id, token_hash, expires_at, max_uses, uses, revoked_at, created_by | |
| wishlists | id, owner_id, title, description, visibility `private\|selected\|connections\|link`, share_token_hash, share_token_encrypted, removed_at | a removed list is excluded from every read and from the 50-list limit; its items and claims stay |
| wishlist_people | wishlist_id, user_id | |
| wishlist_groups | wishlist_id, group_id | |
| link_grants | wishlist_id, user_id | signed-in users who opened the link; deleted on rotate or when visibility leaves `link` |
| items | id, wishlist_id, title, url, image_url, price_minor, currency, note, priority 1–3, quantity ≥ 1, position, removed_at | price and currency both set or both null |
| claims | id, item_id, user_id, quantity, show_name, status `reserved\|bought`, closed_title null | unique (item, user); quantity checked in a transaction holding a lock on the item row; a reserved claim is deleted in the transaction that takes away its holder's access, a bought one gets `closed_title`, the title of that moment, until the list opens to them again |
| gift_pools | id, recipient_id, organizer_id null, item_id null, event_id null, group_id null, title, target_minor, currency, status `open\|bought\|cancelled` | recipient never a member; recipient equals the item's list owner; one non-cancelled pool per item; item row locked for claims and pools; organizer_id is null once nobody can take the pool over; title is the item's while there is one; the group reference is checked at the end of a transaction |
| pool_members | pool_id, user_id, pledge_minor null, received_at, left_at | received only with a pledge; a row with left_at gives no access and is not in the total; every change to a pool happens during the turn that claims take too, and writes each pool once |
| events | id, type `occasion\|secret_santa`, title, date, group_id null, honoree_id null, organizer_id, budget_minor, currency, drawn_at, needs_redraw, cancelled_at | the honoree is never a participant; the group reference is checked at the end of a transaction; every change happens during the turn of claims and pools, and writes each event once |
| event_participants | event_id, user_id, rsvp `invited\|yes\|no`, left_at null | the organizer has a row unless the event is for them; whoever is out before a draw has no row, after one the row stays with left_at, because lists go on hiding names (US4.1) |
| santa_exclusions | event_id, giver_id, receiver_id | both are participants; no reference to profiles, so writing them waits for nobody |
| santa_assignments | event_id, giver_id, receiver_id | unique (event, giver), unique (event, receiver), giver ≠ receiver; read only by `GET /events/:id/my-giftee`; no reference to profiles, as above |
| rate_limits | key, window_start, count | |
