import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { returnPath } from "./auth/return-path.js";
import { hasSession } from "./auth/supabase.js";
import { GuestNotice } from "./features/account/guest-notice.js";
import { AuthScreen } from "./features/auth/auth-screen.js";
import { GroupScreen } from "./features/groups/group-screen.js";
import { PeopleScreen } from "./features/groups/people-screen.js";
import { InviteScreen } from "./features/invite/invite-screen.js";
import { ProfileScreen } from "./features/profile/profile-screen.js";
import { Icon } from "./features/shell/icons.js";
import { NotFound } from "./features/shell/not-found.js";
import { Screen } from "./features/shell/screen.js";
import { Shell } from "./features/shell/shell.js";

const rootRoute = createRootRoute({ component: Outlet, notFoundComponent: NotFound });

const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/welcome",
  validateSearch: (search: Record<string, unknown>): { return?: string } =>
    typeof search.return === "string" ? { return: search.return } : {},
  beforeLoad: async ({ search }) => {
    if (await hasSession()) throw redirect({ href: returnPath(search.return) });
  },
  component: Welcome,
});

function Welcome() {
  const router = useRouter();
  const search = welcomeRoute.useSearch();
  return <AuthScreen onSignedIn={() => router.history.replace(returnPath(search.return))} />;
}

/** Everything inside needs a session; the API checks it again on every request. */
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ location }) => {
    if (await hasSession()) return;
    const back = returnPath(location.href);
    throw redirect({ to: "/welcome", search: back === "/" ? {} : { return: back } });
  },
  component: Shell,
});

// Empty screens until their features arrive (phases 2 to 5).
function Placeholder({ section }: { section: "lists" | "add" | "gifting" }) {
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
      <GuestNotice />
      <p className="text-muted">{t("home.empty")}</p>
    </Screen>
  );
}

const page = <Path extends string>(path: Path, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => appRoute, path, component });

const appRoutes = appRoute.addChildren([
  page("/", Home),
  page("/lists", () => <Placeholder section="lists" />),
  page("/new", () => <Placeholder section="add" />),
  page("/gifting", () => <Placeholder section="gifting" />),
  page("/people", PeopleScreen),
  page("/groups/$groupId", GroupScreen),
  page("/profile", ProfileScreen),
  // any other address stays inside the shell, so it keeps the tab bar and the offline state
  page("/$", NotFound),
]);
// open to everyone: a visitor sees which group invites them before signing in
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invite",
  component: InviteScreen,
});

const routeTree = rootRoute.addChildren([welcomeRoute, inviteRoute, appRoutes]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
