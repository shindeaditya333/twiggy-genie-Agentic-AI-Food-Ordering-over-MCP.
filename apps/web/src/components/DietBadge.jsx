export function DietBadge({ vegType, jainFriendly }) {
  const normalized = vegType.toLowerCase();
  const isVeg = normalized === 'veg';
  const isEgg = normalized === 'egg' || normalized === 'eggetarian';

  const borderColor = isVeg ? 'border-emerald-700' : isEgg ? 'border-amber-600' : 'border-rose-700';
  const dotColor = isVeg ? 'bg-emerald-700' : isEgg ? 'bg-amber-600' : 'bg-rose-700';
  const label = isVeg ? 'Veg' : isEgg ? 'Egg' : 'Non-Veg';

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex h-4 w-4 items-center justify-center rounded-[3px] border ${borderColor}`}
        title={label}
        aria-label={label}
      >
        <span className={`h-2 w-2 rounded-full ${dotColor}`} />
      </span>
      {jainFriendly && (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
          Jain
        </span>
      )}
    </span>
  );
}

export function SpiceIndicator({ level }) {
  const labels = ['Mild', 'Gentle', 'Medium', 'Warm', 'Spicy', 'Fiery'];
  const label = labels[Math.min(5, Math.max(0, level))] ?? 'Medium';
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-900"
      title={`Spice level ${level}/5`}
    >
      <span>{level === 0 ? '🌿' : '🌶️'.repeat(Math.min(3, Math.max(1, Math.ceil(level / 2))))}</span>
      <span>{label} ({level}/5)</span>
    </span>
  );
}

