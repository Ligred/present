import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client.js";
import { supabase } from "../../auth/supabase.js";
import { Field } from "../auth/field.js";
import { wideSoftButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { forgetGuest } from "./merge.js";

/** Signing out and deleting the account; neither happens before it is asked about. */
export function Leaving({ guest, onSignOut }: { guest: boolean; onSignOut: () => Promise<void> }) {
  const { t } = useTranslation();

  return (
    <div className="mt-6 space-y-2">
      <Confirm
        trigger={t("profile.signOut")}
        className={wideSoftButton}
        title={t(guest ? "account.signOutGuest.title" : "profile.signOutQuestion")}
        body={t(guest ? "account.signOutGuest.body" : "profile.signOutHint")}
        action={t("profile.signOut")}
        calm={!guest}
        onConfirm={() => {
          forgetGuest();
          return onSignOut();
        }}
      />
      <Sheet
        trigger={t("account.delete")}
        className={`${wideSoftButton} text-hot`}
        title={t("account.deleteQuestion")}
      >
        {() => <DeleteForm />}
      </Sheet>
    </div>
  );
}

function DeleteForm() {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useQueryClient();
  const [typed, setTyped] = useState("");
  const word = t("account.deleteWord");
  const remove = useMutation({
    mutationFn: () => api("DELETE", "me"),
    onSuccess: async () => {
      await supabase.auth.signOut({ scope: "local" });
      await router.navigate({ to: "/welcome", replace: true });
      client.clear();
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        remove.mutate();
      }}
    >
      <p>{t("account.deleteWarning")}</p>
      <Field
        label={t("account.deleteConfirm", { word })}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <Failure error={remove.error} />
      <button
        type="submit"
        className="min-h-12 w-full rounded-button bg-hot px-5 font-extrabold text-bg disabled:opacity-60"
        disabled={typed.trim().toLowerCase() !== word || remove.isPending}
      >
        {t("account.deleteFinal")}
      </button>
    </form>
  );
}
