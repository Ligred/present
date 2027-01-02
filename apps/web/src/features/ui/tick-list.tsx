import { useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../auth/field.js";
import { Tick } from "./tick.js";

export interface TickRow extends Pick<ComponentProps<typeof Tick>, "label" | "hint" | "face"> {
  id: string;
}

/** With more rows than this, one is looked for by its name. */
const seenAtOnce = 10;

const toggled = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id];

/** The rows whose name has the text in it, in any case. */
export const named = (rows: TickRow[], text: string) => {
  const part = text.trim().toLocaleLowerCase();
  return rows.filter((row) => row.label.toLocaleLowerCase().includes(part));
};

/** Rows of which any number can be chosen. */
export function TickList({
  label,
  rows,
  chosen,
  onChange,
}: {
  label: string;
  rows: TickRow[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const isLong = rows.length > seenAtOnce;
  const shown = isLong ? named(rows, text) : rows;

  return (
    <>
      {isLong && (
        <div className="mb-3">
          <Field
            label={t("common.find")}
            type="search"
            required={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
            // it only looks: the form around it is not sent
            onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
          />
        </div>
      )}
      {/* as high as before, so the field does not move under a finger while it is typed in */}
      <div
        role="group"
        aria-label={label}
        className={`flex flex-col gap-2 ${isLong ? "min-h-[50dvh]" : ""}`}
      >
        {shown.map(({ id, ...row }) => (
          <Tick
            key={id}
            {...row}
            checked={chosen.includes(id)}
            onChange={() => onChange(toggled(chosen, id))}
          />
        ))}
        <p role="status" className="text-muted">
          {shown.length === 0 && t("common.notFound")}
        </p>
      </div>
    </>
  );
}
