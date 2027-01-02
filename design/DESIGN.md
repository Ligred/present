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

Badges and controls laid over a photo stay white with dark text in both themes. Each person's avatar has its own colour; it never spreads to the rest of the screen. Secret Santa is the one screen with a full colour ground (`#7a1f2b`, the same in both themes, while the bar and whatever opens over it keep the theme): it is the screen of whoever takes part in a drawn event. Its organizer draws on a white one and goes from there to their own card.

The nine gifts of the entry screens ([apps/web/public/gifts](../apps/web/public/gifts)) are this project's own drawings; nothing in them comes from elsewhere.

## Type

Manrope, self-hosted so the installed app works offline. Weights 500 to 800. Screen titles are 2rem, 800, tight tracking. Prices are 800.

## Layout

One column, 16 to 20px gutter, two-column masonry for wishes, tall and short photos by turns, read left to right. Details and choices open in bottom sheets. The bar is frosted: Головна, Списки, a round button that opens “Створити”, Дарую, Люди. Touch targets are at least 44px.

## States on a wish

Free: plain tile. Yours: green ring and «Даруєш ти». Taken by someone else: grey photo and «Вже дарують». How a wish stands is at the top left of its photo, «Дуже хоче» at the bottom left. Group gift: member faces and «Разом».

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


Email sign-in and code, events list, «Мої подарунки», empty, loading and error states, desktop widths, English.

## Motion

Motion answers an action and shows what changed. Curves: `ease` cubic-bezier(.2,.8,.2,1) for movement, `spring` cubic-bezier(.34,1.45,.5,1) for confirmations.

| What | Animation | Time |
| --- | --- | --- |
| Go deeper | screen slides in from the right with a fade | 340ms ease |
| Back | slides in from the left | 340ms ease |
| Tab change | cross-fade; active icon hops | 280ms; 450ms spring |
| Lists and grids | items rise 18px, 40 to 70ms apart | 420ms ease |
| Bottom sheet | slides up over the scrim; closes downward | 380ms; 220ms |
| Wish photo in a sheet | settles from 114% | 700ms ease |
| Dialog | scales in from 70% | 280ms spring |
| Toast | drops from the top, or rises in the corner of a wide screen; leaves after 2.4s | 450ms spring |
| Press | any button shrinks to 96% | 180ms spring |
| Badge, status, chosen row | pops | 300 to 400ms spring |
| Switch | knob springs across | 280ms |
| Pool progress | bar fills | 900ms ease |
| Claim a gift | confetti once | 1.5s |
| Secret Santa card | breathes while closed, flips open | 3s loop; 700ms spring |
| Photo collages | slow drift to 109% | 14s loop |
| Loading | shimmer; spinner when the server wakes | 1.3s loop |
| Form error | field shakes | 400ms |

With reduced motion, everything appears in place with no animation.

The animations are tokens in [tokens.css](tokens.css). Rows rise when they are first shown, never after they are read again. The closed Secret Santa card is one button and breathes as a whole.

## Desktop

From 1024px the same screens are laid out for a wide window. Every screen, sheet, dialog, toast and state has a desktop frame on the canvas.

| Phone | Desktop |
| --- | --- |
| Frosted tab bar | Left rail, 232px, with a “Створити” button |
| Bottom sheet with a form | Centred window, 500px; the wish form puts the photo beside the fields |
| Wish sheet | Window 880 by 540: photo left, details right |
| Action sheet | Menu in the top right corner, without dimming |
| Create sheet | Menu beside the rail |
| Dialog | Centred, 420px |
| Toast | Bottom right |
| Two-column wish grid | Four columns |
| Entry screens | Photo mosaic on the left, form on the right |
| Group, pool, event, profile | Two columns |

Hover, only where there is a pointer: rows and pick rows tint `soft`, cards lift 4px, a tile’s photo grows to 105%, buttons brighten.

## Behaviour

- Sheets, windows and dialogs take focus when they open, keep Tab inside, close on Esc and give focus back to the button that opened them. On Android the system Back button closes them too.
- Safe area: the tab bar, sheets and toasts add `env(safe-area-inset-*)`; full height is `100dvh`.
- Toasts sit under the header on a phone, so Back and the menu stay free.
- A wish without a photo shows the `soft` placeholder with a gift icon and the name, in the tile, the wish window and list covers; a pool says “Без фото” there, because its name stands right under it.
- Names of wishes, people and groups are cut after two lines.
- Text never declines a person's name and never assumes gender: “Список: Оля”, “Отримувач: Андрій”, “Гроші передано”, “Поза збором”.
- In a confirm dialog the two buttons say different things: “Залишити” beside “Відкликати”, “Скасувати подію” or “Скасувати збір”.
- A destructive button that needs a typed word stays disabled until the word matches.
- A hero photo moves once, for 5 seconds. Nothing loops except loading indicators and the Santa card.
- Group emoji are the one exception to “no emoji”: the group owner picks one as its sign.

