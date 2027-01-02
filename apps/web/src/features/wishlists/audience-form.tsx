import type { Audience, NamedAudience } from "@present/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { Choice } from "../ui/choice.js";
import { Failure } from "../ui/failure.js";
import { useNamesInShort } from "../ui/names-in-short.js";
import { useGuestHint } from "../ui/people-choice.js";
import { PickField } from "../ui/pick-field.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { TickList, type TickRow } from "../ui/tick-list.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";

type Visibility = Audience["visibility"];

/** The people and groups that are named, by their ids. */
const namedIn = (audience: NamedAudience): string[] =>
  audience.visibility === "selected"
    ? [
        ...audience.groups.map((group) => group.id),
        ...audience.people.map((person) => person.userId),
      ]
    : [];

export function AudienceForm({
  initial,
  submit,
  busy,
  error,
  onSubmit,
}: {
  initial: NamedAudience;
  submit: string;
  busy: boolean;
  /** Why it could not be saved. */
  error: Error | null;
  onSubmit: (audience: Audience) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const me = useMe();
  const groups = useGroups();
  const people = usePeople();
  const guestHint = useGuestHint();
  const [visibility, setVisibility] = useState<Visibility>(initial.visibility);
  const [named, setNamed] = useState(() => namedIn(initial));
  useUnsavedFields([visibility, named.toSorted()]);
  // the API refuses a link to a guest, so it is not offered
  const offered: Visibility[] = me.data?.isGuest
    ? ["private", "selected", "connections"]
    : ["private", "selected", "connections", "link"];
  // someone named before may have left since; only who is on the screen is sent
  const isNamed = (id: string) => named.includes(id);
  const shown = {
    people: (people.data ?? []).map((person) => person.userId).filter(isNamed),
    groups: (groups.data ?? []).map((group) => group.id).filter(isNamed),
  };
  const known = groups.data && people.data;
  const nobody =
    visibility === "selected" && (!known || shown.people.length + shown.groups.length === 0);

  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(visibility === "selected" ? { visibility, ...shown } : { visibility });
      }}
    >
      <Choice
        isTitle
        legend={t("audience.question")}
        options={offered.map((value) => ({
          value,
          label: t(`audience.${value}`),
          hint: t(`audience.hint.${value}`),
        }))}
        value={visibility}
        onChange={setVisibility}
      />
      {visibility === "selected" &&
        (groups.data && people.data ? (
          <Names
            rows={[
              ...groups.data.map(({ id, emoji, name }) => ({ id, label: `${emoji} ${name}` })),
              ...people.data.map((person) => ({
                id: person.userId,
                label: person.displayName,
                face: person,
                hint: guestHint(person),
              })),
            ]}
            chosen={[...shown.groups, ...shown.people]}
            onChange={setNamed}
          />
        ) : (
          <Failure
            error={groups.error ?? people.error}
            onRetry={() => {
              void groups.refetch();
              void people.refetch();
            }}
          />
        ))}
      {/* always there, so that a screen reader hears the text appear */}
      <div role="status">
        {initial.visibility === "link" && visibility !== "link" && (
          <p className="mb-4 font-bold">{t("audience.linkEnds")}</p>
        )}
      </div>
      <SheetFooter form={formId} submit={submit} disabled={busy || nobody} error={error} />
    </form>
  );
}

/** Who exactly, when not everyone: chosen in a sheet of its own. */
function Names({
  rows,
  chosen,
  onChange,
}: {
  rows: TickRow[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const { t } = useTranslation();
  const inShort = useNamesInShort();
  if (!rows.length) return <p className="mb-4 text-muted">{t("audience.noGroups")}</p>;
  const names = rows.filter((row) => chosen.includes(row.id)).map((row) => row.label);

  return (
    <div className="mb-6">
      <PickField label={t("audience.who")} value={inShort(names)} empty={t("common.choosePeople")}>
        <p className="mb-3 text-small text-muted">{t("audience.groupsCount")}</p>
        <TickList label={t("audience.who")} rows={rows} chosen={chosen} onChange={onChange} />
      </PickField>
    </div>
  );
}
