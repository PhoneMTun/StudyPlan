const FILTERS = [
  ['all', 'All'],
  ['starred', 'Starred'],
  ['priority', 'High frequency'],
  ['not-started', 'Not started'],
  ['learning', 'Learning'],
  ['confident', 'Confident'],
];

export default function FilterChips({ active, onChange, resultText }) {
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap pb-3.5">
      <div className="flex gap-[5px] flex-wrap" role="group" aria-label="Filter by status">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            onClick={() => onChange(value)}
            className={`text-xs py-1 px-[11px] rounded-full border cursor-pointer ${
              active === value
                ? 'bg-text text-panel border-text font-semibold'
                : 'bg-panel text-text-dim border-border hover:border-border-strong hover:text-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-text-faint tabular-nums">{resultText}</p>
    </div>
  );
}
