import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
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
  action,
  className = dangerButton,
  onConfirm,
}: {
  trigger: string;
  question: string;
  action: string;
  /** For something that destroys nothing but still asks first. */
  className?: string;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();

  return (
    <AlertDialog>
      <AlertDialogTrigger className={className}>{trigger}</AlertDialogTrigger>
      <AlertDialogBackdrop className={backdrop} />
      <AlertDialogContent className={panel}>
        <AlertDialogTitle className="mb-4 text-title font-extrabold break-words">
          {question}
        </AlertDialogTitle>
        <AlertDialogClose className={className} onClick={onConfirm}>
          {action}
        </AlertDialogClose>
        <AlertDialogClose className={quietButton}>{t("common.keep")}</AlertDialogClose>
      </AlertDialogContent>
    </AlertDialog>
  );
}
