import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Icon } from "./icons.js";

const tabs = [
  { to: "/", label: "nav.home", icon: "home" },
  { to: "/lists", label: "nav.lists", icon: "lists" },
  { to: "/new", label: "nav.add", icon: "add" },
  { to: "/gifting", label: "nav.gifting", icon: "gifting" },
  { to: "/people", label: "nav.people", icon: "people" },
] as const;

export function TabBar() {
  const { t } = useTranslation();

  return (
    <nav
      aria-label={t("nav.label")}
      className="fixed inset-x-0 bottom-0 border-t border-line bg-glass pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:inset-y-0 md:right-auto md:w-20 md:border-t-0 md:border-r md:pb-0 lg:w-58"
    >
      <ul className="flex justify-around md:flex-col md:justify-start md:gap-2 md:p-3">
        {tabs.map((tab) => (
          <li key={tab.to}>
            <Link
              to={tab.to}
              activeOptions={{ exact: true, includeSearch: false, includeHash: false }}
              className="flex min-h-14 min-w-16 flex-col items-center justify-center gap-0.5 rounded-button text-label text-muted aria-[current=page]:font-extrabold aria-[current=page]:text-ink md:min-w-0 lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-body"
            >
              <Icon name={tab.icon} />
              <span className="md:sr-only lg:not-sr-only">{t(tab.label)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
