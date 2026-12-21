# API

Base path `/api`. JSON. `Authorization: Bearer <Supabase access token>` unless marked public. Request and response schemas live in `packages/contracts`.
Errors: `{ "code": "ITEM_ALREADY_CLAIMED", "message": "..." }`; the client translates `code`. `400` invalid, `401` no session, `403` readable but not allowed, `404` missing or not readable, `409` conflict, `429` limited.

| Method and path | Does |
| --- | --- |
| GET /health (public), GET /health/db (public) | liveness; one trivial query |
| GET, PATCH, DELETE /me | profile, account deletion |
| GET /people | connections, each once, with shared groups |
| GET, POST /groups; GET, PATCH, DELETE /groups/:id | |
| PATCH, DELETE /groups/:id/members/:userId | role, removal or leaving |
| POST /groups/:id/transfer | new owner |
| GET, POST /groups/:id/invites; DELETE /invites/:id | |
| GET /invites/:token (public: group name only), POST /invites/:token/accept | |
| GET, POST /wishlists; GET, PATCH, DELETE /wishlists/:id | owner response or reader response |
| GET /people/:userId/wishlists | lists of that person the caller can read |
| POST /wishlists/:id/share-link | create or rotate; returns the token once |
| GET /shared/:token (public) | reader view without gifting state when signed out; records a grant when signed in |
| POST /wishlists/:id/items; PATCH, DELETE /items/:id; PUT /wishlists/:id/item-order | |
| PUT, DELETE /items/:id/claim | create or change own claim, cancel |
| GET /me/gifts | own claims and pools |
| GET, POST /pools; GET, PATCH /pools/:id | |
| PUT /pools/:id/pledge; DELETE /pools/:id/members/:userId | |
| POST /pools/:id/members; PUT /pools/:id/members/:userId/received | organizer |
| GET, POST /events; GET, PATCH, DELETE /events/:id | |
| POST /events/:id/participants; PUT /events/:id/rsvp | |
| PUT /events/:id/exclusions; POST /events/:id/draw | organizer; draw returns no pairings |
| GET /events/:id/my-giftee | own assignment only |
| POST /link-preview | `{url}` to `{title?, imageUrl?, priceMinor?, currency?}` |
