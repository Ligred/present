# Design

Status: waiting for the owner's approval (T004e). Source of truth for UI. Tokens: [tokens.css](tokens.css). Screens: the `screens/` folder (static sources of the design canvas).

Wishlists for family and friends that keep the surprise. Phone first, Ukrainian and English.

Design canvas and design system are kept as claude.ai artifacts; this folder is the copy that code follows.

## Voice
Plain and warm. Sentence case. A button says what happens: «Візьму це», «Скинутися», «Провести жеребкування». The same word follows through: «Візьму це» leads to «Ти береш це». Never joke about money or about who forgot whom. Errors say what happened and what to do.

## The gift tag
The one memorable shape: a marigold (`tag`) label with a clipped left corner and a punched hole, hanging on an item that someone has taken. **It never appears on the owner's own screens.** `tag` is used for nothing else.

## Colour
`paper` behind, `surface` for rows and sheets, `ink` for text, `ribbon` for the one primary action on a screen and the active tab. `spruce` means done. Both themes use the same names.

## Type
Unbounded for screen titles and section headings only. Golos Text for everything else. Both cover Cyrillic.

## Layout
One column, 16px gutter, left aligned. Items are rows divided by `line`, not separate cards. Bottom bar with five places: Головна, Люди, Додати, Події, Я. Touch targets at least 44px. Sheets rise from the bottom for choices. From 900px wide the bar becomes a left rail and lists get a second column for details.

## Shape
`radius-s` inputs and thumbnails, `radius-m` grouped surfaces, `radius-pill` buttons and chips. No shadows except under a sheet.

## Icons
Outline, 24px grid, 1.75px stroke, rounded ends. Icon-only buttons have a label for screen readers.

## Motion
One moment: the tag swings once into place when you take an item. Off when reduced motion is set.

## Components and ui-sdk

| Component | Built from | States |
| --- | --- | --- |
| Button (primary, secondary, quiet) | ui-sdk Button | default, pressed, focus, disabled, busy |
| GiftTag | own, static | taken, bought together |
| ItemRow | own | free, taken, yours, bought, removed |
| TabBar | links | active |
| Audience sheet | ui-sdk Drawer, Radio, Checkbox | |
| Fields | ui-sdk Field, Input, Textarea, Number input | error, disabled |
| Pool progress | ui-sdk Meter | |
| Toasts | ui-sdk Toast | |

## Screen states
Loading shows row skeletons after 300 ms. Empty screens say what to do next and hold the primary action. Errors offer a retry. Offline and database waking up show a banner and keep the last view.
