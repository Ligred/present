import { say } from "../../toast.js";
import type { Action } from "./action-face.js";
import { Confirm } from "./confirm.js";

/** The questions of a menu's rows; each stays in place while it closes. */
export function ActionQuestions({
  actions,
  asked,
  onClosed,
  done,
}: {
  actions: Action[];
  /** The label of the row that was pressed. */
  asked: string | undefined;
  onClosed: () => void;
  done?: () => void;
}) {
  return actions.map(
    ({ icon, label, danger, question, run, said }) =>
      question && (
        <Confirm
          key={icon}
          {...question}
          calm={!danger}
          open={asked === label}
          onClosed={onClosed}
          onConfirm={async () => {
            await run();
            done?.();
            if (said) say(said);
          }}
        />
      ),
  );
}
