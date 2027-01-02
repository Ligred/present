import type { PersonCard } from "@present/contracts";
import { Avatar } from "./avatar.js";

/** A few small faces, one partly over the other. */
export function Faces({ people }: { people: PersonCard[] }) {
  return (
    <span className="flex shrink-0">
      {people.map((person) => (
        <Avatar
          key={person.userId}
          person={person}
          className="size-7.5 border-2 border-bg text-label not-first:-ml-2"
        />
      ))}
    </span>
  );
}
