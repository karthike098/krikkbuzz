import { useState } from 'react';
import type { OverSummary } from '../shared/types.ts';

interface OverManhattanChartProps {
  overs: OverSummary[];
  compact?: boolean;
}

export function OverManhattanChart({ overs, compact = false }: OverManhattanChartProps) {
  const [hoveredOver, setHoveredOver] = useState<OverSummary | null>(null);

  const chronological = [...overs].sort((a, b) => {
    if (a.innings !== b.innings) return a.innings - b.innings;
    return a.overNumber - b.overNumber;
  });

  if (chronological.length === 0) {
    return (
      <div className="glass-card rounded-xl px-4 py-6 text-center text-xs text-slate-500">
        Runs per over chart populates as soon as the first over begins.
      </div>
    );
  }

  const maxRuns = Math.max(12, ...chronological.map((o) => o.runs));
  const displayOvers = chronological.slice(-12);

  return (
    <div className="glass-card rounded-xl p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <span className="text-sm font-semibold text-white">Runs per Over</span>
        <span className="font-mono-tabular text-xs text-[#38BDF8]">
          {hoveredOver
            ? `Over ${hoveredOver.overNumber + 1}: ${hoveredOver.runs} runs${
                hoveredOver.wickets > 0 ? ` · ${hoveredOver.wickets} wkt` : ''
              }`
            : `Last ${displayOvers.length} over${displayOvers.length === 1 ? '' : 's'}`}
        </span>
      </div>

      <div
        className={`flex items-end gap-1.5 sm:gap-2.5 ${compact ? 'h-28' : 'h-36'}`}
        role="img"
        aria-label="Bar chart of runs scored per over"
      >
        {displayOvers.map((ov) => {
          const heightPct = Math.max(12, Math.round((ov.runs / maxRuns) * 100));
          const isHigh = ov.runs >= 12;
          const isWicketOver = ov.wickets > 0;
          return (
            <button
              key={`${ov.innings}-${ov.overNumber}`}
              type="button"
              onMouseEnter={() => setHoveredOver(ov)}
              onMouseLeave={() => setHoveredOver(null)}
              onFocus={() => setHoveredOver(ov)}
              onBlur={() => setHoveredOver(null)}
              className="group flex flex-1 flex-col items-center justify-end gap-1.5 h-full min-w-[20px] cursor-pointer focus-visible:outline-none"
              aria-label={`Over ${ov.overNumber + 1}: ${ov.runs} runs, ${ov.wickets} wickets`}
            >
              <span className="font-mono-tabular text-[11px] text-slate-400 group-hover:text-white transition-colors">
                {ov.runs}
              </span>
              <div className="relative w-full flex-1 flex items-end">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-md transition-all duration-200 ${
                    isWicketOver
                      ? 'bg-[#F43F5E]/85 group-hover:bg-[#F43F5E] shadow-[0_0_12px_-4px_rgba(244,63,94,0.8)]'
                      : isHigh
                        ? 'bg-[#B7FF3C]/90 group-hover:bg-[#B7FF3C] shadow-[0_0_12px_-4px_rgba(183,255,60,0.8)]'
                        : 'bg-[#38BDF8]/75 group-hover:bg-[#38BDF8]'
                  }`}
                />
              </div>
              <span className="font-mono-tabular text-[10px] text-slate-500 group-hover:text-slate-200">
                {ov.overNumber + 1}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-[#38BDF8]" aria-hidden="true" />
          Regular over
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-[#B7FF3C]" aria-hidden="true" />
          12+ runs
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-[#F43F5E]" aria-hidden="true" />
          Wicket over
        </span>
      </div>
    </div>
  );
}
