import type { Me } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useIsGroupless } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { supabase } from "../../auth/supabase.js";
import { useAccountEmail } from "../../auth/use-session.js";
import { KeepAccess } from "../account/keep-access.js";
import { Leaving } from "../account/leaving.js";
import { isUpgrading } from "../account/use-upgrade.js";
import { errorClass } from "../auth/field.js";
import { Screen } from "../shell/screen.js";
import { Avatar } from "../ui/avatar.js";
import { Account } from "./account.js";
import { Install } from "./install.js";
import { Language, Theme } from "./preferences.js";
import { Setting } from "./setting.js";

export function ProfileScreen() {
  const router = useRouter();
  // a deliberate sign-out leaves no return address: that is for links opened signed out (US1.4)
  const signOut = async () => {
    // only this device, and also when the sign-in server does not answer
    await supabase.auth.signOut({ scope: "local" });
    await router.navigate({ to: "/welcome", replace: true });
  };
  const { t } = useTranslation();
  const { data: me } = useMe();
  const isGroupless = useIsGroupless();

  return (
    <Screen
      title={t("profile.title")}
      titleInBar
      back={{ to: "/" }}
      beside={
        <>
          {me && (me.isGuest || isUpgrading()) && <KeepAccess />}
          <ul>
            {/* nothing of it can be saved without a group (FR-013) */}
            {me && !isGroupless && (
              <Setting icon="profile" label={t("profile.nameAndPhoto")}>
                {(close) => <Account me={me} onSaved={close} />}
              </Setting>
            )}
            <Theme />
            <Language />
            <Install />
          </ul>
          {me && <Leaving guest={me.isGuest} onSignOut={signOut} />}
        </>
      }
    >
      {me && <WhoAmI me={me} />}
    </Screen>
  );
}

function WhoAmI({ me }: { me: Me }) {
  const { t } = useTranslation();
  const { id, displayName, avatarUrl, isGuest } = me;
  const email = useAccountEmail();
  const [broken, setBroken] = useState<string>();

  return (
    <div className="flex flex-col items-center text-center">
      <Avatar
        person={{ ...me, userId: id }}
        className="mb-3 size-21 text-heading"
        onBroken={setBroken}
      />
      {avatarUrl && avatarUrl === broken && (
        <p className={`mb-2 ${errorClass}`}>{t("profile.photoBroken")}</p>
      )}
      <p className="max-w-full text-heading font-extrabold tracking-tight break-words">
        {displayName}
      </p>
      <p className="min-h-6 max-w-full break-words text-muted">
        {isGuest ? t("profile.guest") : email}
      </p>
    </div>
  );
}
