import { getRouteApi, Navigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { useListsOf } from "../../api/wishlists.js";
import { StartPool, usePoolRecipient } from "../pools/start-pool.js";
import { NotFound } from "../shell/not-found.js";
import { Screen } from "../shell/screen.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { EmptyList } from "./empty-list.js";

const route = getRouteApi("/app/people/$userId");

/** Leads to a person's first readable list, which links to their others. */
export function PersonLists() {
  const { t } = useTranslation();
  const { userId } = route.useParams();
  const lists = useListsOf(userId);
  const people = usePeople();
  const recipient = usePoolRecipient(userId);
  // a remembered list may have been closed since, so only a fresh answer leads anywhere
  const first = lists.isFetchedAfterMount && !lists.error ? lists.data?.[0] : undefined;
  if (first) return <Navigate to="/lists/$listId" params={{ listId: first.id }} replace />;

  const error = lists.error ?? people.error;
  if (error) {
    const retry = () => {
      void lists.refetch();
      void people.refetch();
    };
    return <Failure error={error} onRetry={retry} />;
  }
  if (!lists.isFetchedAfterMount || !people.data) return <Loading />;
  const person = people.data.find((each) => each.userId === userId);
  if (!person) return <NotFound />;
  return (
    <Screen title={t("list.of", { name: person.displayName })} back={{ to: "/people" }}>
      <EmptyList title={t("list.noneOpen")} body={t("list.noneOpenHint")}>
        {recipient && <StartPool recipient={recipient} />}
      </EmptyList>
    </Screen>
  );
}
