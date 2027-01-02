import { useTranslation } from "react-i18next";
import { Screen } from "../shell/screen.js";
import { ActionRows } from "../ui/action-rows.js";
import { useCreate } from "./use-create.js";

const stay = () => undefined;

/** The sheet "Create" as a page, for who opens its address. */
export function CreateScreen() {
  const { t } = useTranslation();
  const { actions, forms } = useCreate();

  return (
    <Screen title={t("add.title")}>
      <ActionRows actions={actions} done={stay} />
      {forms}
    </Screen>
  );
}
