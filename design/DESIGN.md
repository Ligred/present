# Design

Status: the owner chose this direction on 2026-12-22. Source of truth: [tokens.css](tokens.css), this guide, the owner's design system «present — дизайн-система» (same tokens, with component previews) and the screens on the owner's design canvas «present — екрани».

## The idea

The gifts are the interface. Screens are white (or near-black), buttons are ink, and nearly all colour comes from the photos of the wishes. Pictures are large; chrome recedes.

## Colour

| Token | Use |
| --- | --- |
| `bg`, `soft`, `line` | ground, fills and tiles, hairlines |
| `ink`, `muted` | text; primary buttons are `ink` with `bg` text |
| `ok`, `ok-text` | «Даруєш ти», bought, pool progress |
| `hot` | days left, destructive actions |

Badges and controls laid over a photo stay white with dark text in both themes. Each person's avatar has its own colour; it never spreads to the rest of the screen. Secret Santa is the one screen with a full colour ground (`#7a1f2b`).

## Type

Manrope, self-hosted so the installed app works offline. Weights 500 to 800. Screen titles are 2rem, 800, tight tracking. Prices are 800.

## Layout

One column, 16 to 20px gutter, two-column masonry for wishes. Details and choices open in bottom sheets. The bar is frosted: Головна, Списки, add, Дарую, Люди. Touch targets are at least 44px.

## Screens

| Screen | What matters |
| --- | --- |
| Home | the nearest occasion as a large photo collage, then what you are giving, then your people |
| A person's list | who sees it, the surprise promise, filters, photo tiles with state badges |
| Gift sheet | photo, price, shop link, the wisher's note, one primary action |
| Group gift | progress, amount chips, one button; money never moves through the app |
| My list | audience control; never shows claims |
| People and groups | group cards with their members' wishes, then everyone once |
| Group | members with role, guests marked «гість», invite link sheet |
| Invite | Google, email, or guest with a name |
| New event | Secret Santa or an occasion for one person |
| Draw (organiser) | answers and exclusions; never any pairing |
| Secret Santa | your giftee only, hidden until tapped |

## States on a wish

Free: plain tile. Yours: green ring and «Даруєш ти». Taken by someone else: grey photo and «Вже дарують». Group gift: member faces and «Разом».

## Motion

Sheets slide up, a confirmed choice pops once, pool progress fills. All of it stops under reduced motion.

## Voice

A button says what happens: «Подарую це», «Додати 500 ₴», «Провести жеребкування». Confirmations say what stays secret. No emoji in the interface.

## Components

| Component | Built from |
| --- | --- |
| Button, IconButton | `@ui-sdk/react/button` |
| Sheet | `@ui-sdk/react/drawer` |
| Audience and event type | `radio` |
| List filter | `segmented-control` |
| Pool progress | `meter` |
| Toasts | `toast` |
| WishTile, PersonRow, AvatarStack | own |

## Not drawn yet

Email sign-in and code, events list, «Мої подарунки», empty, loading and error states, desktop widths, English.
