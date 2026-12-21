# Feature specification: present MVP

**Status**: Draft, before independent review
**Input**: the owner's brief: a wishlist app like Giftster but more advanced and nicer. Web only, mobile-first, installable PWA. Simple login. Groups a user can create and manage; one user can be in several. Many wishlists per user with different visibility (everyone, some people, a group). Events, for example Secret Santa or several people buying one present for someone.

## What makes it better than the usual wishlist app

1. **The surprise is protected by design.** Nothing the list owner can read ever depends on reservations or pledges.
2. **Group gifts are first-class**: people pledge amounts towards one present and see the progress. The app never moves money.
3. **One access model** for lists, groups and events, so "who can see this" is always answerable and shown on screen.

## Terms

- **Connection**: a user who shares at least one group with you.
- **Claim**: "I am getting this" (reserved, later bought), for a quantity of an item.
- **Gift pool**: several people pledging towards one present for one recipient.
- **Recipient**: the person a present is for.

## User stories

### US1 (P1) Sign in and install

As a visitor I sign in with one tap and can install the app on my phone.

1. **Given** a visitor, **when** they sign in with Google, **then** a profile is created from their name and photo and they land on Home.
2. **Given** a signed-in user on a phone, **when** they choose "Install" (or follow the iOS "Add to Home Screen" hint), **then** the app opens standalone with its own icon.
3. **Given** a signed-out visitor who opens an invite or share link, **when** they sign in, **then** they return to that link.

### US2 (P1) Groups

1. **Given** a user, **when** they create a group (name, emoji), **then** they are its owner.
2. **Given** an owner or admin, **when** they create an invite link, **then** anyone who opens it and signs in can join until it expires (default 7 days), reaches its use limit, or is revoked.
3. **Given** an owner, **when** they remove a member or change a role, **then** access changes on the next request.
4. **Given** a member of several groups, **then** Home and People show each group separately and each person once.

### US3 (P1) Wishlists, items and visibility

1. **Given** a user, **when** they create a list, **then** they choose one visibility:

| Visibility | Who can read the list |
| --- | --- |
| Only me | the owner |
| Chosen people | the listed connections |
| Chosen groups | members of the listed groups |
| All my groups | every connection, including ones who join later |
| Anyone with the link | holders of the secret link; reading works signed out, claiming needs sign-in |

2. **Given** a list, **when** the owner adds an item (title; optional link, price and currency, note, priority, quantity, image URL), **then** it appears for everyone who can read the list.
3. **Given** a list screen, **then** the current audience is shown in words ("Family and 2 people can see this").
4. **Given** the owner narrows the visibility, **then** people who lose access cannot read the list, its items or their own claims on it from the next request.

### US4 (P1) Claims that stay a surprise

1. **Given** a reader who is not the owner, **when** they claim an item, **then** other readers see it as taken and by whom, and the owner sees nothing.
2. **Given** an item with quantity 1 already claimed, **when** a second person claims it (also at the same moment), **then** exactly one claim succeeds and the other is told it is taken.
3. **Given** a claimer, **then** "My gifts" lists their claims and pledges and they can mark them bought or cancel.
4. **Given** the owner removes a claimed item, **then** claimers still see it in "My gifts", marked "removed by the owner".

### US5 (P2) Group gifts

1. **Given** a connection of a recipient, **when** they start a gift pool (for a wishlist item or a free-text idea) with a target amount and invited people, **then** invitees can see it and pledge.
2. **Given** a pool, **then** participants see each pledge, the total and what is left; the recipient sees nothing about it anywhere.
3. **Given** the organizer, **when** they mark a pledge as received or close the pool, **then** participants see that state.
4. **Given** a pool on a wishlist item, **then** other list readers see the item as "being bought together" and cannot claim it.

### US6 (P2) Events and Secret Santa

1. **Given** a user, **when** they create an event (title, date, optional group, optional budget), **then** invited people see it and can accept or decline.
2. **Given** a Secret Santa with at least 3 accepted participants, **when** the organizer draws, **then** everyone gets exactly one giftee, nobody gets themselves, and exclusions are respected.
3. **Given** a draw, **then** each participant sees only their own giftee. No screen or API response shows anyone else's pairing, the organizer included.
4. **Given** exclusions that make a draw impossible, **then** the organizer is told so and nothing changes.
5. **Given** a giftee, **then** their Santa sees the lists that the giftee has already made visible to that Santa. Being drawn grants no extra access.

