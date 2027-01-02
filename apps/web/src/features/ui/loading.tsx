import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { tilePhoto, tiles } from "./tiles.js";
import { Columns } from "../shell/columns.js";

const block = "block shimmer";

const some = (count: number, each: ReactNode) =>
  ["a", "b", "c", "d"].slice(0, count).map((key) => <li key={key}>{each}</li>);

const tile = (
  <>
    <span className={`${block} ${tilePhoto}`} />
    <span className={`${block} mt-2 h-4 w-4/5 rounded-pill`} />
    <span className={`${block} mt-1.5 h-4 w-2/5 rounded-pill`} />
  </>
);
const line = (
  <span className="flex min-h-16 items-center gap-3 border-b border-line py-2">
    <span className={`${block} size-14 shrink-0 rounded-button`} />
    <span className="flex-1">
      <span className={`${block} h-4 w-3/5 rounded-pill`} />
      <span className={`${block} mt-2 h-3.5 w-2/5 rounded-pill`} />
    </span>
  </span>
);
const title = (
  <span className="mb-4 flex min-h-11 items-center justify-between">
    <span className={`${block} h-8.5 w-50 rounded-field`} />
    <span className={`${block} size-11 rounded-pill`} />
  </span>
);

/** What is about to come, without anything in it. */
const shapes = {
  tiles: <ul className={tiles}>{some(4, tile)}</ul>,
  cards: (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {some(3, <span className={`${block} h-48 rounded-card`} />)}
    </ul>
  ),
  /** The same one under the other. */
  groups: (
    <ul className="space-y-4">{some(2, <span className={`${block} h-48 rounded-card`} />)}</ul>
  ),
  rows: <ul>{some(4, line)}</ul>,
  /** Rows that are cards in a window. */
  rowCards: <ul className="row-cards">{some(4, line)}</ul>,
  form: (
    <>
      <span className={`${block} mb-4 h-12 rounded-field`} />
      <span className={`${block} mb-4 h-12 rounded-field`} />
      <span className={`${block} h-12 rounded-button`} />
    </>
  ),
  wish: (
    <>
      <span className={`${block} mb-4 h-42.5 rounded-photo`} />
      <span className={`${block} mb-4 h-13.5 rounded-field`} />
      <span className={`${block} mb-4 h-13.5 w-3/5 rounded-field`} />
    </>
  ),
  home: (
    <>
      {title}
      <Columns left={<span className={`${block} h-80 rounded-card md:h-105 lg:h-155`} />}>
        <ul className="mb-6 grid grid-cols-3 gap-2.5">
          {some(3, <span className={`${block} h-37 rounded-photo`} />)}
        </ul>
        {line}
        {line}
      </Columns>
    </>
  ),
};

/** The outline of what is being read. `titled` where the name of the screen is read with it. */
export function Loading({
  shape,
  titled = false,
  label,
}: {
  shape: keyof typeof shapes;
  titled?: boolean;
  /** What is being read, where it takes long enough to say so. */
  label?: string;
}) {
  const { t } = useTranslation();

  return (
    <div role="status">
      <p className={label ? "mb-4 font-semibold text-muted" : "sr-only"}>
        {label ?? t("common.loading")}
      </p>
      <div aria-hidden="true">
        {titled && title}
        {shapes[shape]}
      </div>
    </div>
  );
}
