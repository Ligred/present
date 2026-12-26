import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { linkButton } from "../ui/buttons.js";
import { Screen } from "./screen.js";

export function NotFound({ body }: { body?: string }) {
  const { t } = useTranslation();

  return (
    <Screen title={t("notFound.title")}>
      <p className="mb-4 text-muted">{body ?? t("notFound.body")}</p>
      <Link to="/" className={linkButton}>
        {t("notFound.home")}
      </Link>
    </Screen>
  );
}
