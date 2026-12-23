import type { BallRecord } from '../shared/types.ts';

export function formatBallShort(
  ball: Pick<BallRecord, 'isWicket' | 'extraType' | 'extras' | 'runsOffBat' | 'totalRuns'>,
): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.extras > 1 ? `${ball.extras}Wd` : 'Wd';
  if (ball.extraType === 'noball') return ball.runsOffBat > 0 ? `${ball.runsOffBat}Nb` : 'Nb';
  if (ball.extraType === 'bye') return `${ball.extras}B`;
  if (ball.extraType === 'legbye') return `${ball.extras}Lb`;
  return String(ball.totalRuns);
}

// Sixes: Neon Lime (#B7FF3C) | Fours: Electric Blue (#38BDF8) | Wickets: Red (#F43F5E) | Extras: Orange (#FB923C)
export function getBallToneClass(label: string): string {
  if (label === 'W') {
    return 'bg-[#F43F5E]/20 text-[#FDA4AF] border-[#F43F5E]/50 shadow-[0_0_14px_-6px_rgba(244,63,94,0.85)]';
  }
  if (label === '6') {
    return 'bg-[#B7FF3C]/20 text-[#D9FF8F] border-[#B7FF3C]/60 shadow-[0_0_14px_-6px_rgba(183,255,60,0.85)]';
  }
  if (label === '4') {
    return 'bg-[#38BDF8]/20 text-[#93DBFD] border-[#38BDF8]/55 shadow-[0_0_14px_-6px_rgba(56,189,248,0.8)]';
  }
  if (
    label.includes('Wd') ||
    label.includes('Nb') ||
    label.includes('Lb') ||
    label.includes('B')
  ) {
    return 'bg-[#FB923C]/18 text-[#FDBA74] border-[#FB923C]/45';
  }
  if (label === '0') {
    return 'bg-white/[0.04] text-slate-400 border-white/12';
  }
  return 'bg-white/[0.09] text-white border-white/18';
}

interface BallBadgeProps {
  label: string;
  size?: 'sm' | 'md' | 'circle';
}

export function BallBadge({ label, size = 'md' }: BallBadgeProps) {
  const dims =
    size === 'circle'
      ? 'h-8 w-8 rounded-full text-[11px]'
      : size === 'sm'
        ? 'h-7 min-w-7 px-1.5 rounded-full text-[11px]'
        : 'h-9 min-w-9 px-2 rounded-full text-xs';
  return (
    <span
      className={`inline-flex items-center justify-center border font-mono-tabular font-semibold tracking-tight shrink-0 ${dims} ${getBallToneClass(label)}`}
    >
      {label}
    </span>
  );
}
