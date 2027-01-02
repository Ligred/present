# What present does

The product rules. Code, tests and issues refer to their numbers (US, FR, SC). A rule changes only by a decision of the owner or one delegated to the agents, in the pull request that changes the code.

The brief: the owner's brief: a wishlist app like Giftster but more advanced and nicer. Web only, mobile-first, installable PWA. Simple login. Groups a user can create and manage; one user can be in several. Many wishlists per user with different visibility (everyone, some people, a group). Events, for example Secret Santa or several people buying one present for someone.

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

As a visitor I sign in with Google or with email and password, or enter an invite as a guest, and can install the app on my phone.

1. **Given** a visitor, **when** they sign in with Google, **then** a profile is created from their name and photo and they land on Home. Until Google is switched on, the app shows no button and no word about it. Whoever cancels at Google, or is refused, is told so on the page they left, and nothing has changed.
2. **Given** a visitor, **when** they register with name, email and password, **then** they confirm the email with a 6-digit code and can then sign in. A forgotten password is reset with a code sent by email.
3. **Given** a signed-in user on a phone, **when** they choose "Install" in the profile (in Safari on an iPhone or an iPad: follow its three steps), **then** the app opens standalone with its own icon. Where the app is installed already, or the browser cannot do it, nothing is offered.
4. **Given** a signed-out visitor who opens an invite or share link, **when** they sign in, **then** they return to that link (only same-origin return paths are accepted).
5. **Given** a user or a guest, **when** they add a birthday (day and month, no year) to their profile, or clear it, **then** their connections see the date next to them, and the days left (in the list of all people only once there are 60 or fewer), and nobody else does.

### US2 (P1) Groups

1. **Given** a user, **when** they create a group (a name and one of five ready icons), **then** they are its owner.
2. **Given** any registered member, **when** they create an invite link, **then** anyone who opens it can join with Google, by registering or signing in with email, or as a guest, until it expires (default 7 days), reaches its use limit, or is revoked. Before they join, anyone with the link learns the group's name and the name and photo of who invites, unless that person has left the group or deleted the account; nothing about the other members. Someone who is in the group already is led to it instead.
3. **Given** an owner, **when** they remove a member or change a role, **then** access changes on the next request.
4. **Given** a member of several groups, **then** Home and People show each group separately and each person once.
5. **Given** a member, **then** People shows a group with how many are in it, their own role, the faces of up to three others and the photos of the three newest wishes that the others have opened to them. What is taken changes nothing in that, and their own lists are left out (FR-002).
6. **Given** a member on a group's screen, **then** everyone else's row leads to their lists. Whoever runs the group sees every active invite with who made it; a member sees only their own, and a guest none.

### US8 (P1) Join as a guest

1. **Given** a visitor with a valid invite, **when** they choose "Enter as a guest" and type a name, **then** they join that group without email or password.
2. **Given** a guest, **then** they see only the groups they were invited to, the members of those groups, and what belongs to those groups: lists shared with them, and events and gift pools bound to them, subject to the surprise rules. They see no group administration.
3. **Given** a guest, **then** they can claim, pledge, answer and take part in events, and keep wishlists of their own that are private, shared with their groups, or shared with chosen members of those groups.
4. **Given** a guest, **then** they cannot create groups, events or gift pools, invite people, hold the admin or owner role, use the "anyone with the link" visibility or share links, or use link preview. Members see them marked "guest".
5. **Given** a guest, **when** they add Google or email and password, **then** the same account becomes a full one and keeps everything.
6. **Given** a guest whose Google account or email already belongs to another account, **when** they sign in to that account and confirm, **then** the guest's memberships, lists, reservations, pledges and event places move to it in one step and the guest account is deleted. No invite is needed. If both hold a claim or pledge on the same thing, the account's own is kept, except that money a pool's organizer already has is never lost: it counts instead of a pledge that was not handed over, and two received amounts are added; if both are in one drawn event, it asks for a redraw. A failed sign-in changes nothing.
7. **Given** a guest, **then** the app says that access lives only in this browser and offers to create an account. The sheet for it opens at the same step after a reload; the step with the code from the letter shows the address and offers a new code and another address.
8. **Given** a guest, **then** their menu has three tabs: Home, what they are giving, and their lists, and no create button. Wishes and lists are made on the screen of the lists; people, groups and events are reached from Home.

