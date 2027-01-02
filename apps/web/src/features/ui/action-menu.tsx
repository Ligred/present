import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { useState } from "react";
import { useTranslation } from "react-i18next";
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
  if (wide) return <DropMenu label={label} actions={actions} />;

  return (
    <Sheet trigger={<Icon name="more" />} triggerLabel={label} className={iconButton} title={label}>
      {(close) => <ActionRows actions={actions} done={close} />}
    </Sheet>
  );
}

function DropMenu({ label, actions }: { label: string; actions: Action[] }) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState<string>();

  return (
    <>
      <Menu pendingAnnouncement={t("common.loading")}>
        <MenuTrigger aria-label={label} className={iconButton}>
          <Icon name="more" />
        </MenuTrigger>
        <MenuContent
          align="end"
          sideOffset={8}
          className="raised max-h-(--available-height) w-85 overflow-y-auto rounded-card border border-line p-3 shadow-window outline-none"
        >
          {actions.map((action) => (
            <MenuItem
              key={action.icon}
              label={action.label}
              destructive={action.danger}
              className={`${actionRow} cursor-pointer px-2 aria-busy:opacity-60 data-highlighted:bg-soft`}
              onSelect={() => (action.question ? setAsked(action.label) : action.run())}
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