## Who sees what

- A link reader (signed in, no shared group) sees that one list only: no other lists, pools, giver names or birthday, and the only action is “Подарую це”. After signing in from a link they land back on it.
- “Поділитися” on a list that is not public asks “Зробити список доступним за посиланням?” first.
- A guest has three tabs, Home, “Я дарую” and “Мої списки”, and the same Home as everyone; people, each of their groups and events are reached from it. They never meet a control that the server would refuse.
- Someone not invited to a pool sees “Купують разом”, with no faces and no sums.
- A person’s or group’s “⋯” opens the menu of exactly that person or group. An admin cannot change roles.

## More behaviour

- Long sheets keep the main button in an opaque footer; nothing scrolls under it.
- No toast while a sheet or dialog is open; the sheet itself shows the new state.
- A photo that fails to load shows the same placeholder as a wish without a photo.
- The date picker moves between months; past days and past months are off.
- An event’s type is fixed after it is created.
- Empty states do not animate.
- Text fields, code cells and select rows have a visible 1px edge in both themes.
- A wish without a photo shows the placeholder mark in its tile and its name once, in the caption.
- One’s own birthday has no “Ти береш участь?” question, only the guest answers.
- Opening a sheet or dialog moves focus into it; closing returns focus to the button that opened it.

## Flows
- A picker (group, person, people, list, date, share link) opened from a form returns to that form on Done, Esc and close, and the form shows what was chosen.
- Tapping a day in the calendar only selects it. Nothing is saved or toasted before the form is submitted.
- Birthday is two selects, day and month. "Прибрати дату" clears them and keeps the sheet open.
- Every list, wish, gift and pool opens its own screen. A menu or "Скинутися разом" acts on the item it was opened from.
- A guest sees the pools and birthday events of their group, can pledge, leave a pool and answer invitations. A guest gets no create or admin controls.
- The birthday person is never a participant or invitee of their own birthday event.
- Signing in or registering from a shared link or an invitation returns there, by email or Google.
- An event, pool or member list of a group shows only members of that group.
- Removing one row inside a sheet, such as a draw exclusion, keeps the sheet open.
- The recipient of a pool is never among its participants or invitees.

## Widths

| Width | Layout |
| --- | --- |
| up to 767 | Phone, tab bar |
| 768 to 1023 | 80px icon rail, one column, three-column wish grid |
| 1024 to 1439 | 232px rail, content up to 1000px (720px for one column), two columns, four-column grid |
| 1440 and wider | Grids of wishes up to 1320px, six columns; the rest as before |

In two columns the object, its status and the main action go left (sticky), people go right.

## UI SDK

| Design | Component |
| --- | --- |
| Bottom sheet | `drawer` |
| Centred window | `dialog` |
| Confirm dialog | `alert-dialog` |
| Action list | `menu` |
| Toast | `toast` |
| Pool progress | `meter` |
| Chip row | `segmented-control` |
| Single choice row | `radio` |
| Multiple choice row | `checkbox` |
| Switch | `switch` |
| Quantity | `number-input` |
| Email code | `otp-input`, `autocomplete="one-time-code"` |
| Event date | `calendar` in a sheet |

## Screen inventory

Every frame on the design canvas «present — екрани»; each has a phone and a desktop version. Tablet (768–1023) and 1600px samples are on the desktop pages.

