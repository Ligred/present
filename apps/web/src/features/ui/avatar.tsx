import type { PersonCard } from "@present/contracts";
import { useState } from "react";
import { Icon } from "../shell/icons.js";

/** Dark enough for white letters in both themes. */
const grounds = [
  "#0b7285",
  "#7a4fd0",
  "#b4530a",
  "#2b6cb0",
  "#a61e4d",
  "#2f7d4f",
  "#3b5bdb",
  "#9c36b5",
  "#8a5a00",
  "#495057",
];

/** Always the same one for the same person, and one for all of whom only the name is known. */
const groundOf = (userId = "0") => grounds[Number.parseInt(userId.slice(-4), 16) % grounds.length];

/** What a reader takes for one character, so an emoji or an accent stays whole. */
const firstLetter = (name: string) => {
  const [first] = new Intl.Segmenter().segment(name);
  return first?.segment.toUpperCase();
};

/** Whoever reads a list by its link is not told the id of its owner. */
export type Face = Pick<PersonCard, "displayName" | "avatarUrl"> &
  Partial<Pick<PersonCard, "userId">>;

/** A face, or the first letter where there is no picture. The name always stands beside it. */
export function Avatar({
  person,
  className,
  onBroken,
}: {
  person: Face;
  className: string;
  /** For who can put another picture there. */
  onBroken?: (url: string) => void;
}) {
  const [broken, setBroken] = useState<string>();
  const { avatarUrl } = person;

  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: groundOf(person.userId) }}
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-pill font-extrabold text-white ${className}`}
    >
      {avatarUrl && avatarUrl !== broken ? (
        <img
          src={avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => {
            setBroken(avatarUrl);
            onBroken?.(avatarUrl);
          }}
        />
      ) : (
        (firstLetter(person.displayName) ?? <Icon name="profile" />)
      )}
    </span>
  );
}
