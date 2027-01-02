import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useMatches,
  useRouter,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { returnPath } from "./auth/return-path.js";
import { hasSession, readSession } from "./auth/supabase.js";
import { AuthScreen } from "./features/auth/auth-screen.js";
import { loadPending, savePending } from "./features/auth/flow.js";
import { comeBack, isFromGoogle } from "./features/auth/google.js";
import { EventScreen } from "./features/events/event-screen.js";
import { EventsScreen } from "./features/events/events-screen.js";
import { NewEvent } from "./features/events/new-event.js";
import { GiftsScreen } from "./features/gifting/gifts-screen.js";
import { GroupScreen } from "./features/groups/group-screen.js";
import { PeopleScreen } from "./features/groups/people-screen.js";
import { HomeScreen } from "./features/home/home-screen.js";
import { InviteScreen } from "./features/invite/invite-screen.js";
import { PoolScreen } from "./features/pools/pool-screen.js";
import { ProfileScreen } from "./features/profile/profile-screen.js";
import { moving } from "./features/shell/moving.js";
import { NotFound } from "./features/shell/not-found.js";
import { OpenPage } from "./features/shell/offline.js";
import { Shell } from "./features/shell/shell.js";
import { usePage } from "./features/shell/use-page.js";
import { Loading } from "./features/ui/loading.js";
import { CreateScreen } from "./features/create/create-screen.js";
import { ListScreen } from "./features/wishlists/list-screen.js";
import { ListsScreen } from "./features/wishlists/lists-screen.js";
import { PersonLists } from "./features/wishlists/person-lists.js";
import { SharedScreen } from "./features/wishlists/shared-screen.js";

const rootRoute = createRootRoute({
  beforeLoad: async ({ location }) => {
    if (isFromGoogle(location)) throw redirect({ ...(await comeBack(location)), replace: true });
    // the code of a sign-in that was finished elsewhere, as in another tab, is not asked for any
    // more; a guest may still be waiting for one
    if (loadPending().step === "welcome") return;
    const session = await readSession();
    if (session && session !== "asleep" && !session.user.is_anonymous) savePending("welcome", "");
  },
  // for what keeps every screen waiting, such as the answer of Google
  pendingComponent: () => (
    <main className="mx-auto max-w-sm p-6">
      <Loading shape="form" titled />
    </main>
  ),
  component: Outlet,
  notFoundComponent: () => <NotFound />,
});

/** Names the tab for a page outside the shell, which has a heading of its own. */
const named = (title: "auth.title" | "join.title" | "shared.title", Page: () => React.ReactNode) =>
  function Named() {
    usePage(useTranslation().t(title));
    return <Page />;
  };

const openRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "open",
  component: OpenPage,
});

const welcomeRoute = createRoute({
  getParentRoute: () => openRoute,
  path: "/welcome",
  validateSearch: (search: Record<string, unknown>): { return?: string } =>
    typeof search.return === "string" ? { return: search.return } : {},
  beforeLoad: async ({ search }) => {
    if (await hasSession()) throw redirect({ href: returnPath(search.return) });
  },
  component: named("auth.title", Welcome),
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
    const session = await readSession();
    if (session) {
      return { isAnonymous: session !== "asleep" && session.user.is_anonymous === true };
    }
    const back = returnPath(location.href);
    throw redirect({ to: "/welcome", search: back === "/" ? {} : { return: back } });
  },
  component: App,
});

/** What a guest in no group can still open: both say themselves what is left there. */
const openWithoutGroup = ["/", "/profile"];

function App() {
  const path = useMatches({ select: (matches) => matches.at(-1)?.fullPath ?? "/" });
  const { isAnonymous } = appRoute.useRouteContext();
  return <Shell needsGroup={!openWithoutGroup.includes(path)} isAnonymous={isAnonymous} />;
}

const page = <Path extends string>(path: Path, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => appRoute, path, component: moving(component) });

const giftingRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/gifting",
  validateSearch: ({ tab }: Record<string, unknown>): { tab?: "together" | "past" } =>
    tab === "together" || tab === "past" ? { tab } : {},
  component: moving(GiftsScreen),
});

const eventsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/events",
  validateSearch: ({ tab }: Record<string, unknown>): { tab?: "past" } =>
    tab === "past" ? { tab } : {},
  component: moving(EventsScreen),
});

/** `card`: the organizer's own giftee, a step of its own beside the screen where they draw. */
const eventRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/events/$eventId",
  validateSearch: ({ view }: Record<string, unknown>): { view?: "card" } =>
    view === "card" ? { view } : {},
  component: moving(EventScreen),
});

const appRoutes = appRoute.addChildren([
  page("/", HomeScreen),
  page("/lists", ListsScreen),
  page("/lists/$listId", ListScreen),
  page("/new", CreateScreen),
  giftingRoute,
  page("/pools/$poolId", PoolScreen),
  eventsRoute,
  page("/events/new", NewEvent),
  eventRoute,
  page("/people", PeopleScreen),
  page("/people/$userId", PersonLists),
  page("/groups/$groupId", GroupScreen),
  page("/profile", ProfileScreen),
  // any other address stays inside the shell, so it keeps the tab bar and the offline state
  page("/$", () => <NotFound />),
]);
// open to everyone: a visitor sees which group invites them before signing in
const inviteRoute = createRoute({
  getParentRoute: () => openRoute,
  path: "/invite",
  component: named("join.title", InviteScreen),
});

// open to everyone too: a share link is read signed out
const sharedRoute = createRoute({
  getParentRoute: () => openRoute,
  path: "/shared",
  component: named("shared.title", SharedScreen),
});

const routeTree = rootRoute.addChildren([
  openRoute.addChildren([welcomeRoute, inviteRoute, sharedRoute]),
  appRoutes,
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
