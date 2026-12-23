import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('fan'), // 'admin' | 'fan'
  points: integer('points').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  series: text('series').notNull(),
  format: text('format').notNull(), // 'T20' | 'ODI'
  venue: text('venue').notNull(),
  teamA: text('team_a').notNull(),
  teamAShort: text('team_a_short').notNull(),
  teamB: text('team_b').notNull(),
  teamBShort: text('team_b_short').notNull(),
  status: text('status').notNull().default('live'), // 'live' | 'paused' | 'upcoming' | 'completed'
  currentInnings: integer('current_innings').notNull().default(1),
  totalOvers: integer('total_overs').notNull().default(20),
  battingTeam: text('batting_team').notNull(),
  bowlingTeam: text('bowling_team').notNull(),
  runs: integer('runs').notNull().default(0),
  wickets: integer('wickets').notNull().default(0),
  legalBalls: integer('legal_balls').notNull().default(0),
  targetRuns: integer('target_runs'),
  firstInningsRuns: integer('first_innings_runs'),
  firstInningsWickets: integer('first_innings_wickets'),
  firstInningsLegalBalls: integer('first_innings_legal_balls'),
  lastSeq: integer('last_seq').notNull().default(0),
  cycle: integer('cycle').notNull().default(0),
  striker: text('striker').notNull(),
  nonStriker: text('non_striker').notNull(),
  bowler: text('bowler').notNull(),
  simulatorActive: boolean('simulator_active').notNull().default(false),
  resultText: text('result_text'),
  bannerImage: text('banner_image'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const balls = pgTable(
  'balls',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    cycle: integer('cycle').notNull().default(0),
    innings: integer('innings').notNull(),
    overNumber: integer('over_number').notNull(), // 0-indexed over number
    ballInOver: integer('ball_in_over').notNull(), // 1..6 legal ball position (or current count for extras)
    isLegal: boolean('is_legal').notNull().default(true),
    batter: text('batter').notNull(),
    bowler: text('bowler').notNull(),
    runsOffBat: integer('runs_off_bat').notNull().default(0),
    extras: integer('extras').notNull().default(0),
    extraType: text('extra_type').notNull().default('none'), // 'none' | 'wide' | 'noball' | 'bye' | 'legbye'
    totalRuns: integer('total_runs').notNull().default(0),
    isWicket: boolean('is_wicket').notNull().default(false),
    wicketType: text('wicket_type'),
    dismissedPlayer: text('dismissed_player'),
    commentary: text('commentary').notNull(),
    aiCommentary: boolean('ai_commentary').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('balls_match_seq_idx').on(table.matchId, table.seq),
    index('balls_match_innings_over_idx').on(table.matchId, table.innings, table.overNumber),
  ],
);

export const predictions = pgTable(
  'predictions',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    innings: integer('innings').notNull(),
    cycle: integer('cycle').notNull().default(0),
    overNumber: integer('over_number').notNull(), // 0-indexed target over
    bucket: text('bucket').notNull(), // '0-5' | '6-10' | '11+'
    actualRuns: integer('actual_runs'),
    pointsAwarded: integer('points_awarded'),
    status: text('status').notNull().default('pending'), // 'pending' | 'scored'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('predictions_unique_user_over_idx').on(
      table.matchId,
      table.userId,
      table.cycle,
      table.innings,
      table.overNumber,
    ),
  ],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    userRole: text('user_role').notNull().default('fan'),
    message: text('message').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('chat_match_created_idx').on(table.matchId, table.createdAt)],
);
