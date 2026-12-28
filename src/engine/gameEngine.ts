import { SeededRNG } from "./prng";
import type {
  ArenaNode,
  ComputedScoutCard,
  EngineEvents,
  GameMode,
  MatchSnapshot,
  PlayerArenaState,
  PlayerTelemetry,
  ProRank,
  SessionPhase,
} from "./types";

export const SESSION_DURATION_MS = 60_000;
export const COUNTDOWN_DURATION_MS = 2_400;
export const OVERTIME_THRESHOLD_MS = 10_000;

function createEmptyNodes(): ArenaNode[] {
  return Array.from({ length: 9 }, (_, index) => ({
    index,
    kind: "empty",
    spawnTimeMs: 0,
    durationMs: 0,
    elapsedMs: 0,
    goldenWindowMs: 0,
    clutchOrder: 0,
    surgeFromRival: false,
    hitFeedback: "none",
    feedbackTimerMs: 0,
  }));
}

function createEmptyTelemetry(): PlayerTelemetry {
  return {
    score: 0,
    streak: 0,
    peakStreak: 0,
    multiplier: 1,
    overdriveTimerMs: 0,
    hostilesSpawned: 0,
    hostilesHit: 0,
    perfectFlicks: 0,
    misses: 0,
    decoysSpawned: 0,
    decoysHeld: 0,
    decoysShot: 0,
    clutchChainsSpawned: 0,
    clutchChainsCleared: 0,
    surgesSent: 0,
    reactionTimesMs: [],
    visorFlashMs: 0,
    lastCallout: "",
    lastCalloutKind: "cyan",
    lastCalloutTimerMs: 0,
  };
}

function createPlayerState(playerId: 1 | 2): PlayerArenaState {
  return {
    playerId,
    nodes: createEmptyNodes(),
    telemetry: createEmptyTelemetry(),
    clutchChainIds: [],
    clutchProgress: 0,
    nextSpawnMs: 350,
    nextClutchAtMs: 14_000,
    pendingSurges: 0,
    aiCooldownMs: 280,
  };
}

export function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? Math.round(sorted[mid])
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function computeProRank(score: number, precisionPct: number, disciplinePct: number): ProRank {
  const composite = score + precisionPct * 28 + disciplinePct * 16;
  if (score >= 14_500 || composite >= 18_000) return "S+";
  if (score >= 10_500 || composite >= 13_500) return "S";
  if (score >= 7_200 || composite >= 9_800) return "A";
  if (score >= 4_200 || composite >= 6_500) return "B";
  return "C";
}

export function buildScoutCard(
  player: PlayerArenaState,
  mode: GameMode,
  seed: number,
  tag = "C9X",
  timestamp = new Date().toISOString(),
): ComputedScoutCard {
  const t = player.telemetry;
  const totalShots = t.hostilesHit + t.misses + t.decoysShot;
  const flickPrecisionPct =
    totalShots > 0 ? Math.round((t.hostilesHit / totalShots) * 100) : 0;
  const decoysResolved = t.decoysHeld + t.decoysShot;
  const triggerDisciplinePct =
    decoysResolved > 0 ? Math.round((t.decoysHeld / decoysResolved) * 100) : 100;
  const medianReactionMs = computeMedian(t.reactionTimesMs);
  const fastestReactionMs =
    t.reactionTimesMs.length > 0 ? Math.round(Math.min(...t.reactionTimesMs)) : 0;

  return {
    playerId: player.playerId,
    tag: tag.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "C9X",
    score: t.score,
    rank: computeProRank(t.score, flickPrecisionPct, triggerDisciplinePct),
    medianReactionMs,
    fastestReactionMs,
    flickPrecisionPct,
    triggerDisciplinePct,
    peakStreak: t.peakStreak,
    clutchChainsCleared: t.clutchChainsCleared,
    perfectFlicks: t.perfectFlicks,
    surgesSent: t.surgesSent,
    mode,
    timestamp,
    seed,
  };
}

export class Clutch9Engine {
  private mode: GameMode = "solo";
  private phase: SessionPhase = "attract";
  private seed = 9001;
  private elapsedMs = 0;
  private countdownMs = 0;
  private overtimeTriggered = false;
  private players: [PlayerArenaState] | [PlayerArenaState, PlayerArenaState] = [
    createPlayerState(1),
  ];
  private rngs: SeededRNG[] = [new SeededRNG(9001)];
  private events: EngineEvents;

