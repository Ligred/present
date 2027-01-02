import { MenuTrigger } from "@ui-sdk/react/menu";
import { Link } from "@tanstack/react-router";
import { Fragment, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCreate } from "../create/use-create.js";
import type { Action } from "../ui/action-face.js";
import { DropMenu } from "../ui/action-menu.js";
import { ActionRows } from "../ui/action-rows.js";
import { Sheet } from "../ui/sheet.js";
import { useWide } from "../ui/use-wide.js";
import { Icon } from "./icons.js";
import { productName } from "./use-page.js";

const tabs = [
  { to: "/", label: "nav.home", icon: "home" },
  { to: "/lists", label: "nav.lists", icon: "lists" },
  { to: "/gifting", label: "nav.gifting", icon: "gifting" },
  { to: "/people", label: "nav.people", icon: "people" },
] as const;

/** A guest makes only wishes and lists, on the screen of the lists; the rest leads on from Home. */
const guestTabs = [
  { to: "/", label: "nav.home", icon: "home" },
  { to: "/gifting", label: "nav.guestGifting", icon: "gifting" },
  { to: "/lists", label: "nav.guestLists", icon: "lists" },
] as const;

const roundButton =
  "flex size-13.5 items-center justify-center rounded-pill bg-ink text-bg shadow-fab *:transition-transform *:duration-250 *:ease-sheet active:*:rotate-90 disabled:opacity-40";
const railButton =
  "mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-button bg-ink font-extrabold text-bg hover:bg-ink/85 disabled:opacity-40";

/** A bar at the bottom of a phone; from 768 px on a rail of icons, and in a window one with words. */
export function TabBar({ isCovered, isGuest }: { isCovered: boolean; isGuest: boolean }) {
  const { t } = useTranslation();
  const { actions, forms } = useCreate();
  const [open, setOpen] = useState(false);
  const label = t("add.title");

  return (
    <>
      <nav
        aria-label={t("nav.label")}
        className="fixed inset-x-0 bottom-0 border-t border-line bg-glass pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur-xl md:top-0 md:right-auto md:w-[calc(5rem+env(safe-area-inset-left))] md:overflow-y-auto md:border-t-0 md:bg-bg md:shadow-[1px_0_var(--line)] md:pr-0 md:backdrop-blur-none lg:w-[calc(14.5rem+env(safe-area-inset-left))]"
      >
        <p className="pt-6 text-center text-title font-extrabold tracking-tight max-md:hidden lg:px-7 lg:text-start">
          <span aria-hidden="true" className="lg:hidden">
            {productName[0]}
          </span>
          <span className="max-lg:hidden">{productName}</span>
        </p>
        <ul className="flex items-center justify-around px-1.5 py-2 md:flex-col md:items-stretch md:gap-1 md:px-3 md:py-4 lg:px-4">
          {(isGuest ? guestTabs : tabs).map((tab, index) => (
            <Fragment key={tab.to}>
              {/* in the middle of the bar, at the end of the rail: the keyboard goes as the eye does */}
              {!isGuest && index === tabs.length / 2 && (
                <li className="md:hidden">
                  <button
                    type="button"
                    aria-label={label}
                    aria-haspopup="dialog"
                    className={roundButton}
                    // nothing can be made without an answer from the server
                    disabled={isCovered}
                    onClick={() => setOpen(true)}
                  >
                    <Icon name="add" />
                  </button>
                </li>
              )}
              <li>
                <Link
                  to={tab.to}
                  activeOptions={{ exact: true, includeSearch: false, includeHash: false }}
                  className="flex min-h-12 min-w-16 flex-col items-center justify-center gap-0.5 rounded-field text-label text-muted aria-[current=page]:font-extrabold aria-[current=page]:text-ink md:min-w-0 md:hover:bg-soft md:aria-[current=page]:bg-soft lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-body"
                >
                  <Icon name={tab.icon} />
                  <span className="md:sr-only lg:not-sr-only">{t(tab.label)}</span>
                </Link>
              </li>
            </Fragment>
          ))}
          {!isGuest && (
            <li className="max-md:hidden">
              <RailButton actions={actions} disabled={isCovered} onPress={() => setOpen(true)}>
                <Icon name="add" />
                <span className="max-lg:sr-only">{label}</span>
              </RailButton>
            </li>
          )}
        </ul>
      </nav>
      {/* hidden and not taken away, like the page, so a half-written wish is still there afterwards */}
      <div hidden={isCovered}>
        <Sheet open={open} onClosed={() => setOpen(false)} title={label}>
          {(close) => <ActionRows actions={actions} done={close} />}
        </Sheet>
        {forms}
      </div>
    </>
  );
}

/** In a window the things to make come in a menu beside the rail, otherwise in a sheet. */
function RailButton({
  actions,
  disabled,
  onPress,
  children,
}: {
  actions: Action[];
  disabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const wide = useWide();
  if (!wide) {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        className={railButton}
        disabled={disabled}
        onClick={onPress}
      >
        {children}
      </button>
    );
  }

  return (
    // 16 px from the button to the edge of the rail, and 16 more
    <DropMenu actions={actions} side="right" align="start" sideOffset={32}>
      <MenuTrigger className={railButton} disabled={disabled}>
        {children}
      </MenuTrigger>
    </DropMenu>
  );
}
