import { describe, expect, it } from "vitest";
import { buildScoutCard, Clutch9Engine, SESSION_DURATION_MS } from "../src/engine/gameEngine";
import { BoothLeaderboardStore, type StorageLike } from "../src/engine/leaderboard";

class MemStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(k: string): string | null { return this.map.get(k) ?? null; }
  setItem(k: string, v: string): void { this.map.set(k, v); }
  removeItem(k: string): void { this.map.delete(k); }
}

describe("CLUTCH9 50-Session Consecutive Booth Soak Test", () => {
  it("runs 50 back-to-back Solo and 2P Duel sessions with clean resets and bounded leaderboard state", () => {
    const engine = new Clutch9Engine();
    const store = new BoothLeaderboardStore(new MemStorage());

    for (let session = 0; session < 50; session++) {
      const mode = session % 2 === 0 ? "solo" : "duel";
      engine.startMatch(mode, 10_000 + session, true);

      // Verify clean reset before every session
      const startSnap = engine.getSnapshot();
      expect(startSnap.elapsedMs).toBe(0);
      expect(startSnap.players[0].telemetry.score).toBe(0);
      expect(startSnap.players[0].telemetry.reactionTimesMs.length).toBe(0);

      for (let t = 0; t < SESSION_DURATION_MS + 100; t += 100) {
        const snap = engine.step(100);
        if (snap.phase !== "playing") break;
        for (const p of snap.players) {
          const clutch = p.nodes.find((n) => n.kind === "clutch" && n.clutchOrder === p.clutchProgress + 1);
          const hostile = p.nodes.find((n) => n.kind === "hostile" && n.elapsedMs >= 160);
          const pick = clutch || hostile;
          if (pick) engine.triggerNode(p.playerId, pick.index);
        }
      }

      const endSnap = engine.getSnapshot();
      expect(endSnap.phase).toBe("finished");
      expect(endSnap.remainingMs).toBe(0);
      const card = buildScoutCard(endSnap.players[0], mode, endSnap.seed, `P${String(session).padStart(2, "0")}`);
      store.recordRun(card);
    }

    expect(store.getTotalPlays()).toBe(50);
    // Bounded to top 25 entries — zero unbounded storage growth during 8-hour LAN booths
    expect(store.getEntries().length).toBeLessThanOrEqual(25);
    expect(store.getTopScore()).toBeGreaterThan(0);
    store.dispose();
  });
});
