/** The name of a row, and what there is to know about it. */
export function RowWords({
  label,
  hint,
  hintId,
}: {
  label: string;
  hint?: string | undefined;
  hintId?: string;
}) {
  return (
    <span className="min-w-0 flex-1 break-words">
      <span className="line-clamp-2 font-bold">{label}</span>
      {hint && (
        <span id={hintId} className="block text-small text-muted">
          {hint}
        </span>
      )}
    </span>
  );
}
