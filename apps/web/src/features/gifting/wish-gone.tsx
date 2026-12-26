import { useTranslation } from "react-i18next";

/** Stays on the screen after the sheet of a wish that is no longer there has closed. */
export function WishGone({ shown }: { shown: boolean }) {
  const { t } = useTranslation();
  return shown ? (
    <p role="alert" className="my-3 font-bold text-hot">
      {t("claim.gone")}
    </p>
  ) : null;
}
