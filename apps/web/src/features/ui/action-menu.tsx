import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { say } from "../../toast.js";
import { Icon } from "../shell/icons.js";
import { ActionFace, actionRow, type Action } from "./action-face.js";
import { ActionQuestions } from "./action-questions.js";
import { ActionRows } from "./action-rows.js";
import { iconButton } from "./buttons.js";
import { Sheet } from "./sheet.js";
import { useWide } from "./use-wide.js";

/** What can be done with something, behind "…": a sheet on a phone, a menu on a wide screen. */
export function ActionMenu({ label, actions }: { label: string; actions: Action[] }) {
  const wide = useWide();
  if (wide) {
    return (
      <DropMenu actions={actions} align="end" sideOffset={8}>
        <MenuTrigger aria-label={label} className={iconButton}>
          <Icon name="more" />
        </MenuTrigger>
      </DropMenu>
    );
  }

  return (
    <Sheet trigger={<Icon name="more" />} triggerLabel={label} className={iconButton} title={label}>
      {(close) => <ActionRows actions={actions} done={close} />}
    </Sheet>
  );
}

/** A menu waits for what an action returns, and closes at once where that is nothing. */
const runNow = ({ run, said }: Action) =>
  said ? Promise.resolve(run()).then(() => say(said)) : run();

/** A menu beside its button. */
export function DropMenu({
  actions,
  children,
  ...place
}: {
  actions: Action[];
  /** The button, a `MenuTrigger`. */
  children: ReactNode;
} & Pick<ComponentProps<typeof MenuContent>, "side" | "align" | "sideOffset">) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState<string>();

  return (
    <>
      <Menu pendingAnnouncement={t("common.loading")}>
        {children}
        <MenuContent
          {...place}
          className="raised popping origin-(--transform-origin) max-h-(--available-height) w-85 overflow-y-auto rounded-card border border-line p-3 shadow-window outline-none"
        >
          {actions.map((action) => (
            <MenuItem
              key={action.icon}
              label={action.label}
              destructive={action.danger}
              className={`${actionRow} cursor-pointer px-2 aria-busy:opacity-60 data-highlighted:bg-soft`}
              onSelect={() => (action.question ? setAsked(action.label) : runNow(action))}
            >
              {({ error }) => <ActionFace action={action} error={error} />}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <ActionQuestions actions={actions} asked={asked} onClosed={() => setAsked(undefined)} />
    </>
  );
}