### US3 (P1) Wishlists, items and visibility

1. **Given** a user, **when** they create a list, **then** they choose one visibility:

| Visibility | Who can read the list |
| --- | --- |
| Only me | the owner |
| Chosen people and groups | the listed connections, plus members of the listed groups |
| All my groups | every connection, including ones who join later |
| Anyone with the link | holders of the secret link; reading works signed out, claiming needs an account. A guest counts only while they share a group with the owner; otherwise they read it like a signed-out visitor |

2. **Given** a list, **when** the owner adds an item (title; optional link, price and currency, note, priority, quantity, image URL), **then** it appears for everyone who can read the list.
A listed person must still be a connection, and a listed group counts only while both the owner and the reader are members of it.

3. **Given** a list screen, **then** the current audience is shown in words ("Family and 2 people can see this"). Its owner sees every name; a reader sees the names of only those groups they are in themselves, and that there are others.
4. **Given** the owner narrows the visibility, **then** people who lose access cannot read the list or its items from the next request (their claims follow FR-005).

### US4 (P1) Claims that stay a surprise

1. **Given** a reader who is not the owner, **when** they claim an item, **then** other readers see only that it is taken, and the owner sees nothing. A claimer may choose to show their name (off by default); it is shown only to readers who share a group with them, and never to participants of a drawn Secret Santa on the giftee's lists. On the list of someone in a drawn Secret Santa, everyone who was invited to that event sees no giver's name at all, and nobody sees the name of a giver who was invited to it, whether or not they were drawn. This holds also after someone leaves or the event is cancelled, for whatever was claimed up to its day.
2. **Given** an item with quantity 1 already claimed, **when** a second person claims it (also at the same moment), **then** exactly one claim succeeds and the other is told it is taken.
3. **Given** a claimer, **then** "My gifts" lists their claims and pledges and they can mark them bought or cancel. A gift for a connection with a birthday says by when it is needed: the next one, in red in the last seven days until it is bought. What is not bought yet comes first, the soonest first; for anyone without a date there is none, and nothing in its place.
4. **Given** the owner removes a claimed item, **then** claimers still see it in "My gifts", marked "no longer on the list".

### US5 (P2) Group gifts

1. **Given** a connection of a recipient, **when** they start a gift pool with a target amount and invited people, **then** invitees can see it and pledge. A pool may be bound to a group (required if a guest takes part, FR-015). A pool on a wishlist item takes its recipient from the item's list owner, and the organizer and every invitee must be able to read that item. A free-text pool names a recipient who is the organizer's connection, and invitees must be the organizer's connections. A pool may belong to an event; its members are still the only people who see it. Everyone invited is the organizer's connection, and a pool bound to a group has its recipient in that group. To choose, the organizer is told which of their connections can read the item.
2. **Given** a pool, **then** participants see who organizes it, the faces of up to three who are in it now, each pledge, the total and what is left; the recipient sees nothing about it anywhere. Pledges may exceed the target. An amount that the organizer has received is not changed until they take that mark back; the organizer's own they change themselves.
3. **Given** the organizer, **when** they mark a pledge as received, or set the pool to bought or cancelled, **then** participants see that state. "Bought" can be taken back, unless the recipient has deleted their account since; a cancelled pool stays cancelled. A member who loses access to the item or leaves is marked "left": they no longer see the pool, and their pledge leaves the total but stays visible to the organizer. Asked back, they start without a pledge, unless the organizer has their money.
4. **Given** a pool on a wishlist item, **then** the pool takes the whole item, other readers see "being bought together" and cannot claim it. Who is in it, and how many, is told to nobody outside it: their answer stays the same whoever joins or leaves. A pool cannot start while a claim exists. Only cancelling a pool frees the item.

### US6 (P2) Events and Secret Santa

