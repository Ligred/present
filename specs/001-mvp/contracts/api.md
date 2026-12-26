# API

Base path `/api`. JSON. `Authorization: Bearer <Supabase access token>` unless marked public. Request and response schemas live in `packages/contracts`.
Sign-in, registration, confirmation codes and password reset go from the web app to Supabase Auth directly; the API only verifies the resulting token. A guest calling an endpoint closed to guests gets `403`.
Errors: `{ "code": "ITEM_ALREADY_CLAIMED", "message": "..." }`; the client translates `code`. `400` invalid, `401` no session, `403` readable but not allowed, `404` missing or not readable, `409` conflict, `429` limited.

| Method and path | Does |
| --- | --- |
| GET /health (public), GET /health/db (public) | liveness; one trivial query |
| GET, PATCH, DELETE /me | profile, account deletion; guests included |
| POST /me/merge-guest | called with the account's token, the guest token in the body; moves everything and deletes the guest (US8.6) |
| GET /people | connections, each once, with shared groups |
| GET, POST /groups; GET, PATCH, DELETE /groups/:id | |
| PATCH, DELETE /groups/:id/members/:userId | role, removal or leaving |
| POST /groups/:id/transfer | new owner |
| GET, POST /groups/:id/invites; DELETE /invites/:id | registered members; delete by creator or admin |
| POST /invites/preview (public: group name only), POST /invites/accept | token in the body; a guest sends a name |
| GET, POST /wishlists; GET, PATCH, DELETE /wishlists/:id | owner response, or reader response with what is taken and an audience that names only the reader's own groups |
| GET /people/:userId/wishlists | lists of that person the caller can read; empty for a stranger too |
| GET /wishlists/:id/share-link; POST /wishlists/:id/share-link/reset | owner copies or resets; `409` while the list is not shared by link |
| POST /shared (public) | token in the body; reader view without gifting state when signed out; records a grant when signed in; a guest who shares no group with the owner gets the signed-out view |
| POST /wishlists/:id/items; PATCH, DELETE /items/:id; PUT /wishlists/:id/item-order | `wishlistId` in the PATCH moves the item to another own list; the order names every item, else `409` |
| PUT, DELETE /items/:id/claim | create or change own claim (quantity, status, showName), cancel; the owner is refused with a constant 403; `409` `ITEM_ALREADY_CLAIMED` or `NOT_ENOUGH_LEFT`; a claim on a removed item can only be kept, lowered, marked or cancelled, one on a closed list only cancelled |
| GET /me/gifts | own claims (and pools, from T040), each `listed`, `removed` from the list, or `closed` to the caller, with title only |
| GET, POST /pools; GET, PATCH /pools/:id | PATCH sets target or status `bought`/`cancelled` |
| PUT /pools/:id/pledge; DELETE /pools/:id/members/:userId | |
| POST /pools/:id/members; PUT /pools/:id/members/:userId/received | organizer |
| GET, POST /events; GET, PATCH, DELETE /events/:id | |
| POST /events/:id/participants; DELETE /events/:id/participants/:userId; PUT /events/:id/rsvp | invitees are the organizer's connections |
| PUT /events/:id/exclusions; POST /events/:id/draw | organizer; draw returns no pairings |
| GET /events/:id/my-giftee | own assignment only |
| POST /link-preview | `{url}` to `{title?, imageUrl?, priceMinor?, currency?}` |
