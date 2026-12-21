# Design

Status: waiting for the owner's approval. Source of truth for UI: [tokens.css](tokens.css) and the clickable prototype in [prototype/](prototype/).

```sh
cd design/prototype && npm install && npm run dev
```

## The idea

A taken gift gets wrapped. On a guest's screen the picture is covered with the recipient's wrapping paper and tied with a white ribbon. The list owner never sees paper on their own items. The product's main rule is visible without reading a word.

## One rule for colour

The interface is ink on white. **Colour belongs to people.** Each person has one of five papers (colour plus print): tomato dots, cobalt stripes, grass checks, plum waves, teal triangles. Anything about that person takes it: avatar, cover, wrapping, the primary button on their screens, pool progress. Set `data-paper` on a container and everything inside follows. Screens about nobody in particular use ink.

## Type

Sofia Sans Extra Condensed 800 for names and titles, large. Sofia Sans for everything else. Both cover Cyrillic and are self-hosted, so the installed app works offline.

## Layout

One column, 20px gutter. Wishes are a two-column shelf of pictures, three on wide screens. Choices and details open in bottom sheets. Five places in the bar: Головна, Мої списки, Я дарую, Люди, Події. From 768px the bar becomes a left rail.

## Signing in and guests

Sign-in is Google, or email and password. Registering by email confirms with a 6-digit code. An invite link offers three ways in: Google, email, or guest with just a name. A guest's bar has two places, «Група» and «Я дарую». Guests take gifts and pledge, but see no way to create groups, events or pools, to invite, to share by link or to paste a link. Members see a guest with a dashed avatar and «гість».

## Motion

Two moments, both answers to a tap: paper closes over a gift you take, and the Secret Santa parcel opens to show your giftee. Reduced motion turns both off.

## Voice

A button says what happens: «Візьму це», «Скинутися разом», «Розгорнути». The same word follows through: «Візьму це» leads to «Ти береш це». No emoji in the interface.

## Components

| Component | Built from |
| --- | --- |
| Button, IconButton | `@ui-sdk/react/button` |
| Sheet | `@ui-sdk/react/drawer` |
| Audience choice | `radio`, `switch` |
| All / free filter | `segmented-control` |
| Pool progress | `meter` |
| Toasts | `toast` |
| GiftPicture, Avatar | own |

The pictures of items in the prototype are drawn stand-ins. The app shows the picture from the shop link.

## Not drawn yet

Group management, event creation, the Secret Santa organiser's view, "Anyone with the link" signed out, English. They reuse the same parts.
