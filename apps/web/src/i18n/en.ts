import type { Translation } from "./uk.js";

export const en: Translation = {
  nav: {
    label: "Main menu",
    home: "Home",
    lists: "Lists",
    add: "Add",
    gifting: "Giving",
    people: "People",
    profile: "Profile",
  },
  home: { title: "Home", empty: "Wishes of the people close to you will show up here." },
  lists: { title: "Lists", empty: "Your wishlists will live here." },
  add: { title: "Add", empty: "Soon you will add a wish or a list from here." },
  gifting: { title: "I am giving", empty: "What you decide to give will show up here." },
  people: { title: "People", empty: "Your groups and the people in them will be here." },
  profile: {
    title: "Profile",
    theme: "Theme",
    themeSystem: "Same as system",
    themeLight: "Light",
    themeDark: "Dark",
    language: "Language",
    install: "Install the app",
    installIos: "To install, open Share and choose “Add to Home Screen”.",
  },
  offline: {
    title: "No connection",
    body: "Check your internet. Everything comes back as soon as you are online.",
  },
  notFound: { title: "Nothing here", body: "This page does not exist.", home: "Go home" },
};