  constructor(events: EngineEvents = {}) {
    this.events = events;
    this.startAttract(9001);
  }

  startAttract(seed = 9001): void {
    this.mode = "solo";
    this.phase = "attract";
    this.seed = seed >>> 0;
    this.elapsedMs = 0;
    this.countdownMs = 0;
    this.overtimeTriggered = false;
    this.players = [createPlayerState(1)];
    this.rngs = [new SeededRNG(this.seed)];
  }

  startMatch(mode: GameMode, seed = (Date.now() ^ 0x5a9c1f) >>> 0, skipCountdown = false): void {
    this.mode = mode;
    this.seed = seed >>> 0;
    this.elapsedMs = 0;
    this.overtimeTriggered = false;
    this.countdownMs = skipCountdown ? 0 : COUNTDOWN_DURATION_MS;
    this.phase = skipCountdown ? "playing" : "countdown";

    if (mode === "duel") {
      this.players = [createPlayerState(1), createPlayerState(2)];
      // Identical seed for both players ensures 100% fair wave sequence in 2P Booth Duels
      this.rngs = [new SeededRNG(this.seed), new SeededRNG(this.seed)];
    } else {
      this.players = [createPlayerState(1)];
      this.rngs = [new SeededRNG(this.seed)];
    }
  }

  getSnapshot(): MatchSnapshot {
    const remainingMs =
      this.phase === "playing"
        ? Math.max(0, SESSION_DURATION_MS - this.elapsedMs)
        : this.phase === "finished"
          ? 0
          : SESSION_DURATION_MS;

    let winner: 0 | 1 | 2 = 0;
    if (this.mode === "duel" && this.players.length === 2) {
      const s1 = this.players[0].telemetry.score;
      const s2 = this.players[1].telemetry.score;
      winner = s1 > s2 ? 1 : s2 > s1 ? 2 : 0;
    }

    return {
      mode: this.mode,
      phase: this.phase,
      seed: this.seed,
      durationMs: SESSION_DURATION_MS,
      elapsedMs: this.elapsedMs,
      remainingMs,
      countdownMs: this.countdownMs,
      overtime: this.phase === "playing" && remainingMs <= OVERTIME_THRESHOLD_MS,
      players: this.players,
      winner,
    };
  }

  step(rawDtMs: number): MatchSnapshot {
    const dtMs = Math.min(Math.max(rawDtMs, 0), 100);
    if (dtMs === 0) return this.getSnapshot();

    if (this.phase === "countdown") {
      this.countdownMs = Math.max(0, this.countdownMs - dtMs);
      if (this.countdownMs === 0) {
        this.phase = "playing";
      }
      return this.getSnapshot();
    }

    if (this.phase === "finished") {
      for (const p of this.players) {
        this.decayFeedback(p, dtMs);
      }
      return this.getSnapshot();
    }

    this.elapsedMs += dtMs;

    if (this.phase === "playing") {
      const remainingMs = SESSION_DURATION_MS - this.elapsedMs;
      if (!this.overtimeTriggered && remainingMs <= OVERTIME_THRESHOLD_MS && remainingMs > 0) {
        this.overtimeTriggered = true;
        this.events.onOvertimeStart?.();
        for (const p of this.players) {
          this.setCallout(p, "OVERTIME CLUTCH // 10s", "emerald");
          if (p.clutchChainIds.length === 0) {
            p.nextClutchAtMs = this.elapsedMs + 400;
          }
        }
      }
      if (this.elapsedMs >= SESSION_DURATION_MS) {
        this.elapsedMs = SESSION_DURATION_MS;
        this.phase = "finished";
        const snap = this.getSnapshot();
        this.events.onSessionFinish?.(snap);
        return snap;
      }
    } else if (this.phase === "attract" && this.elapsedMs >= 45_000) {
      // Loop attract seamlessly forever without unbounded growth
      this.startAttract((this.seed + 137) >>> 0);
      return this.getSnapshot();
    }

    for (let i = 0; i < this.players.length; i++) {
      this.stepPlayer(this.players[i], this.rngs[i], dtMs, this.phase === "attract");
    }

    return this.getSnapshot();
  }

