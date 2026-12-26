export function Choice<Value extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly { value: Value; label: string; hint?: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <fieldset className="mb-6">
      <legend className="mb-2 font-extrabold">{legend}</legend>
      <div className="rounded-card bg-soft px-4">
        {options.map((option) => (
          <label key={option.value} className="flex min-h-12 items-center justify-between gap-3">
            <span className="py-2">
              {option.label}
              {option.hint && <span className="block text-small text-muted">{option.hint}</span>}
            </span>
            <input
              type="radio"
              name={name}
              className="size-5 shrink-0 accent-ink"
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
