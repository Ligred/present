import {
  eventSchema,
  eventSummarySchema,
  gifteeSchema,
  readAnswer,
  type CreateEvent,
} from "@present/contracts";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { say } from "../toast.js";
import { useChange } from "./change.js";
import { api } from "./client.js";

export const useEvents = () =>
  useQuery({
    queryKey: ["events"],
    queryFn: async () => readAnswer(eventSummarySchema.array(), await api("GET", "events")),
  });

export const useEvent = (id: string) =>
  useQuery({
    queryKey: ["event", id],
    queryFn: async () => readAnswer(eventSchema, await api("GET", `events/${id}`)),
    retry: false,
  });

/** Whom the caller gives to: asked only while the card is open, and forgotten when it closes. */
export const useGiftee = (eventId: string) =>
  useQuery({
    queryKey: ["giftee", eventId],
    queryFn: async () => readAnswer(gifteeSchema, await api("GET", `events/${eventId}/my-giftee`)),
    gcTime: 0,
  });

/** Opens the new event instead of the form, so going back does not lead to it. */
export function useCreateEvent() {
  const router = useRouter();
  return useChange(
    async (values: CreateEvent) => readAnswer(eventSchema, await api("POST", "events", values)),
    (_, { id }) => {
      void router.navigate({ to: "/events/$eventId", params: { eventId: id }, replace: true });
      say("created");
    },
  );
}
