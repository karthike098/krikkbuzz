import {
  Activity,
  Home,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { KrikLogo } from './KrikLogo.tsx';
import type { AuthUser } from '../shared/types.ts';

export type NavTab =
  | 'home'
  | 'live'
  | 'predictions'
  | 'leaderboard'
  | 'chat'
  | 'ask'
  | 'admin';

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export function Navbar({ activeTab, onSelectTab, user, onOpenAuth, onSignOut }: NavbarProps) {
  const links: Array<{ id: NavTab; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'live', label: 'Live Matches' },
    { id: 'predictions', label: 'Predictions' },
    { id: 'leaderboard', label: 'Leaderboard' },
    { id: 'chat', label: 'Fan Zone' },
    { id: 'ask', label: 'Ask AI' },
  ];

  if (user?.role === 'admin') {
    links.push({ id: 'admin', label: 'Admin' });
  }

  const mobileLinks: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'live', label: 'Live', icon: Activity },
    { id: 'predictions', label: 'Arena', icon: Target },
    { id: 'leaderboard', label: 'Ranks', icon: Trophy },
    { id: 'chat', label: 'Fans', icon: MessageSquare },
    { id: 'ask', label: 'KRIK AI', icon: Sparkles },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 h-16 border-b border-white/[0.08] bg-[#080D14]/88 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Wordmark with Cricket Logo */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B7FF3C] shrink-0"
          >
            <KrikLogo />
          </button>

          {/* Zone 2: Clean Single-Line Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
          >
            {links.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B7FF3C] ${
                    active ? 'text-white font-semibold' : 'hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#B7FF3C] shadow-[0_0_10px_rgba(183,255,60,0.9)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Profile / Sign In Control */}
          <div className="flex items-center shrink-0">
            {user ? (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onSelectTab(user.role === 'admin' ? 'admin' : 'predictions')}
                  className="hidden sm:inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] pl-1.5 pr-3.5 py-1 text-xs font-medium text-slate-200 hover:border-[#B7FF3C]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#B7FF3C]/20 text-[11px] font-bold text-[#B7FF3C]">
                    {user.displayName.charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-[105px] truncate">{user.displayName}</span>
                  {user.role === 'admin' && (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#B7FF3C]" aria-hidden="true" />
                  )}
                  <span className="font-mono-tabular text-[#B7FF3C] font-semibold">
                    {user.points}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="rounded-lg border border-white/12 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-white/30 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-lg bg-[#B7FF3C] px-4 py-2 text-xs font-bold text-[#081204] hover:bg-[#c8ff68] transition-colors whitespace-nowrap shrink-0 glow-lime cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B7FF3C]"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 h-15 border-t border-white/[0.08] bg-[#080D14]/94 backdrop-blur-xl"
      >
        <div className="grid h-full grid-cols-6">
          {mobileLinks.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-[#B7FF3C]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
