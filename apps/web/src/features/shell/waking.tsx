import { useTranslation } from "react-i18next";
import { useWaking } from "../../api/query-client.js";
import { StatusScreen } from "./status-screen.js";

/** Shown while the free database wakes up; it goes away by itself. */
export function Waking() {
  const { t } = useTranslation();
  const { isLong } = useWaking();

  return (
    <StatusScreen title={t("waking.title")} body={t(isLong ? "waking.long" : "waking.body")} />
  );
}
