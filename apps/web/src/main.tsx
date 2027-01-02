// first: the schemas are made while the other modules load
import "@present/contracts/no-eval";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createQueryClient } from "./api/query-client.js";
import { supabase } from "./auth/supabase.js";
import { forgetUpgrade } from "./features/account/use-upgrade.js";
import { forgetLastList } from "./features/wishlists/last-list.js";
import { Toasts } from "./features/ui/toasts.js";
import { initI18n } from "./i18n/index.js";
import { router } from "./router.js";
import "./styles.css";
import { applyTheme, followSystemTheme, storedTheme } from "./theme.js";
import { toaster } from "./toast.js";
import { keepUpToDate, mayTakeOver } from "./update.js";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root element");

applyTheme(storedTheme());
followSystemTheme();
await initI18n();

const queryClient = createQueryClient();
let userId: string | undefined;
supabase.auth.onAuthStateChange((event, session) => {
  // another tab may have moved the guest into an account, and that one is not being upgraded
  if (userId && session && session.user.id !== userId) forgetUpgrade();
  userId = session?.user.id;
  if (event !== "SIGNED_OUT") return;
  // nothing of the previous person stays (FR-042)
  forgetUpgrade();
  forgetLastList();
  queryClient.clear();
  void router.invalidate();
});

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toasts />
    </QueryClientProvider>
  </StrictMode>,
);

async function startUpdates() {
  const worker = navigator.serviceWorker;
  const found = (selector: string) => document.querySelectorAll(selector).length;
  const takeOver = keepUpToDate(await worker.register("/sw.js"), worker, () =>
    mayTakeOver({
      forms: found("form"),
      // ui-sdk marks with this whatever it has opened
      open: found("[data-open]"),
      // moving a guest into an account is done by a query
      changes: queryClient.isMutating() + queryClient.isFetching({ queryKey: ["merge"] }),
      toasts: toaster.toasts().length,
    }),
  );
  router.subscribe("onResolved", takeOver);
  // one that was being read has gone
  toaster.subscribe(takeOver);
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // after the page, so that the app is not slower for it
  // where the browser keeps no workers, as in some private windows, it just works online only
  const start = () => void startUpdates().catch(() => undefined);
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start);
}
