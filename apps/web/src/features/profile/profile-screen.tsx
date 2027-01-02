import type { Me } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useIsGroupless } from "../../api/groups.js";
import { useMe, useUpdateMe } from "../../api/me.js";
import { readSession, supabase } from "../../auth/supabase.js";
import { setLocale } from "../../i18n/index.js";
import { localeNames, resolveLocale } from "../../i18n/locale.js";
import { setTheme, storedTheme, themes } from "../../theme.js";
import { KeepAccess } from "../account/keep-access.js";
import { isUpgrading } from "../account/use-upgrade.js";
import { Leaving } from "../account/leaving.js";
import { Screen } from "../shell/screen.js";
import { Account } from "./account.js";
import { Choice } from "../ui/choice.js";
import { Install } from "./install.js";

const themeLabels = {
  system: "profile.themeSystem",
  light: "profile.themeLight",
  dark: "profile.themeDark",
} as const;

export function ProfileScreen() {
  const router = useRouter();
  // a deliberate sign-out leaves no return address: that is for links opened signed out (US1.4)
  const signOut = async () => {
    // only this device, and also when the sign-in server does not answer
    await supabase.auth.signOut({ scope: "local" });
    await router.navigate({ to: "/welcome", replace: true });
  };
  const { t, i18n } = useTranslation();
  const [theme, setChosenTheme] = useState(storedTheme);
  const { data: me } = useMe();
  const isGroupless = useIsGroupless();
  const update = useUpdateMe();

  return (
    <Screen
      title={t("profile.title")}
      face={me && { ...me, userId: me.id }}
      back={{ to: "/" }}
      beside={
        <>
          {me && (me.isGuest || isUpgrading()) && <KeepAccess />}
          {/* nothing of it can be saved without a group (FR-013) */}
          {me && !isGroupless && <Account key={me.id} me={me} />}
          <Choice
            legend={t("profile.theme")}
            name="theme"
            value={theme}
            options={themes.map((value) => ({ value, label: t(themeLabels[value]) }))}
            onChange={(value) => {
              setTheme(value);
              setChosenTheme(value);
            }}
          />
          <Choice
            legend={t("profile.language")}
            name="language"
            value={resolveLocale(i18n.language, navigator.language)}
            options={(["uk", "en"] as const).map((value) => ({ value, label: localeNames[value] }))}
            onChange={(value) => {
              void setLocale(value);
              update.mutate({ locale: value });
            }}
          />
          <Install />
          {me && <Leaving guest={me.isGuest} onSignOut={() => void signOut()} />}
        </>
      }
    >
      {me && <WhoAmI me={me} />}
    </Screen>
  );
}

function WhoAmI({ me: { displayName, isGuest } }: { me: Me }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState<string>();
  useEffect(() => {
    void readSession().then((session) =>
      setEmail(session && session !== "asleep" ? session.user.email : undefined),
    );
  }, [isGuest]);

  return (
    <>
      <p className="text-lead font-extrabold break-words">{displayName}</p>
      <p className="min-h-6 break-words text-muted">{isGuest ? t("group.guest") : email}</p>
    </>
  );
}
