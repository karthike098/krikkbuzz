export type UserRole = 'admin' | 'fan';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  points: number;
}

export interface BallRecord {
  id: number;
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  overNumber: number; // 0-indexed
  ballInOver: number;
  isLegal: boolean;
  batter: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  dismissedPlayer: string | null;
  commentary: string;
  aiCommentary: boolean;
  createdAt: string;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  economy: number;
  isCurrent: boolean;
}

export interface OverSummary {
  innings: number;
  overNumber: number; // 0-indexed
  runs: number;
  wickets: number;
  balls: string[];
}

export interface MatchSummary {
  id: string;
  title: string;
  series: string;
  format: string;
  venue: string;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  status: 'live' | 'paused' | 'upcoming' | 'completed';
  currentInnings: number;
  totalOvers: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: string;
  requiredRunRate: string | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  targetRuns: number | null;
  firstInningsRuns: number | null;
  firstInningsWickets: number | null;
  firstInningsOvers: string | null;
  lastSeq: number;
  cycle: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  simulatorActive: boolean;
  resultText: string | null;
  bannerImage: string | null;
  activeViewers: number;
  currentOverBalls: BallRecord[];
  lastBall: BallRecord | null;
  nextPredictableOver: number; // 0-indexed
  updatedAt: string;
}

export interface MatchDetail extends MatchSummary {
  battingCard: BatterStat[];
  bowlingCard: BowlerStat[];
  recentOvers: OverSummary[];
  extrasTotal: number;
  fallOfWickets: Array<{ wicket: number; runs: number; over: string; batter: string }>;
  topScorer: { name: string; runs: number; balls: number } | null;
  leadingWicketTaker: { name: string; wickets: number; runsConceded: number; overs: string } | null;
}

export interface PredictionRecord {
  id: number;
  matchId: string;
  userId: number;
  innings: number;
  cycle: number;
  overNumber: number; // 0-indexed
  bucket: PredictionBucket;
  actualRuns: number | null;
  pointsAwarded: number | null;
  status: 'pending' | 'scored';
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  displayName: string;
  role: UserRole;
  matchPoints: number;
  totalPoints: number;
  predictionsCount: number;
  exactHits: number;
  adjacentHits: number;
}

export interface ChatMessageRecord {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  userRole: UserRole;
  message: string;
  createdAt: string;
}

export interface AdminOverview {
  users: Array<{
    id: number;
    email: string;
    displayName: string;
    role: UserRole;
    points: number;
    createdAt: string;
  }>;
  matches: Array<{
    id: string;
    title: string;
    status: string;
    simulatorActive: boolean;
    runs: number;
    wickets: number;
    overs: string;
    lastSeq: number;
    activeViewers: number;
  }>;
  recentChat: ChatMessageRecord[];
  stats: {
    totalUsers: number;
    totalBalls: number;
    totalPredictions: number;
    totalMessages: number;
  };
}
