import { useTranslation } from "react-i18next";
import { useWaking } from "../../api/query-client.js";
import { Screen } from "./screen.js";

/** Shown while the free database wakes up; it goes away by itself. */
export function Waking() {
  const { t } = useTranslation();
  const { isLong } = useWaking();

  return (
    <Screen title={t("waking.title")}>
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="size-8 shrink-0 animate-spin rounded-pill border-4 border-soft border-t-ink"
        />
        <p role="status" className="text-muted">
          {t(isLong ? "waking.long" : "waking.body")}
        </p>
      </div>
    </Screen>
  );
}
