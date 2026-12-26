import type { Audience, GroupSummary, NamedAudience, Person } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { primaryButton } from "../auth/field.js";
import { Choice } from "../ui/choice.js";
import { Failure } from "../ui/failure.js";

type Visibility = Audience["visibility"];
interface Names {
  people: string[];
  groups: string[];
}

const namesOf = (audience: NamedAudience): Names =>
  audience.visibility === "selected"
    ? {
        people: audience.people.map((person) => person.userId),
        groups: audience.groups.map((group) => group.id),
      }
    : { people: [], groups: [] };

const toggled = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id];

export function AudienceForm({
  initial,
  submit,
  busy,
  onSubmit,
}: {
  initial: NamedAudience;
  submit: string;
  busy: boolean;
  onSubmit: (audience: Audience) => void;
}) {
  const { t } = useTranslation();
  const me = useMe();
  const groups = useGroups();
  const people = usePeople();
  const [visibility, setVisibility] = useState<Visibility>(initial.visibility);
  const [names, setNames] = useState(() => namesOf(initial));
  // the API refuses a link to a guest, so it is not offered
  const offered: Visibility[] = me.data?.isGuest
    ? ["private", "selected", "connections"]
    : ["private", "selected", "connections", "link"];
  // someone named before may have left since; only who is on the screen is sent
  const shown: Names = {
    people: (people.data ?? [])
      .map((person) => person.userId)
      .filter((id) => names.people.includes(id)),
    groups: (groups.data ?? []).map((group) => group.id).filter((id) => names.groups.includes(id)),
  };
  const known = groups.data && people.data;
  const nobody =
    visibility === "selected" && (!known || shown.people.length + shown.groups.length === 0);

  return (
    <form
      className="mb-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(visibility === "selected" ? { visibility, ...shown } : { visibility });
      }}
    >
      <Choice
        legend={t("audience.question")}
        name="visibility"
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
          <NamePicker groups={groups.data} people={people.data} names={shown} onChange={setNames} />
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
      <button type="submit" className={primaryButton} disabled={busy || nobody}>
        {submit}
      </button>
    </form>
  );
}

function NamePicker({
  groups,
  people,
  names,
  onChange,
}: {
  groups: GroupSummary[];
  people: Person[];
  names: Names;
  onChange: (names: Names) => void;
}) {
  const { t } = useTranslation();

  return (
    <fieldset className="mb-6">
      <legend className="mb-1 font-extrabold">{t("audience.who")}</legend>
      <p className="mb-2 text-small text-muted">
        {t(groups.length === 0 ? "audience.noGroups" : "audience.groupsCount")}
      </p>
      <div className="rounded-card bg-soft px-4 empty:hidden">
        {groups.map((group) => (
          <Tick
            key={group.id}
            label={`${group.emoji} ${group.name}`}
            checked={names.groups.includes(group.id)}
            onChange={() => onChange({ ...names, groups: toggled(names.groups, group.id) })}
          />
        ))}
        {people.map((person) => (
          <Tick
            key={person.userId}
            label={person.displayName}
            checked={names.people.includes(person.userId)}
            onChange={() => onChange({ ...names, people: toggled(names.people, person.userId) })}
          />
        ))}
      </div>
    </fieldset>
  );
}

function Tick({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-3">
      <span className="line-clamp-2 min-w-0 break-words">{label}</span>
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-ink"
        checked={checked}
        onChange={onChange}
      />
    </label>
  );
}
