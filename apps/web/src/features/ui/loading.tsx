import { useTranslation } from "react-i18next";

export function Loading() {
  const { t } = useTranslation();

  return (
    <div role="status">
      <span className="sr-only">{t("common.loading")}</span>
      <div aria-hidden="true" className="grid animate-pulse grid-cols-2 gap-3 md:grid-cols-3">
        {["a", "b", "c", "d"].map((block) => (
          <div key={block} className="aspect-square rounded-photo bg-soft" />
        ))}
      </div>
    </div>
  );
}
