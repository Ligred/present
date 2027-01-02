import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client.js";
import { supabase } from "../../auth/supabase.js";
import { Field, primaryButton, quietButton } from "../auth/field.js";
import { dangerButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { forgetGuest } from "./merge.js";

/** Signing out and deleting the account. */
export function Leaving({ guest, onSignOut }: { guest: boolean; onSignOut: () => void }) {
  const { t } = useTranslation();
  const signOut = () => {
    forgetGuest();
    onSignOut();
  };

  return (
    <>
      {guest ? (
        // a guest cannot come back, so this asks first
        <Confirm
          trigger={t("profile.signOut")}
          title={t("account.signOutGuest.title")}
          body={t("account.signOutGuest.body")}
          action={t("profile.signOut")}
          onConfirm={signOut}
        />
      ) : (
        <button type="button" className={quietButton} onClick={signOut}>
          {t("profile.signOut")}
        </button>
      )}
      <Sheet trigger={t("account.delete")} className={dangerButton} title={t("account.delete")}>
        {() => <DeleteForm />}
      </Sheet>
    </>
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
        className={primaryButton}
        disabled={typed.trim().toLowerCase() !== word || remove.isPending}
      >
        {t("account.deleteFinal")}
      </button>
    </form>
  );
}
