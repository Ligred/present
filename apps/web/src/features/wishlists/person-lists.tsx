import { getRouteApi, Navigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { isRefusal } from "../../api/client.js";
import { usePeople } from "../../api/groups.js";
import { useListsOf } from "../../api/wishlists.js";
import { StartPool, usePoolRecipient } from "../pools/start-pool.js";
import { NotFound } from "../shell/not-found.js";
import { Screen } from "../shell/screen.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { EmptyList } from "./empty-list.js";
import { firstToOpen } from "./first-list.js";

const route = getRouteApi("/app/people/$userId");

/** Leads to the first of a person's lists with something on it, which links to their others. */
export function PersonLists() {
  const { t } = useTranslation();
  const { userId } = route.useParams();
  const lists = useListsOf(userId);
  const people = usePeople();
  const recipient = usePoolRecipient(userId);
  // a remembered list may have been closed since, so only a fresh answer leads anywhere
  const first =
    lists.isFetchedAfterMount && !lists.error ? firstToOpen(lists.data ?? []) : undefined;
  if (first) return <Navigate to="/lists/$listId" params={{ listId: first.id }} replace />;

  const error = lists.error ?? people.error;
  const retry = () => {
    void lists.refetch();
    void people.refetch();
  };
  // only where nothing was open before does the screen stay, and a half-written form with it
  if (error && (isRefusal(error) || lists.data?.length !== 0 || !people.data)) {
    return <Failure error={error} onRetry={retry} />;
  }
  if (!lists.isFetchedAfterMount || !people.data) return <Loading shape="tiles" titled />;
  const person = people.data.find((each) => each.userId === userId);
  if (!person) return <NotFound />;
  return (
    <Screen
      title={t("list.of", { name: person.displayName })}
      face={person}
      back={{ to: "/people" }}
    >
      <Failure error={error} onRetry={retry} />
      <EmptyList title={t("list.noneOpen")} body={t("list.noneOpenHint")}>
        {recipient && <StartPool recipient={recipient} />}
      </EmptyList>
    </Screen>
  );
}
