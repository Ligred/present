import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, primaryButton, quietButton } from "../auth/field.js";

/**
 * Copies a link. A browser inside a chat app can refuse that or know no clipboard at all; then
 * the link is selected, so that the person copies it by hand.
 */
export async function copyLink(
  url: string,
  field: Pick<HTMLInputElement, "focus" | "select"> | null | undefined,
): Promise<"copied" | "byHand"> {
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    field?.focus();
    field?.select();
    return "byHand";
  }
}

/** A link to pass on: to copy, or to hand to the phone's own list of chats. */
export function LinkToCopy({
  url,
  disabled = false,
  isNew = false,
}: {
  url: string;
  disabled?: boolean;
  /** It has just taken the place of another. */
  isNew?: boolean;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  // of which link: when it is replaced by another, that one is not copied yet
  const [last, setLast] = useState<{ url: string; result: "copied" | "byHand" }>();
  const result = last?.url === url ? last.result : undefined;

  return (
    <div ref={box} className="space-y-2">
      <Field label={t("link.label")} value={url} readOnly />
      <button
        type="button"
        className={primaryButton}
        disabled={disabled}
        onClick={async () =>
          setLast({ url, result: await copyLink(url, box.current?.querySelector("input")) })
        }
      >
        {t("link.copy")}
      </button>
      {"share" in navigator && (
        <button
          type="button"
          className={quietButton}
          disabled={disabled}
          // closing that list without a choice is no failure
          onClick={() => void navigator.share({ url }).catch(() => undefined)}
        >
          {t("link.share")}
        </button>
      )}
      <p role="status" className={result === "byHand" ? "font-bold" : "text-ok-text"}>
        {result ? t(`link.${result}`) : isNew && t("link.renewed")}
      </p>
    </div>
  );
}
