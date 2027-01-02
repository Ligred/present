import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { linkButton } from "../ui/buttons.js";
import { StatusScreen } from "./status-screen.js";

export function NotFound({ body }: { body?: string }) {
  const { t } = useTranslation();

  return (
    <StatusScreen icon="search" title={t("notFound.title")} body={body ?? t("notFound.body")}>
      <Link to="/" className={linkButton}>
        {t("notFound.home")}
      </Link>
    </StatusScreen>
  );
}