1. **Given** a user, **when** they create an event (title, date, optional group (required if a guest takes part), optional budget, optional person it is for), **then** invited people (the organizer's connections) see it and can accept or decline; the organizer can remove a participant, and a participant who stops being a connection stays listed. Pools can be started inside an event for its person; that person never sees them.
   - The person it is for sees the event and who comes, but neither its budget nor any pool, and is never invited. It may be the organizer.
   - An event of a group is for its members only: whoever leaves the group is out of it. An event whose organizer is out of it, or deletes their account, is cancelled. When the group is deleted, its events go on without a group and without guests; a guest whom such an event is for stays named in it.
   - The kind of event, its group and its person stay as they were created; name, date and budget can change. A pool in an event is for its person, in the group of the event, and is started by someone in the event. It is for a wish on one of the person's lists that the starter can read, only one that nobody gives even in part, or for something else; those who cannot read the wish are not offered as people to invite.
2. **Given** a Secret Santa with at least 3 accepted participants, **when** the organizer draws, **then** everyone gets exactly one giftee, nobody gets themselves, and exclusions are respected. Every possible draw is as likely as any other, and nothing of an earlier draw matters. Only among more than 16 people with large excluded circles can draws be very slightly uneven.
3. **Given** a draw, **then** each participant sees only their own giftee. No screen or API response shows anyone else's pairing, the organizer included.
4. **Given** exclusions that make a draw impossible, **then** the organizer is told so and nothing changes. The same when they leave someone a single possible giftee: the organizer, who wrote them, would know that pair. In a small circle someone can still work out other pairs from their own giftee: always among three, whenever exclusions leave someone only two people to give to, and rarely among seven or more with many exclusions. That is allowed; the organizer is warned before the draw in the first two cases.

   After a draw, a change of who has accepted, or of the exclusions, asks the organizer to redraw; a redraw replaces all pairings. Until then the pairs of whoever dropped out are gone and the others keep seeing their giftee, with a word to wait. The organizer is asked to redraw after any change of exclusions, whether or not the pairs respect it, because to tell would give a pair away. Exclusions are visible to the organizer only.

5. **Given** a giftee, **then** their Santa sees the lists that the giftee has already made visible to that Santa. Being drawn grants no extra access.

### US7 (P2) Add an item from a link

1. **Given** a product link, **when** the user pastes it, **then** title, image and price are pre-filled where the page provides them, and stay editable.
2. **Given** a page that fails, blocks or is slow, **then** the user can still save the item by hand.
3. **Given** a new item, **then** an account is asked for the link alone first, and can go on by hand at any moment, also while the page is read; nothing typed is lost on the way. A guest starts with the whole form. Without a chosen list the form offers the one that an item was added to last in this browser, which is forgotten on sign-out.

### Later (not here yet)

See [#59](https://github.com/Ligred/present/issues/59). Questions to a list owner without revealing the asker, web push and email notifications, managed profiles for children and pets, uploading photos, sign-in without a password by email code, inviting by email from inside the app, native mobile apps, browser extension, any payment or affiliate feature.

### Home

Home answers "what comes next, and what do I still have to do". It shows, to someone who is in it anyway, and each person once:

1. The nearest birthday among the reader's connections when it is at most 60 days away: whose, when, how many wishes their first readable list with something on it has and how many are still free, with up to three pictures. It leads to that list.
2. "You are giving": up to six of the reader's own claims and open pools, not bought ones first and among them the soonest needed, with the day (US4.3); a wish that its owner took back says so. Bought gifts that left their list are in the past and not here.
3. The three nearest events; up to six groups; four more people, the nearest birthday first.
4. For someone who has nobody here yet: how to start (a group, then an invite to it, and a first wish). A guest without a group is told to ask for a new invite. A guest sees the same Home without anything to create groups with, and the reminder of US8.7.

## Requirements

### Access and surprise (the rules that must never break)

- **FR-001** Every read of a list, item, claim, pool or event MUST pass one shared access policy. A resource the user may not read answers `404`.
- **FR-002** No response to a list owner or pool recipient MAY contain, or change because of, claims or pledges: not in status, headers or body, for reads or writes. That includes flags, counts, totals, order, timestamps, limits (hidden removed items do not count towards any limit) and errors. A claim call by the owner is refused with a constant `403`; a pool call by the recipient gets the same `404` as a pool that does not exist. Both checks run before any claim or pledge is read.
- **FR-003** A gift pool MUST be invisible to its recipient everywhere, including lists, events, search and counts.
- **FR-007** Accepted limit: an owner who opens their own invite or share link with a second account or as a guest can see claims. Guests are marked in the member list, so this is visible to the group.
- **FR-004** Signed-out readers of a link MUST NOT receive any claim or pool state.
- **FR-005** Losing access releases the user's "reserved" claims; "bought" claims stay in the claimer's "My gifts" with title only: the title of that moment, whatever the owner writes later. Getting the access back does not bring a released claim back. A claim on something the owner removed is not released, because the access was not lost. Triggers: visibility change, a person or group removed from the audience, leaving or removal from a group, group deletion, share link reset.
- **FR-008** When a pool organizer leaves, deletes their account or loses access (the FR-005 triggers), an open pool passes to the longest-standing active member, or is cancelled if there is none. A bought pool passes on too, but stays bought. A recipient who deletes their account cancels an open pool. Access to a pool means: being in its group, if it has one, and being able to read its item; for a free-text pool, being a connection of the recipient (the organizer always) or of the organizer. An item that its owner removed closes to nobody.
- **FR-006** Invite and share tokens MUST be at least 128 random bits and revocable. Invite tokens are stored hashed. Share tokens are stored hashed for lookup and encrypted (app key) so the owner can copy the link again; "reset link" is a separate action that removes access granted through the old one. Removing a member revokes the group's active invites. Tokens travel in the URL fragment and request bodies, never in API paths, nor in the address that Google and the sign-in server lead back to.

### Accounts and groups

- **FR-010** Three ways in: Google, email with password (confirmed by code, at least 8 characters), and guest (only through a valid invite). Auth forms, registration and guest entry are protected by CAPTCHA.
- **FR-013** A guest session that belongs to no group can do nothing but accept an invite and delete itself. Every guest restriction of US8 is enforced by the API, not by the screens.
- **FR-015** An event or pool that includes a guest MUST be bound to a group, and everyone in it must be a member of that group. A guest who does not share a current group with a list owner gets no link grant and no claim state; this is checked on every read and claim. Guests are skipped when a pool passes to a new organizer (FR-008).
- **FR-017** A person's photo comes from Google or from a link they give in their profile (`https` only); without one their first letter stands for it.
- **FR-016** A birthday is optional and stored as day and month only. It is shown only to the user and their connections, never to signed-out readers or link holders who are not connections. A 29 February birthday counts as 28 February in other years.
- **FR-014** A guest with no activity for 90 days, or removed from their last group, is deleted as in FR-012.
- **FR-011** A group has exactly one owner. The owner transfers ownership before leaving, or deletes the group. Any registered member invites; an invite is seen and revoked by its creator and by the owner and admins. Admins remove members but not the owner or other admins; only the owner changes roles.
- **FR-012** A user can delete their account. Their lists and items are removed; claimers of those items keep a "My gifts" entry with the title and "no longer on the list". Their claims are released, their pledges removed, pools they are the recipient of are cancelled, pools they organize follow FR-008, events they organize are cancelled, an event for them goes on without a person, and a drawn event they took part in asks for a redraw, unless it is past. Groups they own pass to the longest-standing admin, else registered member, else are deleted (never to a guest). The auth user is deleted with a server-only key, and tokens of a deleted user are rejected (tombstone). Deleting a list behaves like deleting its items.

### Wishlists and items

- **FR-020** Prices are integers in minor units with an ISO 4217 code. No currency conversion.
- **FR-021** Limits: 50 active lists per user, 200 items per list, 30 groups per user, 100 members per group, title 120 characters, note 1000.
- **FR-022** Deleting an item (or its list) with claims or pledges hides it and keeps it for claimers and pool members.
- **FR-025** Item and image URLs allow only `http` and `https`; images load with `referrerpolicy="no-referrer"`.
- **FR-023** If the owner lowers a quantity below what is claimed, the save succeeds unchanged in wording and claimers see a warning.
- **FR-024** A claim and a gift pool cannot both be active on the same item.

### Link preview

- **FR-030** The server fetches only `http`/`https` on ports 80 and 443, refuses private, loopback, link-local and metadata addresses after DNS resolution and on every redirect (at most 3), times out after 5 s, reads at most 1 MB of HTML after decompression, connects to the validated IP address, also covers IPv4-mapped IPv6 and carrier-grade NAT ranges, returns one uniform error, and is limited to 20 requests per user per 10 minutes.

### App and quality

- **FR-040** Ukrainian and English from the first screen; no user-facing text outside the translation files.
- **FR-041** Designed for 360–430 px first; usable to 1440 px.
- **FR-042** Installable PWA; the app shell loads offline and shows an offline state; what was being typed comes back with the connection. No offline editing, and no personal data in the service worker cache; API responses send `Cache-Control: no-store` and the query cache is cleared on sign-out.
- **FR-043** WCAG 2.2 AA: contrast, keyboard, focus, names, targets of at least 44 px, reduced motion.
- **FR-044** Light and dark themes.

## Success criteria

- **SC-001** A new user creates a list with one item and shares it in under 2 minutes.
- **SC-002** An automated test calls every route (enumerated from the router) as list owner and as pool recipient, reads and writes, before and after claims and pledges, and finds identical status, headers (except date and request id) and bodies.
- **SC-003** An access matrix test covers every visibility against owner, listed person, group member, former member, connection outside the audience, guest of the group, guest of another group, stranger, link holder and signed-out visitor, and the same for pools and events.
- **SC-004** 50 parallel claims on a quantity-1 item produce exactly 1 success.
- **SC-005** Lighthouse mobile on the welcome screen and on Home: performance and accessibility at least 90.
- **SC-006** Running cost 0 USD per month at family scale (under 100 users).

## Edge cases

- Invite link opened by an existing member: opens the group, uses no invite slot.
- Removing someone from a group while they have a pledge: the pledge stays, they lose access, the organizer sees them marked "left".
- Secret Santa participant leaves after the draw: the organizer is told a redraw is needed; a redraw replaces all pairings.
- The same person reachable through several groups and the people list: shown once.
- Event in the past: read-only, grouped under "Past". It is past once its day is over everywhere on Earth. A cancelled one stays among the others until its day has gone where the reader is, marked as cancelled.
- "Past" in Giving holds finished pools and gifts that were bought and then taken off their list.
- The free database is paused: the app shows a "waking up, try again shortly" state, not a blank screen, asks again by itself and goes on where it was, with nothing typed lost. Nobody is signed out by it. A project that Supabase has paused for a week without use wakes only when its owner restores it; the daily health check keeps it from getting there.

## Decided on the way

- **Events and draws:** a draw that would tell the organizer a pair for certain is refused; a change of who takes part or of exclusions asks for a redraw and never tells whether the pairs respect it (US6).
- **Home** uses only reads that other screens have, so it can tell nobody more than they do.
- **Entry:** what was refused is said under its field, which gets the keyboard; a refused code is followed by a new one. Back from a code leads to signing in, because the form before it would send another letter at once.
- **Link preview:** a paste fills the form at once and never changes what was typed; an unclear price (`1,299`) is left empty.
- **Errors:** a refusal (4xx) is not asked again by itself.
- **Offline:** the tab bar stays live; leaving a page gives up what was typed in it, as it does online.
- **Back:** a list chosen on somebody's page takes the place of the last one in the history.
- **Group icons:** the app offers ready ones; the API takes any short text, so older icons stay.
- **Leaving:** signing out asks first, and tells a guest that it is for good.
- **Tab bar:** its glass is denser than in the design (0.92 light, 0.88 dark), so that its labels keep a contrast of 4.5.
- **Design against product:** where the canvas and this file differ, this file wins. An event's group and person stay as created, a guest has the same Home as everyone and a first tab called so, an invite never shows the faces of members, and the app's longer warnings stay.

## Assumptions

1. "For everyone" is offered as two options: all my groups, and anyone with the link.
2. Any registered member may invite people; guests may not.
3. Money is only recorded, never transferred.
4. Non-commercial, so the Vercel Hobby terms apply.
5. Interface in Ukrainian and English.
