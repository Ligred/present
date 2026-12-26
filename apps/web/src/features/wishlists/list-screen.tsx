import { getRouteApi } from "@tanstack/react-router";
import { ApiError } from "../../api/client.js";
import { useList } from "../../api/wishlists.js";
import { NotFound } from "../shell/not-found.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { OwnList } from "./own-list.js";
import { ReaderList } from "./reader-list.js";

const route = getRouteApi("/app/lists/$listId");

export function ListScreen() {
  const { listId } = route.useParams();
  const list = useList(listId);
  // a list that was closed to the reader while it was open is gone, not shown from memory
  if (list.error instanceof ApiError && list.error.status === 404) return <NotFound />;
  if (!list.data) return list.error ? <Failure error={list.error} /> : <Loading />;
  return list.data.role === "owner" ? (
    <OwnList key={listId} list={list.data} />
  ) : (
    <ReaderList key={listId} list={list.data} />
  );
}