  triggerNode(playerId: 1 | 2, nodeIndex: number): boolean {
    if (this.phase !== "playing" && this.phase !== "attract") return false;
    if (nodeIndex < 0 || nodeIndex > 8) return false;
    const player = this.players.find((p) => p.playerId === playerId);
    if (!player) return false;

    const node = player.nodes[nodeIndex];
    const t = player.telemetry;

    if (node.kind === "empty") {
      t.misses += 1;
      t.streak = 0;
      t.multiplier = t.overdriveTimerMs > 0 ? 2 : 1;
      node.hitFeedback = "miss";
      node.feedbackTimerMs = 240;
      this.setCallout(player, "MISS", "crimson");
      this.events.onMiss?.(playerId);
      return false;
    }

    if (node.kind === "decoy") {
      t.decoysShot += 1;
      t.streak = 0;
      t.multiplier = 1;
      t.overdriveTimerMs = 0;
      t.score = Math.max(0, t.score - 120);
      t.visorFlashMs = 340;
      this.clearNode(node, "decoy", 360);
      this.setCallout(player, "DECOY BAIT // -120", "amber");
      this.events.onDecoyPenalty?.(playerId);
      return false;
    }

    if (node.kind === "hostile") {
      const reactionMs = Math.max(60, Math.round(node.elapsedMs));
      t.reactionTimesMs.push(reactionMs);
      t.hostilesHit += 1;
      t.streak += 1;
      if (t.streak > t.peakStreak) t.peakStreak = t.streak;
      this.updateMultiplier(player);

      const isPerfect = node.elapsedMs <= node.goldenWindowMs;
      const basePoints = isPerfect ? 220 : 120;
      const speedBonus = Math.max(0, Math.round((node.durationMs - node.elapsedMs) * 0.08));
      const surgeBonus = node.surgeFromRival ? 90 : 0;
      const gained = (basePoints + speedBonus + surgeBonus) * t.multiplier;
      t.score += gained;
      if (isPerfect) t.perfectFlicks += 1;

      this.clearNode(node, isPerfect ? "perfect" : "good", 300);
      this.setCallout(
        player,
        isPerfect ? `PERFECT ${reactionMs}ms +${gained}` : `FLICK ${reactionMs}ms +${gained}`,
        isPerfect ? "gold" : "cyan",
      );
      this.events.onHit?.(playerId, isPerfect ? "perfect" : "good", t.streak, reactionMs);
      return true;
    }

    if (node.kind === "clutch") {
      const expectedOrder = player.clutchProgress + 1;
      if (node.clutchOrder !== expectedOrder) {
        t.misses += 1;
        this.setCallout(player, `SEQ #${expectedOrder} FIRST`, "amber");
        this.events.onMiss?.(playerId);
        return false;
      }

      const reactionMs = Math.max(60, Math.round(node.elapsedMs));
      t.reactionTimesMs.push(reactionMs);
      t.hostilesHit += 1;
      t.streak += 1;
      if (t.streak > t.peakStreak) t.peakStreak = t.streak;
      player.clutchProgress += 1;
      this.clearNode(node, "clutch", 340);

      if (player.clutchProgress >= 3) {
        player.clutchChainIds = [];
        player.clutchProgress = 0;
        t.clutchChainsCleared += 1;
        t.overdriveTimerMs = 6_500;
        t.multiplier = Math.min(8, Math.max(2, t.multiplier * 2));
        const bonus = 500 * t.multiplier;
        t.score += bonus;

        let sentSurge = false;
        if (this.mode === "duel" && this.players.length === 2) {
          const rival = this.players.find((p) => p.playerId !== playerId);
          if (rival) {
            rival.pendingSurges += 2;
            t.surgesSent += 1;
            sentSurge = true;
            this.setCallout(rival, "INCOMING PRESSURE SURGE!", "crimson");
          }
        }

        this.setCallout(
          player,
          sentSurge
            ? `CLUTCH OVERDRIVE ${t.multiplier}x // SURGE SENT!`
            : `CLUTCH OVERDRIVE ${t.multiplier}x +${bonus}`,
          "emerald",
        );
        this.events.onClutchClear?.(playerId, t.multiplier, sentSurge);
      } else {
        const gained = 160 * t.multiplier;
        t.score += gained;
        this.setCallout(player, `BREACH ${player.clutchProgress}/3 +${gained}`, "emerald");
        this.events.onHit?.(playerId, "clutch", t.streak, reactionMs);
      }
      return true;
    }

    return false;
  }

