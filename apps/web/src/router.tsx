import { createRootRoute, createRoute, createRouter, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ProfileScreen } from "./features/profile/profile-screen.js";
import { Icon } from "./features/shell/icons.js";
import { NotFound } from "./features/shell/not-found.js";
import { Screen } from "./features/shell/screen.js";
import { Shell } from "./features/shell/shell.js";

const rootRoute = createRootRoute({ component: Shell, notFoundComponent: NotFound });

// Empty screens until their features arrive (phases 2 to 5).
function Placeholder({ section }: { section: "lists" | "add" | "gifting" | "people" }) {
  const { t } = useTranslation();
  return (
    <Screen title={t(`${section}.title`)}>
      <p className="text-muted">{t(`${section}.empty`)}</p>
    </Screen>
  );
}

function Home() {
  const { t } = useTranslation();
  return (
    <Screen
      title={t("home.title")}
      action={
        <Link
          to="/profile"
          aria-label={t("nav.profile")}
          className="flex size-11 items-center justify-center rounded-pill bg-soft"
        >
          <Icon name="profile" />
        </Link>
      }
    >
      <p className="text-muted">{t("home.empty")}</p>
    </Screen>
  );
}

const page = <Path extends string>(path: Path, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

const routeTree = rootRoute.addChildren([
  page("/", Home),
  page("/lists", () => <Placeholder section="lists" />),
  page("/new", () => <Placeholder section="add" />),
  page("/gifting", () => <Placeholder section="gifting" />),
  page("/people", () => <Placeholder section="people" />),
  page("/profile", ProfileScreen),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
