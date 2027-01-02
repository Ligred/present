import { useContext, useId, type ReactNode, type Ref } from "react";
import { fieldClass } from "../auth/field.js";
import { Icon } from "../shell/icons.js";
import { SheetDone } from "./sheet-footer.js";
import { Above, OverPage, Sheet } from "./sheet.js";

/** A field of a form whose value is chosen in a sheet of its own, which leads back to the form. */
export function PickField({
  label,
  value,
  empty,
  error,
  buttonRef,
  children,
}: {
  label: string;
  value: string;
  /** What to do here, said while there is no value. */
  empty: string;
  error?: string | undefined;
  buttonRef?: Ref<HTMLButtonElement>;
  /** What stands in the sheet. A choice is kept at once, so every way out of it is the same. */
  children: ReactNode;
}) {
  const errorId = useId();
  const inPage = useContext(OverPage);
  // on a page it also has to leave the form, or Enter on one of its rows would send that
  const above = useContext(Above) ?? inPage ?? document.body;

  return (
    // one thing for the space between fields, whatever a sheet puts here while it is open
    <div className={error && "animate-shake"}>
      <Above value={above}>
        <Sheet
          triggerRef={buttonRef}
          describedBy={error && errorId}
          className={`${fieldClass} flex items-center gap-3 py-2 text-left ${error ? "border-2! border-hot!" : ""}`}
          title={label}
          trigger={
            <>
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-caption font-bold text-muted">{label}</span>
                <span className={`line-clamp-2 ${value ? "font-bold" : ""}`}>{value || empty}</span>
              </span>
              <Icon name="down" />
            </>
          }
        >
          {(close) => (
            <>
              {children}
              <SheetDone onDone={close} />
            </>
          )}
        </Sheet>
      </Above>
      {error && (
        <p id={errorId} className="mt-1 text-small font-bold text-hot">
          {error}
        </p>
      )}
    </div>
  );
}
