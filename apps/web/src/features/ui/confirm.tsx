import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSilence } from "../../toast.js";
import { primaryButton } from "../auth/field.js";
import { dangerButton } from "./buttons.js";
import { Failure } from "./failure.js";
import { fadingScrim } from "./scrim.js";

/** What is asked: one question, then what follows from a yes. */
export interface Question {
  title: string;
  body?: string | undefined;
  /** The yes, which says what happens. */
  action: string;
  /** The way out, where "cancel" would be taken for the action or something is to be kept. */
  back?: string;
  /** For something that destroys nothing but still asks first. */
  calm?: boolean;
}

// side by side while both fit, one under the other when one does not
const answer =
  "min-h-12.5 min-w-fit flex-[1_1_calc(50%-0.25rem)] rounded-button px-3 font-extrabold aria-disabled:opacity-60";

/**
 * Asks before something that cannot be taken back. When `onConfirm` gives a promise, the
 * question stays until it is done, and says itself what went wrong.
 */
export function Confirm({
  trigger,
  triggerLabel,
  className = dangerButton,
  open: opened,
  onClosed,
  title,
  body,
  action,
  back,
  calm = false,
  onConfirm,
}: Question & {
  /** The button that asks; without one, `open` does. */
  trigger?: ReactNode;
  /** Said in place of the trigger where many alike stand in one list. */
  triggerLabel?: string;
  className?: string;
  open?: boolean;
  onClosed?: () => void;
  onConfirm: () => unknown;
}) {
  const { t } = useTranslation();
  const [pressed, setPressed] = useState(false);
  const open = opened ?? pressed;
  useSilence(open);
  const change = (next: boolean) => {
    setPressed(next);
    if (!next) onClosed?.();
  };

  return (
    <AlertDialog open={open} onOpenChange={change} pendingAnnouncement={t("common.loading")}>
      {trigger && (
        <AlertDialogTrigger className={className} aria-label={triggerLabel}>
          {trigger}
        </AlertDialogTrigger>
      )}
      <Panel title={title} body={body}>
        <AlertDialogClose
          action={() => onConfirm()}
          render={(props, { error }) => (
            <div>
              <Failure error={error instanceof Error ? error : null} />
              <div className="flex flex-wrap gap-2 pt-1">
                <AlertDialogClose className={`${answer} bg-soft`}>
                  {back ?? t("common.cancel")}
                </AlertDialogClose>
                <button {...props} className={`${answer} text-bg ${calm ? "bg-ink" : "bg-hot"}`}>
                  {action}
                </button>
              </div>
            </div>
          )}
        />
      </Panel>
    </AlertDialog>
  );
}

/** Says why something cannot be done, when there is nothing to choose. */
export function Notice({
  open,
  onClosed,
  title,
  body,
  seen,
}: {
  open: boolean;
  onClosed: () => void;
  title: string;
  body: string;
  /** The one way out of it. */
  seen: string;
}) {
  useSilence(open);

  return (
    <AlertDialog open={open} onOpenChange={(next) => next || onClosed()}>
      <Panel title={title} body={body}>
        <AlertDialogClose className={primaryButton}>{seen}</AlertDialogClose>
      </Panel>
    </AlertDialog>
  );
}

function Panel({
  title,
  body,
  children,
}: {
  title: string;
  body: string | undefined;
  children: ReactNode;
}) {
  return (
    <>
      <AlertDialogBackdrop className={fadingScrim} />
      <AlertDialogContent className="raised popping fixed inset-0 m-auto h-fit max-h-[calc(100dvh-3rem)] w-[calc(100%-3rem)] max-w-105 space-y-3 overflow-y-auto rounded-card p-5 pt-6">
        <AlertDialogTitle className="text-sheet font-extrabold tracking-tight break-words">
          {title}
        </AlertDialogTitle>
        {body && (
          <AlertDialogDescription className="text-small font-semibold break-words text-muted">
            {body}
          </AlertDialogDescription>
        )}
        {children}
      </AlertDialogContent>
    </>
  );
}