- **Прототип** (2): Увесь застосунок, клікай у Play; Шлях гостя за запрошенням
- **Вхід і запрошення** (19): Старт; Вхід поштою; Вхід: помилка; Реєстрація; Код із листа; Код не підійшов; Забув пароль; Новий пароль; Запрошення в групу; Гість: ім’я; Запрошення не діє; Список за посиланням; Потрібен акаунт; Такий акаунт уже є; Запрошення: вже увійшов; Запрошення: вже в групі; Код введено; Вхід і повернення до списку; Вхід і повернення до запрошення
- **Головна і події** (49): Головна; Головна: порожня; Головна: завантаження; Головна гостя; Події; Подій немає; Нова подія; День народження; Минула подія; Santa: до жеребкування; Santa: картка; Жеребкування; Треба перекинути; Жеребкування неможливе; Santa: відкрита картка; Жеребкування проведено; Кнопка «+»; Вибір групи; Для кого; Кого кличемо; Дії з подією; Учасник; Винятки; Нова пара; Провести жеребкування?; Перекинути?; Скасувати подію?; Прибрати учасника?; Моя подія; Змінити подію; Подія: минула дата; Подію скасовано; Santa: замало людей; Santa: немає списків; Календар; Дії учасника; Вийти з жеребкування?; Календар: січень; Свято: Андрій; Свято: Мама; Змінити свято; Гість: свято; Змінити свято: Андрій; Змінити свято: Мама; Дії зі святом; Кого кличемо: без Андрія; Дії зі святом: Андрій; Дії зі святом: Мама; Кого кличемо: Друзі з універу
- **Списки і бажання** (75): Мої списки; Списків немає; Мій список; Порожній мій список; Список подруги; Список очима гостя; Чужий порожній список; Фільтр «Вільні»; Новий список; Назва й опис; Хто бачить; Вибрані люди; Посилання; Дії зі списком; Нове бажання; Читаємо посилання; Перевір і додай; Посилання не прочиталось; Редагувати бажання; Дії з бажанням; Бажання; Кілька штук; Ти вже даруєш; Вже дарують; Подарунок разом; Дії з чужим списком; Інші списки; Щойно взяв; Внесок додано; Видалити бажання?; Видалити список?; Скинути посилання?; Купують разом; Щойно взяв інший; Досягнуто ліміту; Гість: нове бажання; Гість: хто бачить; Гість: бажання; Новий список готовий; Бачать вибрані; Бачать за посиланням; Чужий список за посиланням; Список мами; У який список; Новий список: хто бачить; Дарує з ім’ям; Бажання без фото; Гість: дії зі списком; Гість: вибрані люди; Фото не завантажилось; Порожній список Ірини; Відкрити за посиланням?; Бажання: книжка; Бажання Мами: свічка; Бажання Мами: плед; Бажання Мами: чашка; За посиланням: бажання; За посиланням: кілька штук; За посиланням: вже даруєш; За посиланням: книжка; Гість: фільтр «Разом»; Гість: новий список; Список: Для кухні; Гість: Для кухні; Список: Андрій; Список гостя порожній; Мій список: Для дому; Бажання: Дошка з дуба; Бажання: Ніж шефа; Бажання Андрія; Гість: уже дарують; Дії: Для дому; Назва: Для дому; Хто бачить: Для дому; За посиланням: свічка вже зайнята
- **Я дарую і збори** (32): Я дарую; Мої збори; Минулі; Нічого не взято; Збір: учасник; Збір: організатор; Дії з подарунком; Прибрано зі списку; Мій внесок; Почати збір; Дії зі збором; Не будеш дарувати?; Вийти зі збору?; Скасувати збір?; Збір: куплено; Збір скасовано; Збір без фото; Зібрати не зі списку; Гість: я дарую; Гість: нічого не взято; Новий збір: Навушники Sony WH-1000XM4; Гість: збір; Дії: Ароматична свічка; Дії: Кросівки Nike; Дії: Чашка ручної роботи; Кого кличемо: збір для Мами; Змінити суму збору; Покликати ще: збір для Ірини; Дії зі збором: для Мами; Дії зі збором: для Андрія; Дії зі збором: для Ірини; Гість: вийти зі збору?
- **Люди й групи** (31): Люди; Груп немає; Група: власник; Група: учасник; Нова група; Запросити; Налаштування групи; Меню учасника; Назва й значок; Дії з людиною; Роль; Передати власність; Скасувати запрошення?; Прибрати людину?; Вийти з групи?; Видалити групу?; Передати групу?; Група: адмін; Дії: Оля; Дії: Андрій; Дії: гість; Роль: Оля; Роль: Андрій; Адмін: дії з людиною; Адмін: дії з гостем; Меню групи для адміна; Прибрати: Оля?; Прибрати: Андрій?; Прибрати гостя?; Щойно створена група; Запросити: Друзі з універу
- **Профіль і системні** (24): Профіль; Профіль гостя; Нічого немає; Немає зв’язку; Сервер прокидається; Ім’я та фото; Тема; Мова; Встановити; Встановити на iPhone; Зберегти доступ; Вийти?; Видалити акаунт?; Вийти з гостя?; Ім’я та фото: без дати; Видалення: слово введено; English: welcome; English: home; English: list; English: gifts; English: neweventf; English: wish; Гість: ім’я та фото; Усі тости
- **Темна тема** (9): Головна, темна; Список, темна; Бажання, темна; Мій список, темна; Люди, темна; Я дарую, темна; Створити, темна; Secret Santa, темна; Старт, темна
