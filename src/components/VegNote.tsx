/** Shown on lists while Veg mode is on. */
export function VegNote({ className = "" }: { className?: string }) {
  return (
    <p className={`veg-note ${className}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="8" cy="8" r="3.6" fill="currentColor" />
      </svg>
      Veg mode is on: showing pure veg places only
    </p>
  );
}
