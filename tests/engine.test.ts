import { describe, expect, it } from "vitest";
import { buildScoutCard, Clutch9Engine, computeMedian, computeProRank, SESSION_DURATION_MS } from "../src/engine/gameEngine";

describe("CLUTCH9 deterministic game engine", () => {
  it("computes median reaction time and Pro Scout Ranks accurately", () => {
    expect(computeMedian([])).toBe(0);
    expect(computeMedian([240, 180, 210])).toBe(210);
    expect(computeMedian([200, 220, 240, 260])).toBe(230);
    expect(computeProRank(15_000, 96, 100)).toBe("S+");
    expect(computeProRank(11_000, 90, 90)).toBe("S");
    expect(computeProRank(7_500, 85, 85)).toBe("A");
    expect(computeProRank(4_500, 75, 80)).toBe("B");
    expect(computeProRank(1_200, 50, 50)).toBe("C");
  });

  it("spawns identical seeded waves for both players in 2P Booth Duel", () => {
    const engine = new Clutch9Engine();
    engine.startMatch("duel", 42_009, true);
    for (let i = 0; i < 60; i++) {
      engine.step(50);
    }
    const snap = engine.getSnapshot();
    expect(snap.players.length).toBe(2);
    const p1Kinds = snap.players[0].nodes.map((n) => n.kind);
    const p2Kinds = snap.players[1]!.nodes.map((n) => n.kind);
    expect(p1Kinds).toEqual(p2Kinds);
  });

  it("tracks flick hits, reaction ms, decoy discipline, and decoy penalties", () => {
    const engine = new Clutch9Engine();
    engine.startMatch("solo", 77_777, true);

    let hitHostile = false;
    let heldDecoy = false;

    for (let step = 0; step < 600; step++) {
      const snap = engine.step(50);
      const p1 = snap.players[0];
      if (!hitHostile) {
        const hostile = p1.nodes.find((n) => n.kind === "hostile" && n.elapsedMs >= 100);
        if (hostile) {
          expect(engine.triggerNode(1, hostile.index)).toBe(true);
          hitHostile = true;
        }
      }
      if (p1.telemetry.decoysHeld > 0) heldDecoy = true;
    }

    const finalSnap = engine.getSnapshot();
    expect(hitHostile).toBe(true);
    expect(heldDecoy).toBe(true);
    expect(finalSnap.players[0].telemetry.score).toBeGreaterThan(0);
    expect(finalSnap.players[0].telemetry.reactionTimesMs.length).toBeGreaterThan(0);
  });

  it("clears Clutch Breach Chains (1->2->3), activates Overdrive, and sends 2P Pressure Surges", () => {
    let surgeTriggered = false;
    const engine = new Clutch9Engine({
      onClutchClear: (_p, mult, sentSurge) => {
        expect(mult).toBeGreaterThanOrEqual(2);
        if (sentSurge) surgeTriggered = true;
      },
    });
    engine.startMatch("duel", 13_337, true);

    for (let t = 0; t < 25_000; t += 50) {
      const snap = engine.step(50);
      const p1 = snap.players[0];
      if (p1.clutchChainIds.length === 3) {
        const nextOrder = p1.clutchProgress + 1;
        const target = p1.nodes.find((n) => n.kind === "clutch" && n.clutchOrder === nextOrder);
        if (target) engine.triggerNode(1, target.index);
      }
    }

    const snap = engine.getSnapshot();
    expect(snap.players[0].telemetry.clutchChainsCleared).toBeGreaterThanOrEqual(1);
    expect(snap.players[0].telemetry.surgesSent).toBeGreaterThanOrEqual(1);
    expect(surgeTriggered).toBe(true);
  });

  it("finishes cleanly at 60.0s and builds a valid Pro Scout Telemetry Card", () => {
    let finished = false;
    const engine = new Clutch9Engine({
      onSessionFinish: () => { finished = true; },
    });
    engine.startMatch("solo", 55_555, true);

    for (let t = 0; t < SESSION_DURATION_MS + 200; t += 50) {
      const snap = engine.step(50);
      if (snap.phase === "playing") {
        const target = snap.players[0].nodes.find((n) => n.kind === "hostile" && n.elapsedMs >= 150);
        if (target) engine.triggerNode(1, target.index);
      }
    }

    const snap = engine.getSnapshot();
    expect(finished).toBe(true);
    expect(snap.phase).toBe("finished");
    expect(snap.remainingMs).toBe(0);

    const card = buildScoutCard(snap.players[0], snap.mode, snap.seed, "pau!");
    expect(card.tag).toBe("PAU");
    expect(card.score).toBeGreaterThan(0);
    expect(card.flickPrecisionPct).toBeGreaterThanOrEqual(0);
    expect(card.flickPrecisionPct).toBeLessThanOrEqual(100);
  });
});
