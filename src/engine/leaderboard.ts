import type {
  BoothChannelMessage,
  ComputedScoutCard,
  LeaderboardEntry,
  LiveBoardTelemetry,
} from "./types";

const STORAGE_KEY = "clutch9_booth_leaderboard_v1";
const PLAYS_KEY = "clutch9_booth_total_plays_v1";
const CHANNEL_NAME = "clutch9-booth-v1";

const SEED_ENTRIES: LeaderboardEntry[] = [
  {
    id: "seed-1",
    playerId: 1,
    tag: "C9K",
    score: 14_820,
    rank: "S+",
    medianReactionMs: 214,
    fastestReactionMs: 168,
    flickPrecisionPct: 95,
    triggerDisciplinePct: 100,
    peakStreak: 22,
    clutchChainsCleared: 4,
    perfectFlicks: 29,
    surgesSent: 0,
    mode: "solo",
    timestamp: "2026-12-28T10:00:00.000Z",
    seed: 9011,
    isSeed: true,
  },
  {
    id: "seed-2",
    playerId: 1,
    tag: "JBR",
    score: 11_640,
    rank: "S",
    medianReactionMs: 238,
    fastestReactionMs: 184,
    flickPrecisionPct: 91,
    triggerDisciplinePct: 92,
    peakStreak: 16,
    clutchChainsCleared: 3,
    perfectFlicks: 23,
    surgesSent: 0,
    mode: "solo",
    timestamp: "2026-12-28T10:12:00.000Z",
    seed: 9012,
    isSeed: true,
  },
  {
    id: "seed-3",
    playerId: 1,
    tag: "VCT",
    score: 9_180,
    rank: "A",
    medianReactionMs: 262,
    fastestReactionMs: 197,
    flickPrecisionPct: 87,
    triggerDisciplinePct: 89,
    peakStreak: 12,
    clutchChainsCleared: 2,
    perfectFlicks: 17,
    surgesSent: 1,
    mode: "duel",
    timestamp: "2026-12-28T10:25:00.000Z",
    seed: 9013,
    isSeed: true,
  },
  {
    id: "seed-4",
    playerId: 1,
    tag: "LCS",
    score: 6_740,
    rank: "B",
    medianReactionMs: 289,
    fastestReactionMs: 219,
    flickPrecisionPct: 81,
    triggerDisciplinePct: 85,
    peakStreak: 9,
    clutchChainsCleared: 1,
    perfectFlicks: 12,
    surgesSent: 0,
    mode: "solo",
    timestamp: "2026-12-28T10:40:00.000Z",
    seed: 9014,
    isSeed: true,
  },
];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

export class BoothLeaderboardStore {
  private storage: StorageLike;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<(msg: BoothChannelMessage) => void>();

  constructor(storage?: StorageLike) {
    this.storage = storage ?? (typeof localStorage !== "undefined" ? localStorage : new MemoryStorage());
    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (ev: MessageEvent<BoothChannelMessage>) => {
          if (ev.data) this.notify(ev.data);
        };
      } catch {
        this.channel = null;
      }
    }
    if (typeof window !== "undefined") {
      window.addEventListener("storage", (ev) => {
        if (ev.key === STORAGE_KEY || ev.key === PLAYS_KEY) {
          this.notify(this.buildSyncPayload());
        }
      });
    }
  }

  getEntries(): LeaderboardEntry[] {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) return [...SEED_ENTRIES];
    try {
      const parsed = JSON.parse(raw) as LeaderboardEntry[];
      if (!Array.isArray(parsed) || parsed.length === 0) return [...SEED_ENTRIES];
      return parsed.sort((a, b) => b.score - a.score || a.medianReactionMs - b.medianReactionMs).slice(0, 25);
    } catch {
      return [...SEED_ENTRIES];
    }
  }

  getTotalPlays(): number {
    const raw = this.storage.getItem(PLAYS_KEY);
    const num = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }

  getTopScore(): number {
    const entries = this.getEntries();
    return entries.length > 0 ? entries[0].score : 0;
  }

  getFastestFlickMs(): number {
    const valid = this.getEntries()
      .map((e) => e.fastestReactionMs)
      .filter((ms) => ms > 0);
    return valid.length > 0 ? Math.min(...valid) : 0;
  }

  recordRun(card: ComputedScoutCard): LeaderboardEntry {
    const entry: LeaderboardEntry = {
      ...card,
      id: `run-${Date.now()}-${Math.floor(Math.random() * 10_000)}`,
      isSeed: false,
    };
    const next = [...this.getEntries(), entry]
      .sort((a, b) => b.score - a.score || a.medianReactionMs - b.medianReactionMs)
      .slice(0, 25);
    const plays = this.getTotalPlays() + 1;
    this.storage.setItem(STORAGE_KEY, JSON.stringify(next));
    this.storage.setItem(PLAYS_KEY, String(plays));

    const payload = this.buildSyncPayload();
    this.broadcast(payload);
    this.notify(payload);
    return entry;
  }

  resetBoard(): void {
    this.storage.removeItem(STORAGE_KEY);
    this.storage.removeItem(PLAYS_KEY);
    const payload = this.buildSyncPayload();
    this.broadcast(payload);
    this.notify(payload);
  }

  exportBoothJson(): string {
    return JSON.stringify(
      {
        schema: "clutch9-booth-telemetry-v1",
        exportedAt: new Date().toISOString(),
        totalPlays: this.getTotalPlays(),
        fastestFlickMs: this.getFastestFlickMs(),
        entries: this.getEntries(),
      },
      null,
      2,
    );
  }

  broadcastLive(live: LiveBoardTelemetry): void {
    this.broadcast(live);
  }

  subscribe(listener: (msg: BoothChannelMessage) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.listeners.clear();
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }

  private buildSyncPayload(): BoothChannelMessage {
    return {
      type: "leaderboard",
      entries: this.getEntries(),
      totalPlays: this.getTotalPlays(),
      fastestFlickMs: this.getFastestFlickMs(),
      updatedAt: Date.now(),
    };
  }

  private broadcast(msg: BoothChannelMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // Ignore closed channel
    }
  }

  private notify(msg: BoothChannelMessage): void {
    for (const fn of this.listeners) fn(msg);
  }
}