  private stepPlayer(player: PlayerArenaState, rng: SeededRNG, dtMs: number, isAttract: boolean): void {
    const t = player.telemetry;
    this.decayFeedback(player, dtMs);

    if (t.overdriveTimerMs > 0) {
      t.overdriveTimerMs = Math.max(0, t.overdriveTimerMs - dtMs);
      if (t.overdriveTimerMs === 0) {
        this.updateMultiplier(player);
      }
    }

    // Age active nodes
    let clutchExpired = false;
    for (const node of player.nodes) {
      if (node.kind === "empty") continue;
      node.elapsedMs += dtMs;
      if (node.elapsedMs >= node.durationMs) {
        if (node.kind === "decoy") {
          t.decoysHeld += 1;
          const bonus = 150 * t.multiplier;
          t.score += bonus;
          this.clearNode(node, "discipline", 260);
          this.setCallout(player, `DISCIPLINE +${bonus}`, "cyan");
          this.events.onDisciplineBonus?.(player.playerId);
        } else if (node.kind === "clutch") {
          clutchExpired = true;
          this.clearNode(node, "miss", 220);
        } else {
          t.misses += 1;
          t.streak = 0;
          this.updateMultiplier(player);
          this.clearNode(node, "miss", 240);
          this.events.onMiss?.(player.playerId);
        }
      }
    }

    if (clutchExpired) {
      for (const id of player.clutchChainIds) {
        if (player.nodes[id].kind === "clutch") {
          this.clearNode(player.nodes[id], "miss", 200);
        }
      }
      player.clutchChainIds = [];
      player.clutchProgress = 0;
    }

    // Process incoming 2P Pressure Surges immediately
    if (player.pendingSurges > 0) {
      const empty = player.nodes.filter((n) => n.kind === "empty");
      if (empty.length > 0) {
        const slot = rng.pick(empty);
        this.spawnHostile(player, slot, 1_050, true);
        player.pendingSurges -= 1;
      }
    }

    // Spawn Clutch Breach Chain every 15s (and during Overtime)
    if (player.clutchChainIds.length === 0 && this.elapsedMs >= player.nextClutchAtMs) {
      const empty = player.nodes.filter((n) => n.kind === "empty");
      if (empty.length >= 3) {
        const chosen: ArenaNode[] = [];
        const pool = [...empty];
        for (let k = 0; k < 3; k++) {
          const idx = rng.int(0, pool.length - 1);
          chosen.push(pool.splice(idx, 1)[0]);
        }
        player.clutchChainIds = chosen.map((c) => c.index);
        player.clutchProgress = 0;
        t.clutchChainsSpawned += 1;
        const fuseMs = this.overtimeTriggered ? 2_250 : 2_550;
        chosen.forEach((node, idx) => {
          node.kind = "clutch";
          node.spawnTimeMs = this.elapsedMs;
          node.durationMs = fuseMs;
          node.elapsedMs = 0;
          node.goldenWindowMs = 650;
          node.clutchOrder = idx + 1;
          node.surgeFromRival = false;
        });
        this.setCallout(player, "CLUTCH CHAIN // 1 → 2 → 3", "emerald");
        player.nextClutchAtMs = this.elapsedMs + (this.overtimeTriggered ? 6_500 : 14_500);
      }
    }

    // Standard wave pacing (ramps cleanly across the 60s run)
    if (this.elapsedMs >= player.nextSpawnMs) {
      const progress = Math.min(1, this.elapsedMs / SESSION_DURATION_MS);
      const maxActive = this.overtimeTriggered ? 4 : progress > 0.45 ? 3 : 2;
      const activeCount = player.nodes.filter((n) => n.kind !== "empty").length;

      if (activeCount < maxActive) {
        const empty = player.nodes.filter((n) => n.kind === "empty");
        if (empty.length > 0) {
          const slot = rng.pick(empty);
          const decoyChance = progress < 0.15 ? 0.16 : 0.25;
          if (rng.next() < decoyChance) {
            slot.kind = "decoy";
            slot.spawnTimeMs = this.elapsedMs;
            slot.durationMs = Math.round(1_250 - progress * 220);
            slot.elapsedMs = 0;
            slot.goldenWindowMs = 0;
            slot.clutchOrder = 0;
            slot.surgeFromRival = false;
            t.decoysSpawned += 1;
          } else {
            const ttl = Math.round(1_550 - progress * 460);
            this.spawnHostile(player, slot, ttl, false);
          }
        }
      }

      const baseInterval = this.overtimeTriggered ? 420 : Math.round(780 - progress * 280);
      player.nextSpawnMs = this.elapsedMs + baseInterval + rng.int(-50, 90);
    }

    // Deterministic AI pro-bot for Attract / Kiosk mode
    if (isAttract) {
      player.aiCooldownMs -= dtMs;
      if (player.aiCooldownMs <= 0) {
        const nextClutch = player.nodes.find(
          (n) => n.kind === "clutch" && n.clutchOrder === player.clutchProgress + 1 && n.elapsedMs >= 210,
        );
        const readyHostile = player.nodes
          .filter((n) => n.kind === "hostile" && n.elapsedMs >= 230)
          .sort((a, b) => b.elapsedMs - a.elapsedMs)[0];
        const target = nextClutch || readyHostile;
        if (target) {
          this.triggerNode(player.playerId, target.index);
          player.aiCooldownMs = rng.int(175, 290);
        } else {
          player.aiCooldownMs = 90;
        }
      }
    }
  }

