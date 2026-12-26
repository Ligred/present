import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { useTranslation } from "react-i18next";
import { quietButton } from "../auth/field.js";
import { dangerButton } from "./buttons.js";
import { backdrop, panel } from "./sheet.js";

/** Asks before something that cannot be taken back; the two answers read differently. */
export function Confirm({
  trigger,
  question,
  details,
  action,
  triggerLabel,
  back,
  className = dangerButton,
  onConfirm,
}: {
  trigger: string;
  question: string;
  /** What else there is to know; several sentences are too much for a title. */
  details?: string;
  action: string;
  /** Said in place of the trigger where many alike stand in one list. */
  triggerLabel?: string;
  /** The way out, where nothing would be kept. */
  back?: string;
  /** For something that destroys nothing but still asks first. */
  className?: string;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();

  return (
    <AlertDialog>
      <AlertDialogTrigger className={className} aria-label={triggerLabel}>
        {trigger}
      </AlertDialogTrigger>
      <AlertDialogBackdrop className={backdrop} />
      <AlertDialogContent className={panel}>
        <AlertDialogTitle className="mb-4 text-title font-extrabold break-words">
          {question}
        </AlertDialogTitle>
        {details && <AlertDialogDescription className="mb-4">{details}</AlertDialogDescription>}
        <AlertDialogClose className={className} onClick={onConfirm}>
          {action}
        </AlertDialogClose>
        <AlertDialogClose className={quietButton}>{back ?? t("common.keep")}</AlertDialogClose>
      </AlertDialogContent>
    </AlertDialog>
  );
}
