# API

Base path `/api`. JSON. `Authorization: Bearer <Supabase access token>` unless marked public. Request and response schemas live in `packages/contracts`.
Sign-in, registration, confirmation codes and password reset go from the web app to Supabase Auth directly; the API only verifies the resulting token. A guest calling an endpoint closed to guests gets `403`.
The first request of a person makes their profile. The web app sends its language, `uk` or `en`, as `Accept-Language`, and the profile starts with it; `uk` for anything else.
Errors: `{ "code": "ITEM_ALREADY_CLAIMED", "message": "..." }`; the client translates `code`. `400` invalid, `401` no session, `403` readable but not allowed, `404` missing or not readable, `409` conflict, `429` limited, `503` `DATABASE_UNAVAILABLE` while the database or the sign-in server does not answer.

| Method and path | Does |
| --- | --- |
| GET /health (public), GET /health/db (public) | liveness; one trivial query |
| GET, PATCH, DELETE /me | profile, account deletion; guests included |
| POST /me/merge-guest | called with the account's token, the guest token in the body; moves everything and deletes the guest (US8.6) |
| GET /people | connections, each once, with shared groups |
| GET, POST /groups; GET, PATCH, DELETE /groups/:id | in the list each group has `faces` of others in it and `covers`, photos of the newest wishes that the caller may read |
| PATCH, DELETE /groups/:id/members/:userId | role, removal or leaving |
| POST /groups/:id/transfer | new owner |
| GET, POST /groups/:id/invites; DELETE /invites/:id | registered members; a plain member reads only their own; delete by creator or admin |
| POST /invites/preview (public) | token in the body; the group's name and `inviter`, their name and photo, null once that account is gone or has left the group; a member, signed in, also gets `groupId`; `404` `INVITE_INVALID` for every link that does not work |
| POST /invites/accept | token in the body; a guest sends a name |
| GET, POST /wishlists; GET, PATCH, DELETE /wishlists/:id | owner response, or reader response with what is taken or bought together and an audience that names only the reader's own groups |
| GET /people/:userId/wishlists | lists of that person the caller can read; empty for a stranger too |
| GET /wishlists/:id/share-link; POST /wishlists/:id/share-link/reset | owner copies or resets; `409` while the list is not shared by link |
| POST /shared (public) | token in the body; reader view without gifting state when signed out; records a grant when signed in; a guest who shares no group with the owner gets the signed-out view |
| POST /wishlists/:id/items; PATCH, DELETE /items/:id; PUT /wishlists/:id/item-order | `wishlistId` in the PATCH moves the item to another own list; the order names every item, else `409` |
| PUT, DELETE /items/:id/claim | create or change own claim (quantity, status, showName), cancel; the owner is refused with a constant 403; `409` `ITEM_ALREADY_CLAIMED`, `NOT_ENOUGH_LEFT` or `ITEM_IN_POOL`; a claim on a removed item can only be kept, lowered, marked or cancelled, one on a closed list only cancelled |
| GET /me/gifts | own claims (own pools are at `GET /pools`), each `listed`, `removed` from the list, or `closed` to the caller, with title only |
| GET, POST /pools; GET, PATCH /pools/:id | for who is in the pool, `404` for anyone else, its recipient included; POST names an `itemId`, or a `recipientId` with a `title`, and may name an `eventId`, never as a guest; `409` `ITEM_ALREADY_CLAIMED` or `ITEM_IN_POOL`; a pool among others (here, in `GET /events/:id`, and in `pool.mine` of a wish) has its `organizer` and the `faces` of up to three active members, only ever for who is in it; PATCH (organizer) sets the target of an open pool, or status `bought`, `open` again or `cancelled` |
| GET /items/:id/pool-invitees | the caller's connections who can read the item; `404` for its owner |
| PUT /pools/:id/pledge | own amount in an open pool, null takes it back; `409` `PLEDGE_RECEIVED` once the organizer has the money, `POOL_CLOSED` |
| DELETE /pools/:id/members/:userId | leaving, or the organizer taking someone out, while the pool is open |
| POST /pools/:id/members; PUT /pools/:id/members/:userId/received | organizer; `409` `NO_PLEDGE` |
| GET, POST /events; GET, PATCH, DELETE /events/:id | for who is in the event or whom it is for, `404` for anyone else; POST never as a guest, `400` `EVENT_DATE_PAST`; PATCH (organizer) title, date, budget; DELETE cancels it; `409` `EVENT_OVER` for any change to a past or cancelled one; its person gets `budget` and `pools` null |
| POST /events/:id/participants; DELETE /events/:id/participants/:userId; PUT /events/:id/rsvp | organizer; invitees are the organizer's connections, `409` `EVENT_FULL` over 100; the answer is the caller's own, `403` for the person it is for |
| PUT /events/:id/exclusions; POST /events/:id/draw | organizer; at most 900 exclusions, each one way; draw returns no pairings; `again: true` replaces pairs that still hold, else `409` `ALREADY_DRAWN`; `409` `DRAW_TOO_FEW`, `DRAW_IMPOSSIBLE`, `DRAW_PREDICTABLE`, `NOT_SANTA` |
| GET /events/:id/my-giftee | own assignment only, with the giftee's lists that the caller can read anyway; null while there is none |
| POST /link-preview | `{url}` to `{title, imageUrl, price}`, each null when the page does not say it; never for a guest; `422` `PREVIEW_UNAVAILABLE` for every address that is refused, slow or says nothing, `429` after 20 in ten minutes |
