import { useRouter } from "@tanstack/react-router";
import { useAcceptInvite } from "../../api/groups.js";

/** Accepts the invitation and opens the group; a guest sends a name with it. */
export function useJoin(token: string) {
  const router = useRouter();
  const accept = useAcceptInvite();
  const join = (name?: string) =>
    accept.mutate(
      { token, name },
      {
        onSuccess: (group) =>
          void router.navigate({
            to: "/groups/$groupId",
            params: { groupId: group.id },
            replace: true,
          }),
      },
    );
  return { join, busy: accept.isPending, error: accept.error };
}
