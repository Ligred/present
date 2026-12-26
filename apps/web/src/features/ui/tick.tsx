export const toggled = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id];

/** One line of a list from which several can be chosen. */
export function Tick({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string | undefined;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-3">
      <span className="min-w-0 break-words">
        <span className="line-clamp-2">{label}</span>
        {hint && <span className="block text-small text-muted">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-ink"
        checked={checked}
        onChange={onChange}
      />
    </label>
  );
}
