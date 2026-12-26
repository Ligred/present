import { useState } from "react";
import { Icon } from "../shell/icons.js";

/** A picture from someone else's site, or the same placeholder when there is none or it fails. */
export function Photo({ url, className }: { url: string | null; className: string }) {
  const [broken, setBroken] = useState<string>();

  return (
    <span
      className={`flex items-center justify-center overflow-hidden bg-soft text-muted ${className}`}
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
        <Icon name="gifting" />
      )}
    </span>
  );
}
