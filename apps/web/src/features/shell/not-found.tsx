import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Screen } from "./screen.js";

export function NotFound() {
  const { t } = useTranslation();

  return (
    <Screen title={t("notFound.title")}>
      <p className="mb-4 text-muted">{t("notFound.body")}</p>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center rounded-button bg-ink px-5 font-bold text-bg"
      >
        {t("notFound.home")}
      </Link>
    </Screen>
  );
}
