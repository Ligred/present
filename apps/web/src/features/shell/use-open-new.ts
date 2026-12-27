import { useRouter, type NavigateOptions } from "@tanstack/react-router";

/** Opens what was just made. The menu of things to make is not something to come back to. */
export function useOpenNew() {
  const router = useRouter();
  return (to: NavigateOptions) =>
    void router.navigate({ ...to, replace: router.state.location.pathname === "/new" });
}
