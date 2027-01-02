import type { PersonCard } from "@present/contracts";
import { Avatar } from "./avatar.js";

/** A few small faces, one partly over the other; `tiny` in a line of small text. */
export function Faces({ people, tiny = false }: { people: PersonCard[]; tiny?: boolean }) {
  return (
    <span className="flex shrink-0">
      {people.map((person) => (
        <Avatar
          key={person.userId}
          person={person}
          className={`border-2 border-bg text-label not-first:-ml-2 ${tiny ? "size-5.5" : "size-7.5"}`}
        />
      ))}
    </span>
  );
}
