import type { Audience, NamedAudience } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { primaryButton } from "../auth/field.js";
import { Choice } from "../ui/choice.js";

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
  const [visibility, setVisibility] = useState<Visibility>(initial.visibility);
  const [names, setNames] = useState(() => namesOf(initial));
  // the API refuses a link to a guest, so it is not offered
  const offered: Visibility[] = me.data?.isGuest
    ? ["private", "selected", "connections"]
    : ["private", "selected", "connections", "link"];
  const nobody = visibility === "selected" && !names.people.length && !names.groups.length;

  return (
    <form
      className="mb-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(visibility === "selected" ? { visibility, ...names } : { visibility });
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
      {visibility === "selected" && <NamePicker names={names} onChange={setNames} />}
      <button type="submit" className={primaryButton} disabled={busy || nobody}>
        {submit}
      </button>
    </form>
  );
}

function NamePicker({ names, onChange }: { names: Names; onChange: (names: Names) => void }) {
  const { t } = useTranslation();
  const groups = useGroups();
  const people = usePeople();
  const empty = groups.data?.length === 0;

  return (
    <fieldset className="mb-6">
      <legend className="mb-1 font-extrabold">{t("audience.who")}</legend>
      <p className="mb-2 text-small text-muted">
        {t(empty ? "audience.noGroups" : "audience.groupsCount")}
      </p>
      <div className="rounded-card bg-soft px-4 empty:hidden">
        {groups.data?.map((group) => (
          <Tick
            key={group.id}
            label={`${group.emoji} ${group.name}`}
            checked={names.groups.includes(group.id)}
            onChange={() => onChange({ ...names, groups: toggled(names.groups, group.id) })}
          />
        ))}
        {people.data?.map((person) => (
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
