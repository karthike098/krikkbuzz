import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Navbar, type NavTab } from './components/Navbar.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { HomeView } from './components/HomeView.tsx';
import { LiveMatchView } from './components/LiveMatchView.tsx';
import { PredictionsPanel } from './components/PredictionsPanel.tsx';
import { LeaderboardPanel } from './components/LeaderboardPanel.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { AskAiPanel } from './components/AskAiPanel.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { apiFetch, getSessionToken, setSessionToken } from './lib/api.ts';
import { auth, logOutFirebase } from './lib/firebase.ts';
import type {
  AuthUser,
  BallRecord,
  ChatMessageRecord,
  LeaderboardEntry,
  MatchDetail,
  MatchSummary,
  PredictionRecord,
} from './shared/types.ts';

interface WsEnvelope {
  type?: undefined;
  event?: string;
  matchId?: string;
  payload?: Record<string, unknown>;
}

type WsMessage = WsEnvelope | (BallRecord & { type: 'ball' });

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedMatchId, setSelectedMatchId] = useState<string>('demo');
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<MatchDetail | null>(null);
  const [ballsMap, setBallsMap] = useState<Map<number, BallRecord>>(new Map());
  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const lastSeqRef = useRef<number>(0);
  const userRef = useRef<AuthUser | null>(null);
  userRef.current = user;

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 4500);
  }, []);

  // Merge balls idempotently by sequence number so reconnect replay never duplicates rows.
  const mergeBalls = useCallback((incoming: BallRecord[]) => {
    if (incoming.length === 0) return;
    setBallsMap((prev) => {
      const next = new Map(prev);
      for (const ball of incoming) {
        next.set(ball.seq, ball);
        if (ball.seq > lastSeqRef.current) {
          lastSeqRef.current = ball.seq;
        }
      }
      return next;
    });
  }, []);

  const loadLeaderboard = useCallback(async (matchId: string) => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    try {
      const res = await apiFetch<{ leaderboard: LeaderboardEntry[] }>(
        `/api/matches/${matchId}/leaderboard`,
      );
      setLeaderboard(res.leaderboard);
    } catch (err) {
      setLeaderboardError(err instanceof Error ? err.message : 'Unable to load leaderboard.');
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const loadMatchDetail = useCallback(
    async (matchId: string, resetSeq = false) => {
      if (resetSeq) {
        lastSeqRef.current = 0;
        setBallsMap(new Map());
      }
      try {
        const res = await apiFetch<{
          match: MatchDetail;
          balls: BallRecord[];
          myPredictions: PredictionRecord[];
        }>(`/api/matches/${matchId}`);
        lastSeqRef.current = Math.max(lastSeqRef.current, res.match.lastSeq);
        setSelectedDetail(res.match);
        setMyPredictions(res.myPredictions || []);
        mergeBalls(res.balls || []);
        setMatches((prev) => {
          const exists = prev.some((m) => m.id === res.match.id);
          return exists
            ? prev.map((m) => (m.id === res.match.id ? res.match : m))
            : [...prev, res.match];
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load match data.');
      }
    },
    [mergeBalls],
  );

  const loadMatches = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<{ matches: MatchSummary[] }>('/api/matches');
      setMatches(res.matches);
      if (res.matches.length > 0 && !res.matches.some((m) => m.id === selectedMatchId)) {
        setSelectedMatchId(res.matches[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to live matches server.');
    } finally {
      setLoading(false);
    }
  }, [selectedMatchId]);

  // Initial load + Firebase auth listener
  useEffect(() => {
    void loadMatches();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && !getSessionToken()) {
        try {
          const token = await fbUser.getIdToken();
          const res = await fetch('/api/auth/sync', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = (await res.json()) as { user: AuthUser };
            setUser(data.user);
          }
        } catch {
          // Keep user signed out locally if sync fails.
        }
      }
    });
    return () => unsub();
  }, [loadMatches]);

  // Load selected match detail, chat history, and leaderboard when match changes.
  useEffect(() => {
    void loadMatchDetail(selectedMatchId, true);
    void loadLeaderboard(selectedMatchId);
    apiFetch<{ messages: ChatMessageRecord[] }>(`/api/matches/${selectedMatchId}/chat`)
      .then((res) => setChatMessages(res.messages))
      .catch(() => undefined);
  }, [selectedMatchId, loadMatchDetail, loadLeaderboard]);

  // Refresh user predictions when auth state changes.
  useEffect(() => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    apiFetch<{ predictions: PredictionRecord[] }>(
      `/api/matches/${selectedMatchId}/predictions/me`,
      {},
      { requireToken: true },
    )
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => undefined);
  }, [user, selectedMatchId]);

  // Real-time WebSocket connection with automatic reconnect + missed-ball replay using `since=lastSeq`.
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let attempts = 0;

    function connect() {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const url = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(selectedMatchId)}&since=${since}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        attempts = 0;
        setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as WsMessage;
          if ('type' in msg && msg.type === 'ball') {
            const ball: BallRecord = msg;
            mergeBalls([ball]);
            void apiFetch<{ match: MatchDetail }>(`/api/matches/${selectedMatchId}`)
              .then((res) => setSelectedDetail(res.match))
              .catch(() => undefined);
            return;
          }
          const payload = msg.payload || {};

          if (msg.event === 'sync:init') {
            const summary = payload['match'] as MatchSummary | undefined;
            const chat = payload['chat'] as ChatMessageRecord[] | undefined;
            if (summary) {
              setMatches((prev) =>
                prev.map((m) => (m.id === summary.id ? summary : m)),
              );
              setSelectedDetail((prev) =>
                prev && prev.id === summary.id ? { ...prev, ...summary } : prev,
              );
            }
            if (chat) {
              setChatMessages(chat);
            }
          } else if (msg.event === 'ball:commentary') {
            const seq = payload['seq'] as number | undefined;
            const commentary = payload['commentary'] as string | undefined;
            if (typeof seq === 'number' && typeof commentary === 'string') {
              setBallsMap((prev) => {
                const existing = prev.get(seq);
                if (!existing) return prev;
                const next = new Map(prev);
                next.set(seq, { ...existing, commentary, aiCommentary: true });
                return next;
              });
            }
          } else if (msg.event === 'match:update') {
            const summary = payload['match'] as MatchSummary | undefined;
            if (summary) {
              setMatches((prev) =>
                prev.map((m) => (m.id === summary.id ? summary : m)),
              );
              setSelectedDetail((prev) =>
                prev && prev.id === summary.id ? { ...prev, ...summary } : prev,
              );
            }
          } else if (msg.event === 'match:reset') {
            const summary = payload['match'] as MatchSummary | undefined;
            setBallsMap(new Map());
            if (summary) {
              setMatches((prev) =>
                prev.map((m) => (m.id === summary.id ? summary : m)),
              );
              setSelectedDetail(null);
              void loadMatchDetail(summary.id);
              void apiFetch<{ predictions: PredictionRecord[] }>(
                `/api/matches/${summary.id}/predictions/me`,
                {},
                { requireToken: true },
              )
                .then((res) => setMyPredictions(res.predictions))
                .catch(() => undefined);
            }
            showToast('Match reset. New innings underway.');
          } else if (msg.event === 'chat:new') {
            const chatMsg = payload['message'] as ChatMessageRecord | undefined;
            if (chatMsg) {
              setChatMessages((prev) =>
                prev.some((m) => m.id === chatMsg.id) ? prev : [...prev, chatMsg],
              );
            }
          } else if (msg.event === 'chat:deleted') {
            const id = payload['id'] as number | undefined;
            if (typeof id === 'number') {
              setChatMessages((prev) => prev.filter((m) => m.id !== id));
            }
          } else if (msg.event === 'leaderboard:update') {
            const list = payload['leaderboard'] as LeaderboardEntry[] | undefined;
            if (list) setLeaderboard(list);
          } else if (msg.event === 'prediction:settled') {
            const overNumber = payload['overNumber'] as number | undefined;
            const actualRuns = payload['actualRuns'] as number | undefined;
            const settled = payload['settled'] as
              | Array<{ userId: number; pointsAwarded: number; bucket: string }>
              | undefined;
            const current = userRef.current;
            if (current && settled) {
              const mine = settled.find((s) => s.userId === current.id);
              if (mine) {
                setUser((prev) =>
                  prev ? { ...prev, points: prev.points + mine.pointsAwarded } : prev,
                );
                showToast(
                  `Over ${(overNumber ?? 0) + 1} finished (${actualRuns} runs): +${mine.pointsAwarded} pts!`,
                );
              }
              void apiFetch<{ predictions: PredictionRecord[] }>(
                `/api/matches/${selectedMatchId}/predictions/me`,
                {},
                { requireToken: true },
              )
                .then((res) => setMyPredictions(res.predictions))
                .catch(() => undefined);
            }
          } else if (msg.event === 'presence:update') {
            const viewers = payload['activeViewers'] as number | undefined;
            if (typeof viewers === 'number') {
              setMatches((prev) =>
                prev.map((m) =>
                  m.id === selectedMatchId ? { ...m, activeViewers: viewers } : m,
                ),
              );
              setSelectedDetail((prev) =>
                prev && prev.id === selectedMatchId ? { ...prev, activeViewers: viewers } : prev,
              );
            }
          }
        } catch {
          // Ignore malformed frames.
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          attempts += 1;
          const delay = Math.min(10000, 1000 * 2 ** Math.min(attempts, 3));
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
      };
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [selectedMatchId, mergeBalls, loadMatchDetail, showToast]);

  const orderedBallsDesc = useMemo(() => {
    return Array.from(ballsMap.values())
      .filter((ball) => ball.cycle === selectedDetail?.cycle)
      .sort((a, b) => b.seq - a.seq);
  }, [ballsMap, selectedDetail?.cycle]);

  const activeMatch: MatchDetail | MatchSummary | null = useMemo(() => {
    if (selectedDetail && selectedDetail.id === selectedMatchId) return selectedDetail;
    return matches.find((m) => m.id === selectedMatchId) || matches[0] || null;
  }, [selectedDetail, matches, selectedMatchId]);

  async function handleSignOut() {
    setSessionToken(null);
    setUser(null);
    setMyPredictions([]);
    try {
      await logOutFirebase();
    } catch {
      // Ignore Firebase sign-out error if signed in via JWT only.
    }
    if (activeTab === 'admin') setActiveTab('home');
  }

  return (
    <div className="min-h-screen bg-[#080D14] text-slate-100 pb-20 md:pb-12">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 rounded-lg border border-emerald-400/40 bg-[#0E1C16] px-4 py-3 text-sm font-medium text-emerald-200 shadow-2xl animate-ball-enter"
        >
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        {loading ? (
          <div className="space-y-6">
            <div className="h-64 rounded-xl bg-white/[0.04] animate-pulse" />
            <div className="grid gap-5 md:grid-cols-3">
              <div className="h-56 rounded-xl bg-white/[0.04] animate-pulse" />
              <div className="h-56 rounded-xl bg-white/[0.04] animate-pulse" />
              <div className="h-56 rounded-xl bg-white/[0.04] animate-pulse" />
            </div>
          </div>
        ) : error && !activeMatch ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-8 text-center max-w-lg mx-auto">
            <h2 className="font-display text-2xl font-bold text-white">Connection Error</h2>
            <p className="mt-2 text-sm text-red-200">{error}</p>
            <button
              type="button"
              onClick={loadMatches}
              className="mt-5 rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-[#04120b] hover:bg-emerald-400 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : !activeMatch ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#11171F] p-12 text-center">
            <p className="text-base font-medium text-slate-200">No matches available</p>
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              <HomeView
                matches={matches}
                featuredMatch={activeMatch}
                recentBalls={orderedBallsDesc}
                wsConnected={wsConnected}
                user={user}
                predictions={myPredictions}
                leaderboard={leaderboard}
                onSelectMatch={setSelectedMatchId}
                onNavigate={setActiveTab}
                onPredictionCreated={(pred) =>
                  setMyPredictions((prev) => [pred, ...prev.filter((p) => p.id !== pred.id)])
                }
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}

            {activeTab === 'live' && (
              <LiveMatchView
                matches={matches}
                selectedMatch={activeMatch}
                ballsDesc={orderedBallsDesc}
                wsConnected={wsConnected}
                user={user}
                predictions={myPredictions}
                chatMessages={chatMessages}
                onSelectMatch={setSelectedMatchId}
                onPredictionCreated={(pred) =>
                  setMyPredictions((prev) => [pred, ...prev.filter((p) => p.id !== pred.id)])
                }
                onMessageSent={(msg) =>
                  setChatMessages((prev) =>
                    prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
                  )
                }
                onMessageDeleted={(id) =>
                  setChatMessages((prev) => prev.filter((m) => m.id !== id))
                }
                onRequireAuth={() => setAuthModalOpen(true)}
                onOpenAskAi={() => setActiveTab('ask')}
              />
            )}

            {activeTab === 'predictions' && (
              <div className="grid gap-6 lg:grid-cols-12 items-start">
                <div className="lg:col-span-7">
                  <PredictionsPanel
                    match={activeMatch}
                    user={user}
                    predictions={myPredictions}
                    onPredictionCreated={(pred) =>
                      setMyPredictions((prev) => [pred, ...prev.filter((p) => p.id !== pred.id)])
                    }
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                </div>
                <div className="lg:col-span-5">
                  <LeaderboardPanel
                    entries={leaderboard.slice(0, 10)}
                    loading={leaderboardLoading}
                    error={leaderboardError}
                    matchTitle={activeMatch.title}
                    currentUser={user}
                    onRetry={() => loadLeaderboard(activeMatch.id)}
                  />
                </div>
              </div>
            )}

            {activeTab === 'leaderboard' && (
              <LeaderboardPanel
                entries={leaderboard}
                loading={leaderboardLoading}
                error={leaderboardError}
                matchTitle={activeMatch.title}
                currentUser={user}
                onRetry={() => loadLeaderboard(activeMatch.id)}
              />
            )}

            {activeTab === 'chat' && (
              <div className="max-w-3xl mx-auto">
                <ChatPanel
                  matchId={activeMatch.id}
                  matchTitle={activeMatch.title}
                  onlineCount={activeMatch.activeViewers}
                  messages={chatMessages}
                  user={user}
                  onRequireAuth={() => setAuthModalOpen(true)}
                  onMessageSent={(msg) =>
                    setChatMessages((prev) =>
                      prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
                    )
                  }
                  onMessageDeleted={(id) =>
                    setChatMessages((prev) => prev.filter((m) => m.id !== id))
                  }
                />
              </div>
            )}

            {activeTab === 'ask' && <AskAiPanel match={activeMatch} />}

            {activeTab === 'admin' && (
              <AdminDashboard
                user={user}
                selectedMatchId={selectedMatchId}
                onSelectMatch={setSelectedMatchId}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}
          </>
        )}
      </main>

      <footer className="mt-14 border-t border-white/[0.06] py-6">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 text-xs text-slate-500">
          <span>Krikbuzz Live — Live Cricket Match Centre</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Live Matches
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ask')}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Ask AI
            </button>
            <button
              type="button"
              onClick={() => (user?.role === 'admin' ? setActiveTab('admin') : setAuthModalOpen(true))}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              {user?.role === 'admin' ? 'Admin Console' : 'Sign In'}
            </button>
          </div>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          showToast(`Welcome, ${authenticatedUser.displayName}.`);
          void loadLeaderboard(selectedMatchId);
        }}
      />
    </div>
  );
}
