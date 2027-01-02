import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { primaryButton } from "../auth/field.js";
import { Failure } from "./failure.js";

/** The place under what scrolls in a sheet. */
export const SheetFoot = createContext<HTMLElement | null>(null);

function Foot({ children }: { children: ReactNode }) {
  const foot = useContext(SheetFoot);

  return (
    foot &&
    createPortal(
      <div data-sheet-footer className="px-(--gutter) pt-3 pb-(--sheet-end)">
        {children}
      </div>,
      foot,
    )
  );
}

/** The way back from a choice that was made in a sheet of its own; the choice is kept already. */
export function SheetDone({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();

  return (
    <Foot>
      <button type="button" className={primaryButton} onClick={onDone}>
        {t("common.done")}
      </button>
    </Foot>
  );
}

/**
 * The main button of a long form in a sheet. It stands outside of what scrolls, so a keyboard
 * that takes half of the screen hides neither it nor the field that is being filled in.
 */
export function SheetFooter({
  form,
  submit,
  disabled,
  error,
  children,
}: {
  /** The id of the form that the button sends. */
  form: string;
  submit: string;
  disabled: boolean;
  /** Why it could not be sent. */
  error: Error | null;
  children?: ReactNode;
}) {
  return (
    <Foot>
      <Failure error={error} />
      <button type="submit" form={form} className={primaryButton} disabled={disabled}>
        {submit}
      </button>
      {children}
    </Foot>
  );
}
