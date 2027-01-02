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
  big = false,
  empty,
}: {
  url: string | null;
  className: string;
  name?: string | undefined;
  /** With room for both the placeholder and the name. */
  big?: boolean;
  /** Said while there is no address of a picture. */
  empty?: string;
}) {
  const [broken, setBroken] = useState<string>();

  return (
    <span
      className={`flex flex-col items-center justify-center gap-2 overflow-hidden bg-soft text-muted ${className}`}
    >
      {url && url !== broken ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          // a pull at it moves the sheet, not the picture
          draggable={false}
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setBroken(url)}
        />
      ) : (
        <>
          {(big || !name) && <Icon name="gifting" />}
          {name ? <Name name={name} /> : !url && empty && <Empty words={empty} />}
        </>
      )}
    </span>
  );
}

/** Who cannot see gets the name from the text around it. */
const Name = ({ name }: { name: string }) => (
  <span
    aria-hidden="true"
    className="line-clamp-4 max-w-full px-2 text-center text-caption font-bold break-words text-ink"
  >
    {name}
  </span>
);

const Empty = ({ words }: { words: string }) => (
  <span className="px-3 text-center text-caption font-bold">{words}</span>
);
