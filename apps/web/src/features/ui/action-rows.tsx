import { useState } from "react";
import { say } from "../../toast.js";
import { ActionFace, actionRow, type Action, type Outside } from "./action-face.js";
import { ActionQuestions } from "./action-questions.js";

/** The rows of a menu inside a sheet, which is `done` after one of them. */
export function ActionRows({ actions, done }: { actions: (Action | Outside)[]; done: () => void }) {
  const [asked, setAsked] = useState<string>();

  return (
    <>
      {actions.map((action) =>
        "href" in action ? (
          <a
            key={action.icon}
            href={action.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${actionRow} yielding`}
          >
            <ActionFace action={action} />
          </a>
        ) : (
          <ActionRow
            key={action.icon}
            action={action}
            ask={() => setAsked(action.label)}
            done={done}
          />
        ),
      )}
      <ActionQuestions
        actions={actions.filter((action) => "run" in action)}
        asked={asked}
        onClosed={() => setAsked(undefined)}
        done={done}
      />
    </>
  );
}

function ActionRow({ action, ask, done }: { action: Action; ask: () => void; done: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const press = async () => {
    if (busy) return;
    if (action.question) return ask();
    const result = action.run();
    if (result instanceof Promise) {
      setBusy(true);
      setError(undefined);
      try {
        await result;
      } catch (reason) {
        return setError(reason);
      } finally {
        setBusy(false);
      }
    }
    done();
    if (action.said) say(action.said);
  };

  return (
    <button
      type="button"
      // not disabled meanwhile: that would take the keyboard away from it
      aria-busy={busy}
      className={`${actionRow} aria-busy:opacity-60`}
      onClick={() => void press()}
    >
      <ActionFace action={action} error={error} />
    </button>
  );
}
