export function KrikLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap">
      <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-[#B7FF3C]/12 border border-[#B7FF3C]/40 shadow-[0_0_20px_-6px_rgba(183,255,60,0.65)]">
        <svg viewBox="0 0 28 28" className="h-5 w-5" aria-hidden="true">
          <circle
            cx="14"
            cy="14"
            r="9.5"
            fill="none"
            stroke="#B7FF3C"
            strokeWidth="2.1"
          />
          <path
            d="M8.5 7.5C11.5 11 11.5 17 8.5 20.5"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray="2 2.2"
          />
          <path
            d="M19.5 7.5C16.5 11 16.5 17 19.5 20.5"
            fill="none"
            stroke="#B7FF3C"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray="2 2.2"
          />
        </svg>
      </span>
      <span className="font-display text-2xl font-bold tracking-wide text-white leading-none">
        KRIKBUZZ
        {!compact && <span className="text-[#B7FF3C] ml-1">LIVE</span>}
      </span>
    </span>
  );
}