### US7 (P2) Add an item from a link

1. **Given** a product link, **when** the user pastes it, **then** title, image and price are pre-filled where the page provides them, and stay editable.
2. **Given** a page that fails, blocks or is slow, **then** the user can still save the item by hand.

### Later (not in this spec)

Questions to a list owner without revealing the asker, web push and email notifications, managed profiles for children and pets, uploading photos, sign-in by email code, native mobile apps, browser extension, any payment or affiliate feature.

## Requirements

### Access and surprise (the rules that must never break)

- **FR-001** Every read of a list, item, claim, pool or event MUST pass one shared access policy. A resource the user may not read answers `404`.
- **FR-002** No response to a list owner MAY contain, or change because of, claims or pledges on their lists: no flags, counts, totals, sort order, timestamps or error messages.
- **FR-003** A gift pool MUST be invisible to its recipient, including in lists, events, search and counts.
- **FR-004** Signed-out readers of a link MUST NOT receive any claim or pool state.
- **FR-005** Losing access to a list releases the user's claims on it that are still "reserved". "Bought" claims are kept and stay visible to their claimer in "My gifts" with title only.
- **FR-006** Invite and share tokens MUST be at least 128 random bits, stored hashed, and revocable. Rotating a share link removes access granted through the old one.

### Accounts and groups

- **FR-010** Sign-in with Google only in production. Email and password exists only in local and CI environments for tests.
- **FR-011** A group has exactly one owner. The owner transfers ownership before leaving, or deletes the group. Admins invite and remove members; only the owner changes roles.
- **FR-012** A user can delete their account: their lists, claims, pledges and memberships are removed; groups they own pass to the longest-standing admin, else member, else are deleted. Pools they organize are closed.

### Wishlists and items

- **FR-020** Prices are integers in minor units with an ISO 4217 code. No currency conversion.
- **FR-021** Limits: 50 active lists per user, 200 items per list, 30 groups per user, 100 members per group, title 120 characters, note 1000.
- **FR-022** Deleting an item with claims or pledges hides it from the list and keeps it for claimers.
- **FR-023** If the owner lowers a quantity below what is claimed, the save succeeds unchanged in wording and claimers see a warning.
- **FR-024** A claim and a gift pool cannot both be active on the same unit of an item.

### Link preview

- **FR-030** The server fetches only `http`/`https` on ports 80 and 443, refuses private, loopback, link-local and metadata addresses after DNS resolution and on every redirect (at most 3), times out after 5 s, reads at most 1 MB of HTML, and is limited to 20 requests per user per 10 minutes.

### App and quality

- **FR-040** Ukrainian and English from the first screen; no user-facing text outside the translation files.
- **FR-041** Designed for 360–430 px first; usable to 1440 px.
- **FR-042** Installable PWA; the app shell loads offline and shows an offline state. No offline editing, and no personal data in the service worker cache.
- **FR-043** WCAG 2.2 AA: contrast, keyboard, focus, names, targets of at least 44 px, reduced motion.
- **FR-044** Light and dark themes.

## Success criteria

- **SC-001** A new user creates a list with one item and shares it in under 2 minutes.
- **SC-002** An automated test reads every owner-facing endpoint before and after claims and pledges and finds byte-identical bodies.
- **SC-003** An access matrix test covers every visibility against owner, listed person, group member, connection outside the audience, stranger, link holder and signed-out visitor.
- **SC-004** 50 parallel claims on a quantity-1 item produce exactly 1 success.
- **SC-005** Lighthouse mobile on Home: performance and accessibility at least 90.
- **SC-006** Running cost 0 USD per month at family scale (under 100 users).

## Edge cases

- Invite link opened by an existing member: opens the group, uses no invite slot.
- Removing someone from a group while they have a pledge: the pledge stays, they lose access, the organizer sees them marked "left".
- Secret Santa participant leaves after the draw: the organizer is told a redraw is needed; a redraw replaces all pairings.
- The same person reachable through several groups and the people list: shown once.
- Event in the past: read-only, grouped under "Past".
- The free database is paused: the app shows a "waking up, try again shortly" state, not a blank screen.

## Assumptions (change any of them before development starts)

1. "For everyone" is offered as two options: all my groups, and anyone with the link.
2. Google sign-in is enough for the first version.
3. Money is only recorded, never transferred.
4. Non-commercial, so the Vercel Hobby terms apply.
5. Interface in Ukrainian and English.
