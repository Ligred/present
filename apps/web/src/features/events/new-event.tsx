import type { CreateEvent, Me, Person } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateEvent } from "../../api/events.js";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { secretSanta } from "../../i18n/locale.js";
import { primaryButton } from "../auth/field.js";
import { NotFound } from "../shell/not-found.js";
import { Columns } from "../shell/columns.js";
import { Screen } from "../shell/screen.js";
import { Choice } from "../ui/choice.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { PeopleChoice, shownAmong } from "../ui/people-choice.js";
import { Select } from "../ui/select.js";
import { BudgetField, EventFields, useEventFields } from "./event-fields.js";

type Type = CreateEvent["type"];

/** What it is, when, among whom and for whom (US6.1). A guest cannot start one (US8.4). */
export function NewEvent() {
  const { t } = useTranslation();
  const me = useMe();
  if (me.data?.isGuest) return <NotFound />;

  return (
    <Screen title={t("event.new")} width="columns" back={{ to: "/events", search: {} }}>
      <Failure error={me.error} onRetry={() => void me.refetch()} />
      {me.data ? <NewEventForm me={me.data} /> : me.isPending && <Loading />}
    </Screen>
  );
}

/** The people of a group, or everyone registered: guests only come with their group (FR-015). */
const among = (people: Person[] | undefined, groupId: string | null) =>
  people?.filter((person) =>
    groupId ? person.groups.some((group) => group.id === groupId) : !person.isGuest,
  );

/** Which group, whom it is for, and who is asked; each choice narrows the next. */
function useEventPeople(type: Type) {
  const groups = useGroups();
  const people = usePeople();
  const [group, setGroup] = useState<string>();
  const [person, setPerson] = useState("");
  const [ticked, setTicked] = useState<string[]>();
  const groupId = (group ?? groups.data?.[0]?.id) || null;
  const known = among(people.data, groupId);
  // someone chosen in another group is not carried over
  const honoreeId = type === "occasion" ? person : "";
  const candidates = known?.filter((each) => each.userId !== honoreeId);
  const everyone = groupId ? (candidates ?? []).map((each) => each.userId) : [];
  return {
    groups,
    people,
    groupId,
    known,
    honoreeId,
    setPerson,
    setGroup: (id: string) => {
      setGroup(id);
      setPerson("");
      setTicked(undefined);
    },
    choice: {
      candidates,
      error: people.error,
      retry: () => void people.refetch(),
      chosen: shownAmong(ticked ?? everyone, candidates),
      onChange: setTicked,
    },
  };
}

function NewEventForm({ me }: { me: Me }) {
  const { t } = useTranslation();
  const [type, setType] = useState<Type>("secret_santa");
  const fields = useEventFields();
  const who = useEventPeople(type);
  const create = useCreateEvent();
  const { groupId, honoreeId, choice } = who;
  const santa = type === "secret_santa";

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        fields.submit((values) => {
          const rest = { ...values, groupId, people: choice.chosen };
          create.mutate(
            santa ? { type, ...rest } : { type, ...rest, honoreeId: honoreeId || null },
          );
        });
      }}
    >
      <Columns
        left={
          <div className="space-y-4">
            <Choice
              legend={t("event.kind")}
              name="event-type"
              options={[
                { value: "secret_santa", label: secretSanta, hint: t("event.santaHint") },
                { value: "occasion", label: t("event.occasion"), hint: t("event.occasionHint") },
              ]}
              value={type}
              onChange={setType}
            />
            <EventFields
              fields={fields}
              titleHint={t(santa ? "event.santaName" : "event.occasionName")}
            />
          </div>
        }
      >
        <div className="space-y-4">
          <Failure error={who.groups.error} onRetry={() => void who.groups.refetch()} />
          <Select label={t("pool.group")} value={groupId ?? ""} onChange={who.setGroup}>
            {who.groups.data?.map((group) => (
              <option key={group.id} value={group.id}>
                {group.emoji} {group.name}
              </option>
            ))}
            <option value="">{t("pool.noGroup")}</option>
          </Select>
          {!santa && (
            <Honoree me={me} people={who.known ?? []} value={honoreeId} onChange={who.setPerson} />
          )}
          <BudgetField fields={fields} />
          <PeopleChoice
            {...choice}
            hint={t(groupId ? "pool.onlyGroup" : "pool.onlyYours")}
            nobody={t(groupId ? "pool.nobodyInGroup" : "pool.nobody")}
          />
          {santa && <p className="rounded-button bg-soft p-4">{t("event.needThree")}</p>}
          <button type="submit" className={primaryButton} disabled={create.isPending}>
            {t("event.create")}
          </button>
          <Failure error={create.error} />
        </div>
      </Columns>
    </form>
  );
}

/** They see the event, so whoever makes it is told what they will not see. */
function Honoree({
  me,
  people,
  value,
  onChange,
}: {
  me: Me;
  people: Person[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const chosen = people.find((person) => person.userId === value);

  return (
    <div>
      <Select label={t("event.whom")} value={value} onChange={onChange}>
        <option value="">{t("event.forNobody")}</option>
        {people.map((person) => (
          <option key={person.userId} value={person.userId}>
            {person.displayName}
          </option>
        ))}
        <option value={me.id}>{t("event.forMe")}</option>
      </Select>
      {!value && <p className="mt-2 text-small text-muted">{t("event.forNobodyHint")}</p>}
      {chosen && (
        <p className="mt-2 rounded-button bg-soft p-4 break-words">
          {t("event.honoreeSees", { name: chosen.displayName })}
        </p>
      )}
      {value === me.id && <p className="mt-2 rounded-button bg-soft p-4">{t("event.mineSees")}</p>}
    </div>
  );
}
