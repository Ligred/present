import {
  itemSchema,
  linkPreviewSchema,
  ownWishlistSummarySchema,
  sharedWishlistSchema,
  shareTokenSchema,
  wishlistSchema,
  wishlistSummarySchema,
  readAnswer,
  type CreateItem,
  type CreateWishlist,
} from "@present/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useChange } from "./change.js";
import { api } from "./client.js";
import { untilAwake } from "./query-client.js";

export const useMyLists = () =>
  useQuery({
    queryKey: ["wishlists"],
    queryFn: async () =>
      readAnswer(ownWishlistSummarySchema.array(), await api("GET", "wishlists")),
  });

/** The lists of one person that the caller can read. */
export const useListsOf = (userId: string) =>
  useQuery({
    queryKey: ["wishlists", userId],
    queryFn: async () =>
      readAnswer(wishlistSummarySchema.array(), await api("GET", `people/${userId}/wishlists`)),
  });

/** Nothing is asked while it is not known which list. */
export const useList = (id: string | undefined) =>
  useQuery({
    queryKey: ["wishlist", id],
    queryFn: async () => readAnswer(wishlistSchema, await api("GET", `wishlists/${id}`)),
    enabled: id !== undefined,
    retry: false,
  });

/** Opens a share link. Asked again after signing in, because the answer is then another one. */
export const useShared = (token: string, session: boolean | undefined) =>
  useQuery({
    queryKey: ["shared", token, session],
    queryFn: async () => readAnswer(sharedWishlistSchema, await api("POST", "shared", { token })),
    enabled: token !== "" && session !== undefined,
    ...untilAwake,
  });

export const useShareToken = (listId: string) =>
  useQuery({
    queryKey: ["share-token", listId],
    queryFn: async () =>
      readAnswer(shareTokenSchema, await api("GET", `wishlists/${listId}/share-link`)).token,
    // a link can have ended since it was last read, so an old one is never shown
    gcTime: 0,
  });

const createList = async (values: CreateWishlist) =>
  readAnswer(wishlistSchema, await api("POST", "wishlists", values));

export const useCreateList = () => useChange(createList);

/** Adds an item to a list, or to a new one when the person has none yet. */
export const useAddItem = () =>
  useChange(async ({ list, item }: { list: string | CreateWishlist; item: CreateItem }) => {
    const listId = typeof list === "string" ? list : (await createList(list)).id;
    readAnswer(itemSchema, await api("POST", `wishlists/${listId}/items`, item));
    return listId;
  });

/** What the page of a shop says about the product on it. Nothing is changed, so nothing is re-read. */
export const usePreviewLink = () =>
  useMutation({
    mutationFn: async (url: string) =>
      readAnswer(linkPreviewSchema, await api("POST", "link-preview", { url })),
  });
