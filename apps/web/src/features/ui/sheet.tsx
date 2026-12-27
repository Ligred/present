import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useIsAsleep } from "../../api/query-client.js";
import { quietButton } from "../auth/field.js";
import { useOnline } from "../shell/use-online.js";

export const backdrop = "fixed inset-0 bg-black/40";
// a bottom sheet on a phone, a centred window on a wide screen
export const panel =
  "fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-bg p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-ink lg:inset-0 lg:m-auto lg:h-fit lg:w-125 lg:rounded-3xl";

export function Sheet({
  trigger,
  triggerLabel,
  className,
  title,
  onClosed,
  children,
}: {
  trigger: ReactNode;
  triggerLabel?: string;
  className: string;
  title: string;
  /** For a sheet with several steps, to start from the first one next time. */
  onClosed?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // hidden behind the word on the connection, it must not take a tap there for a wish to close it
  const online = useOnline();
  const asleep = useIsAsleep();
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) onClosed?.();
  };

  return (
    <Dialog open={open} onOpenChange={change} dismissible={online && !asleep}>
      <DialogTrigger className={className} aria-label={triggerLabel}>
        {trigger}
      </DialogTrigger>
      <DialogBackdrop className={backdrop} />
      <DialogContent className={panel}>
        <DialogTitle className="mb-4 text-heading font-extrabold tracking-tight break-words">
          {title}
        </DialogTitle>
        {children(() => change(false))}
        <DialogClose className={quietButton}>{t("common.close")}</DialogClose>
      </DialogContent>
    </Dialog>
  );
}
