export const uk = {
  nav: {
    label: "Головне меню",
    home: "Головна",
    lists: "Списки",
    add: "Додати",
    gifting: "Дарую",
    people: "Люди",
    profile: "Профіль",
  },
  home: { title: "Головна", empty: "Тут з’являться бажання близьких людей." },
  lists: { title: "Списки", empty: "Тут будуть твої списки бажань." },
  add: { title: "Додати", empty: "Скоро звідси можна буде додати бажання чи список." },
  gifting: { title: "Я дарую", empty: "Тут буде те, що ти вирішиш подарувати." },
  people: { title: "Люди", empty: "Тут будуть твої групи та люди в них." },
  profile: {
    title: "Профіль",
    theme: "Тема",
    themeSystem: "Як у системі",
    themeLight: "Світла",
    themeDark: "Темна",
    language: "Мова",
    install: "Встановити застосунок",
    installIos: "Щоб встановити, відкрий «Поділитися» і вибери «На початковий екран».",
  },
  offline: {
    title: "Немає зв’язку",
    body: "Перевір інтернет. Усе повернеться, щойно з’явиться мережа.",
  },
  notFound: { title: "Нічого немає", body: "Такої сторінки не існує.", home: "На головну" },
};

export type Translation = typeof uk;
