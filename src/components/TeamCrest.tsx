interface TeamCrestProps {
  code: string;
  size?: 'sm' | 'md' | 'lg';
}

const TEAM_STYLES: Record<
  string,
  { bg: string; border: string; text: string; stripe: [string, string, string] }
> = {
  IND: {
    bg: 'from-[#10337A] to-[#0B1E4A]',
    border: 'border-[#38BDF8]/40',
    text: 'text-white',
    stripe: ['#FF9933', '#FFFFFF', '#138808'],
  },
  AUS: {
    bg: 'from-[#1A4D2E] to-[#0D2B18]',
    border: 'border-[#FACC15]/45',
    text: 'text-[#FACC15]',
    stripe: ['#00843D', '#FFCD00', '#00843D'],
  },
  ENG: {
    bg: 'from-[#1E293B] to-[#0F172A]',
    border: 'border-[#F43F5E]/40',
    text: 'text-white',
    stripe: ['#012169', '#FFFFFF', '#C8102E'],
  },
  SA: {
    bg: 'from-[#0B5A3A] to-[#063322]',
    border: 'border-[#B7FF3C]/40',
    text: 'text-[#FACC15]',
    stripe: ['#007A4D', '#FFB612', '#DE3831'],
  },
  NZ: {
    bg: 'from-[#111827] to-[#030712]',
    border: 'border-white/25',
    text: 'text-white',
    stripe: ['#00247D', '#FFFFFF', '#CC142B'],
  },
  PAK: {
    bg: 'from-[#0B4F2B] to-[#052915]',
    border: 'border-[#34D399]/40',
    text: 'text-white',
    stripe: ['#01411C', '#FFFFFF', '#01411C'],
  },
};

export function TeamCrest({ code, size = 'md' }: TeamCrestProps) {
  const key = code.toUpperCase();
  const style = TEAM_STYLES[key] || {
    bg: 'from-slate-800 to-slate-900',
    border: 'border-white/20',
    text: 'text-white',
    stripe: ['#B7FF3C', '#38BDF8', '#FB923C'] as [string, string, string],
  };

  const dims =
    size === 'lg'
      ? 'h-12 w-12 sm:h-14 sm:w-14 text-sm rounded-xl'
      : size === 'sm'
        ? 'h-7 w-7 text-[10px] rounded-md'
        : 'h-10 w-10 text-xs rounded-lg';

  return (
    <span
      aria-label={`${key} emblem`}
      className={`relative inline-flex flex-col items-center justify-center overflow-hidden border bg-gradient-to-br font-mono-tabular font-bold tracking-tight shrink-0 ${dims} ${style.bg} ${style.border} ${style.text}`}
    >
      <span className="leading-none">{key.slice(0, 3)}</span>
      <span className="absolute inset-x-0 bottom-0 flex h-1" aria-hidden="true">
        <span className="flex-1" style={{ backgroundColor: style.stripe[0] }} />
        <span className="flex-1" style={{ backgroundColor: style.stripe[1] }} />
        <span className="flex-1" style={{ backgroundColor: style.stripe[2] }} />
      </span>
    </span>
  );
}
