/** The name of a row, and what there is to know about it. */
export function RowWords({ label, hint }: { label: string; hint?: string | undefined }) {
  return (
    <span className="min-w-0 flex-1 break-words">
      <span className="line-clamp-2 font-bold">{label}</span>
      {hint && <span className="block text-small text-muted">{hint}</span>}
    </span>
  );
}
