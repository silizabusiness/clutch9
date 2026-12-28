export type GameMode = "solo" | "duel";
export type AppView = "play" | "booth" | "board";
export type SessionPhase = "attract" | "countdown" | "playing" | "finished";
export type NodeKind = "empty" | "hostile" | "decoy" | "clutch";
export type ProRank = "S+" | "S" | "A" | "B" | "C";

export interface ArenaNode {
  index: number; // 0..8 (3x3 grid)
  kind: NodeKind;
  spawnTimeMs: number;
  durationMs: number;
  elapsedMs: number;
  goldenWindowMs: number;
  clutchOrder: number; // 0 if not clutch, 1..3 for sequence
  surgeFromRival: boolean;
  hitFeedback: "none" | "perfect" | "good" | "decoy" | "miss" | "discipline" | "clutch";
  feedbackTimerMs: number;
}

export interface PlayerTelemetry {
  score: number;
  streak: number;
  peakStreak: number;
  multiplier: number; // 1, 2, 4, 8
  overdriveTimerMs: number;
  hostilesSpawned: number;
  hostilesHit: number;
  perfectFlicks: number;
  misses: number;
  decoysSpawned: number;
  decoysHeld: number;
  decoysShot: number;
  clutchChainsSpawned: number;
  clutchChainsCleared: number;
  surgesSent: number;
  reactionTimesMs: number[];
  visorFlashMs: number;
  lastCallout: string;
  lastCalloutKind: "cyan" | "gold" | "amber" | "crimson" | "emerald";
  lastCalloutTimerMs: number;
}

export interface PlayerArenaState {
  playerId: 1 | 2;
  nodes: ArenaNode[];
  telemetry: PlayerTelemetry;
  clutchChainIds: number[]; // ordered node indices for active chain
  clutchProgress: number; // 0..3
  nextSpawnMs: number;
  nextClutchAtMs: number;
  pendingSurges: number;
  aiCooldownMs: number;
}

export interface MatchSnapshot {
  mode: GameMode;
  phase: SessionPhase;
  seed: number;
  durationMs: number;
  elapsedMs: number;
  remainingMs: number;
  countdownMs: number;
  overtime: boolean;
  players: [PlayerArenaState] | [PlayerArenaState, PlayerArenaState];
  winner: 0 | 1 | 2; // 0 = tie or solo
}

export interface ComputedScoutCard {
  playerId: 1 | 2;
  tag: string;
  score: number;
  rank: ProRank;
  medianReactionMs: number;
  fastestReactionMs: number;
  flickPrecisionPct: number;
  triggerDisciplinePct: number;
  peakStreak: number;
  clutchChainsCleared: number;
  perfectFlicks: number;
  surgesSent: number;
  mode: GameMode;
  timestamp: string;
  seed: number;
}

export interface LeaderboardEntry extends ComputedScoutCard {
  id: string;
  isSeed?: boolean;
}

export interface LiveBoardTelemetry {
  type: "live";
  mode: GameMode;
  phase: SessionPhase;
  remainingMs: number;
  overtime: boolean;
  p1Score: number;
  p1Streak: number;
  p1Multiplier: number;
  p1MedianMs: number;
  p2Score?: number;
  p2Streak?: number;
  p2Multiplier?: number;
  updatedAt: number;
}

export interface LeaderboardSyncMessage {
  type: "leaderboard";
  entries: LeaderboardEntry[];
  totalPlays: number;
  fastestFlickMs: number;
  updatedAt: number;
}

export type BoothChannelMessage = LiveBoardTelemetry | LeaderboardSyncMessage;

export interface EngineEvents {
  onHit?: (playerId: 1 | 2, kind: "perfect" | "good" | "clutch", streak: number, reactionMs: number) => void;
  onDecoyPenalty?: (playerId: 1 | 2) => void;
  onDisciplineBonus?: (playerId: 1 | 2) => void;
  onClutchClear?: (playerId: 1 | 2, multiplier: number, sentSurge: boolean) => void;
  onMiss?: (playerId: 1 | 2) => void;
  onOvertimeStart?: () => void;
  onSessionFinish?: (snapshot: MatchSnapshot) => void;
}
