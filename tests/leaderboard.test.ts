import { describe, expect, it } from "vitest";
import { BoothLeaderboardStore, type StorageLike } from "../src/engine/leaderboard";
import type { ComputedScoutCard } from "../src/engine/types";

class FakeStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

const makeCard = (tag: string, score: number, fastestReactionMs = 152): ComputedScoutCard => ({
  playerId: 1,
  tag,
  score,
  rank: "S+",
  medianReactionMs: 195,
  fastestReactionMs,
  flickPrecisionPct: 96,
  triggerDisciplinePct: 100,
  peakStreak: 24,
  clutchChainsCleared: 4,
  perfectFlicks: 31,
  surgesSent: 0,
  mode: "solo",
  timestamp: "2026-12-28T20:00:00.000Z",
  seed: 12345,
});

describe("BoothLeaderboardStore (offline persistence & sync)", () => {
  it("seeds initial booth records, sorts new runs, and exports valid JSON", () => {
    const store = new BoothLeaderboardStore(new FakeStorage());
    expect(store.getEntries().length).toBe(4);
    expect(store.getTotalPlays()).toBe(0);

    let notified = 0;
    const unsub = store.subscribe(() => { notified += 1; });

    store.recordRun(makeCard("PAU", 19_400, 148));
    expect(store.getEntries()[0].tag).toBe("PAU");
    expect(store.getTotalPlays()).toBe(1);
    expect(store.getFastestFlickMs()).toBe(148);
    expect(notified).toBe(1);

    const exported = JSON.parse(store.exportBoothJson());
    expect(exported.schema).toBe("clutch9-booth-telemetry-v1");
    expect(exported.totalPlays).toBe(1);
    expect(exported.entries[0].tag).toBe("PAU");

    store.resetBoard();
    expect(store.getTotalPlays()).toBe(0);
    unsub();
    store.dispose();
  });
});
