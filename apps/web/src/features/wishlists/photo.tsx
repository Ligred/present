import { useState } from "react";
import { Icon } from "../shell/icons.js";

/**
 * A picture from someone else's site. When there is none or it fails, the name of the thing if
 * the screen shows it nowhere else, or the same placeholder with a word on why it is empty.
 */
export function Photo({
  url,
  className,
  name,
  empty,
}: {
  url: string | null;
  className: string;
  name?: string | undefined;
  /** Said while there is no address of a picture. */
  empty?: string;
}) {
  const [broken, setBroken] = useState<string>();

  return (
    <span
      className={`flex flex-col items-center justify-center overflow-hidden bg-soft text-muted ${className}`}
    >
      {url && url !== broken ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setBroken(url)}
        />
      ) : (
        <NoPhoto name={name} empty={url ? undefined : empty} />
      )}
    </span>
  );
}

/** Who cannot see gets the name from the text around it. */
const NoPhoto = ({ name, empty }: { name: string | undefined; empty: string | undefined }) =>
  name ? (
    <span
      aria-hidden="true"
      className="line-clamp-4 px-2 text-center text-caption font-bold break-words text-ink"
    >
      {name}
    </span>
  ) : (
    <>
      <Icon name="gifting" />
      {empty && <span className="mt-2 px-3 text-center text-caption font-bold">{empty}</span>}
    </>
  );