  private spawnHostile(player: PlayerArenaState, slot: ArenaNode, durationMs: number, surgeFromRival: boolean): void {
    slot.kind = "hostile";
    slot.spawnTimeMs = this.elapsedMs;
    slot.durationMs = durationMs;
    slot.elapsedMs = 0;
    slot.goldenWindowMs = Math.round(durationMs * 0.42);
    slot.clutchOrder = 0;
    slot.surgeFromRival = surgeFromRival;
    player.telemetry.hostilesSpawned += 1;
  }

  private clearNode(node: ArenaNode, feedback: ArenaNode["hitFeedback"], timerMs: number): void {
    node.kind = "empty";
    node.elapsedMs = 0;
    node.durationMs = 0;
    node.goldenWindowMs = 0;
    node.clutchOrder = 0;
    node.surgeFromRival = false;
    node.hitFeedback = feedback;
    node.feedbackTimerMs = timerMs;
  }

  private updateMultiplier(player: PlayerArenaState): void {
    const t = player.telemetry;
    const streakTier = t.streak >= 16 ? 4 : t.streak >= 8 ? 2 : 1;
    const overdriveFloor = t.overdriveTimerMs > 0 ? 2 : 1;
    t.multiplier = Math.min(8, Math.max(streakTier, overdriveFloor, t.overdriveTimerMs > 0 ? t.multiplier : 1));
  }

  private setCallout(player: PlayerArenaState, text: string, kind: PlayerTelemetry["lastCalloutKind"]): void {
    player.telemetry.lastCallout = text;
    player.telemetry.lastCalloutKind = kind;
    player.telemetry.lastCalloutTimerMs = 1_100;
  }

  private decayFeedback(player: PlayerArenaState, dtMs: number): void {
    const t = player.telemetry;
    if (t.visorFlashMs > 0) t.visorFlashMs = Math.max(0, t.visorFlashMs - dtMs);
    if (t.lastCalloutTimerMs > 0) {
      t.lastCalloutTimerMs = Math.max(0, t.lastCalloutTimerMs - dtMs);
      if (t.lastCalloutTimerMs === 0) t.lastCallout = "";
    }
    for (const node of player.nodes) {
      if (node.feedbackTimerMs > 0) {
        node.feedbackTimerMs = Math.max(0, node.feedbackTimerMs - dtMs);
        if (node.feedbackTimerMs === 0) node.hitFeedback = "none";
      }
    }
  }
}
