import "./styles.css";
import { BoothAudioSynth } from "./engine/audio";
import { buildScoutCard, Clutch9Engine, computeMedian } from "./engine/gameEngine";
import { BoothLeaderboardStore } from "./engine/leaderboard";
import type { AppView, BoothChannelMessage, GameMode, LiveBoardTelemetry, MatchSnapshot } from "./engine/types";
import { BoothInputController, P1_LABELS, P2_LABELS } from "./input/controller";
import { Arena3DRenderer, type ProjectedNodeLabel } from "./render/arena3d";

function detectView(): AppView {
  const params = new URLSearchParams(window.location.search);
  if (params.get("board") === "1") return "board";
  if (params.get("booth") === "1") return "booth";
  return "play";
}

function registerOfflineSW(): void {
  if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function mountCrowdBoard(root: HTMLElement, store: BoothLeaderboardStore): void {
  let latestLive: LiveBoardTelemetry | null = null;

  const renderBoard = () => {
    const entries = store.getEntries();
    const totalPlays = store.getTotalPlays();
    const topScore = store.getTopScore();
    const fastest = store.getFastestFlickMs();
    const isLiveFresh = latestLive && Date.now() - latestLive.updatedAt < 4_000 && latestLive.phase === "playing";

    root.innerHTML = `
      <div class="board-shell">
        <div class="board-top">
          <div class="brand-pill">
            <img src="./assets/logo.png" alt="CLUTCH9" />
            <div>
              <div class="brand-title">CLUTCH9 // BOOTH CROWD MONITOR</div>
              <div class="brand-sub">OFFLINE REAL-TIME SYNC · ZERO WI-FI REQUIRED</div>
            </div>
          </div>
          <div class="hud-actions">
            <a class="icon-btn" href="./" style="text-decoration:none">PLAYER CABINET</a>
            <button class="icon-btn" id="btn-export-board">EXPORT JSON</button>
            <button class="icon-btn" id="btn-reset-board">RESET DAILY BOARD</button>
          </div>
        </div>

        <div class="board-kpis">
          <div class="kpi-card">
            <div class="label">DAILY #1 RECORD</div>
            <div class="val" style="color:#ffd166">${topScore.toLocaleString()}</div>
          </div>
          <div class="kpi-card">
            <div class="label">FASTEST FLICK</div>
            <div class="val" style="color:var(--emerald)">${fastest > 0 ? fastest + " ms" : "—"}</div>
          </div>
          <div class="kpi-card">
            <div class="label">BOOTH SESSIONS</div>
            <div class="val">${totalPlays}</div>
          </div>
          <div class="kpi-card">
            <div class="label">SYNC STATUS</div>
            <div class="val" style="font-size:18px;color:${isLiveFresh ? "var(--emerald)" : "var(--cyan-bright)"}">${isLiveFresh ? "LIVE MATCH" : "STANDBY"}</div>
          </div>
        </div>

        ${
          isLiveFresh && latestLive
            ? `
          <div class="live-banner">
            <div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--emerald);letter-spacing:0.12em">● LIVE ON BOOTH CABINET (${latestLive.mode.toUpperCase()})</div>
              <div style="font-size:22px;font-weight:900;font-family:var(--font-mono);margin-top:4px">
                P1: ${latestLive.p1Score.toLocaleString()} pts (${latestLive.p1Multiplier}x · ${latestLive.p1Streak} streak)
                ${latestLive.mode === "duel" ? ` &nbsp;|&nbsp; P2: ${(latestLive.p2Score ?? 0).toLocaleString()} pts (${latestLive.p2Multiplier ?? 1}x)` : ""}
              </div>
            </div>
            <div style="font-family:var(--font-mono);font-size:26px;font-weight:900;color:${latestLive.overtime ? "var(--crimson)" : "var(--cyan-bright)"}">
              ${(latestLive.remainingMs / 1000).toFixed(1)}s
            </div>
          </div>`
            : ""
        }

        <table class="board-table">
          <thead>
            <tr>
              <th>#</th>
              <th>TAG</th>
              <th>RANK</th>
              <th>SCORE</th>
              <th>MEDIAN MS</th>
              <th>PRECISION</th>
              <th>DISCIPLINE</th>
              <th>MODE</th>
            </tr>
          </thead>
          <tbody>
            ${entries
              .slice(0, 10)
              .map(
                (e, i) => `
              <tr class="${i === 0 ? "top1" : ""}">
                <td>#${i + 1}</td>
                <td>${escapeHtml(e.tag)}${e.isSeed ? " <span style='opacity:0.45;font-size:10px'>PRO</span>" : ""}</td>
                <td>${e.rank}</td>
                <td>${e.score.toLocaleString()}</td>
                <td>${e.medianReactionMs > 0 ? e.medianReactionMs + " ms" : "—"}</td>
                <td>${e.flickPrecisionPct}%</td>
                <td>${e.triggerDisciplinePct}%</td>
                <td>${e.mode.toUpperCase()}</td>
              </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById("btn-reset-board")?.addEventListener("click", () => {
      store.resetBoard();
    });
    document.getElementById("btn-export-board")?.addEventListener("click", () => {
      downloadJson(store.exportBoothJson(), "clutch9-booth-telemetry.json");
    });
  };

  store.subscribe((msg: BoothChannelMessage) => {
    if (msg.type === "live") {
      latestLive = msg;
    }
    renderBoard();
  });

  renderBoard();
  window.setInterval(renderBoard, 1_500);
}

function downloadJson(text: string, filename: string): void {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function mountCabinet(root: HTMLElement, view: AppView, store: BoothLeaderboardStore): void {
  const isBoothKiosk = view === "booth";
  const audio = new BoothAudioSynth();
  let lastBroadcastAt = 0;
  let idleResetTimer: number | null = null;
  let scoreSaved = false;
  let lastPhase: MatchSnapshot["phase"] = "attract";

  root.innerHTML = `
    <div class="shell">
      <div class="arena-host" id="arena-host"></div>
      <div class="node-overlay" id="node-overlay"></div>
      <div class="visor-flash" id="visor-flash"></div>

      <div class="hud-top">
        <div class="brand-pill">
          <img src="./assets/logo.png" alt="CLUTCH9" />
          <div>
            <div class="brand-title">CLUTCH9</div>
            <div class="brand-sub">${isBoothKiosk ? "BOOTH KIOSK MODE" : "READ · FLICK · CLUTCH"}</div>
          </div>
        </div>

        <div class="hud-metrics" id="hud-metrics"></div>

        <div class="hud-actions">
          <button class="icon-btn" id="btn-mute" title="Toggle Audio (M)">SFX ON</button>
          <a class="icon-btn" href="./?board=1" target="_blank" rel="noopener" style="text-decoration:none">2ND SCREEN</a>
          <button class="icon-btn" id="btn-home">MENU</button>
        </div>
      </div>

      <div class="pace-wrap" id="pace-wrap" style="display:none">
        <div class="pace-head">
          <span>VS #1 BOOTH CHAMPION</span>
          <span id="pace-delta">0 / 0</span>
        </div>
        <div class="pace-track">
          <div class="pace-fill" id="pace-fill" style="width:0%"></div>
          <div class="pace-ghost" id="pace-ghost" style="left:0%"></div>
        </div>
      </div>

      <div class="callout-bar" id="callout-bar"></div>
      <div class="modal-backdrop" id="modal-root"></div>
    </div>
  `;

  const arenaHost = document.getElementById("arena-host")!;
  const nodeOverlay = document.getElementById("node-overlay")!;
  const visorFlash = document.getElementById("visor-flash")!;
  const hudMetrics = document.getElementById("hud-metrics")!;
  const paceWrap = document.getElementById("pace-wrap")!;
  const paceDelta = document.getElementById("pace-delta")!;
  const paceFill = document.getElementById("pace-fill")!;
  const paceGhost = document.getElementById("pace-ghost")!;
  const calloutBar = document.getElementById("callout-bar")!;
  const modalRoot = document.getElementById("modal-root")!;
  const btnMute = document.getElementById("btn-mute")!;
  const btnHome = document.getElementById("btn-home")!;

  const renderer = new Arena3DRenderer(arenaHost);

  const engine = new Clutch9Engine({
    onHit: (_p, kind, streak) => audio.playHit(kind, streak),
    onDecoyPenalty: () => audio.playDecoyPenalty(),
    onDisciplineBonus: () => audio.playDiscipline(),
    onClutchClear: () => audio.playClutchOverdrive(),
    onOvertimeStart: () => audio.playOvertimePulse(),
    onSessionFinish: (snap) => {
      scoreSaved = false;
      renderFinishModal(snap);
      if (isBoothKiosk) {
        scheduleKioskReset();
      }
    },
  });

  const clearKioskReset = () => {
    if (idleResetTimer !== null) {
      window.clearTimeout(idleResetTimer);
      idleResetTimer = null;
    }
  };

  const scheduleKioskReset = () => {
    clearKioskReset();
    idleResetTimer = window.setTimeout(() => {
      engine.startAttract((Date.now() & 0xffff) + 17);
      renderAttractModal();
    }, 18_000);
  };

  const launchMode = (mode: GameMode) => {
    clearKioskReset();
    scoreSaved = false;
    engine.startMatch(mode, (Date.now() ^ 0x5a9c1f) >>> 0, false);
    renderCountdownModal(engine.getSnapshot());
  };

  const renderAttractModal = () => {
    modalRoot.style.display = "flex";
    const top = store.getEntries()[0];
    modalRoot.innerHTML = `
      <div class="studio-card">
        <div class="hero-head">
          <img class="hero-logo" src="./assets/logo.png" alt="CLUTCH9 Studio Emblem" />
          <div>
            <div class="hero-kicker">CLOUD9 × JETBRAINS · EVENT MINI GAME</div>
            <div class="hero-title">CLUTCH9</div>
            <div class="hero-sub">60-Second 3D Esports Reflex Arena · Daily #1: <strong>${escapeHtml(top.tag)} (${top.score.toLocaleString()})</strong></div>
          </div>
        </div>

        <div class="rule-strip">
          <div class="rule-tile">
            <strong style="color:var(--cyan-bright)">1. FLICK HOSTILES</strong>
            <span>Click, tap, or press QWE/ASD/ZXC inside the golden ring for ms precision bonus.</span>
          </div>
          <div class="rule-tile">
            <strong style="color:var(--amber)">2. HOLD ON DECOYS</strong>
            <span>Amber prisms are flash baits. Hold fire for +150 Trigger Discipline.</span>
          </div>
          <div class="rule-tile">
            <strong style="color:var(--emerald)">3. BREACH CLUTCH</strong>
            <span>Clear 1→2→3 laser chains for 8× Overdrive — and send Pressure Surges in 2P!</span>
          </div>
        </div>

        <div class="cta-grid">
          <button class="btn-primary" id="btn-start-solo">PLAY SOLO ARCADE (60s)</button>
          <button class="btn-secondary" id="btn-start-duel">2P BOOTH DUEL (SPLIT)</button>
        </div>

        <div class="sub-links">
          <span>Controls: Mouse / Touch / QWE-ASD-ZXC (P2: UIO-JKL-M,.) / Gamepad</span>
          <div style="display:flex;gap:12px">
            <a href="./?booth=1">KIOSK MODE</a>
            <a href="./?board=1" target="_blank" rel="noopener">2ND MONITOR BOARD</a>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btn-start-solo")?.addEventListener("click", () => launchMode("solo"));
    document.getElementById("btn-start-duel")?.addEventListener("click", () => launchMode("duel"));
  };

  const renderCountdownModal = (snap: MatchSnapshot) => {
    modalRoot.style.display = "flex";
    const sec = Math.max(1, Math.ceil(snap.countdownMs / 800));
    modalRoot.innerHTML = `
      <div style="text-align:center">
        <div class="hero-kicker">${snap.mode === "duel" ? "2P HEAD-TO-HEAD BOOTH DUEL · IDENTICAL SEEDED WAVES" : "SOLO ARCADE · 60-SECOND REFLEX RUN"}</div>
        <div class="countdown-num">${sec}</div>
      </div>
    `;
  };

  const renderFinishModal = (snap: MatchSnapshot) => {
    modalRoot.style.display = "flex";
    const p1Card = buildScoutCard(snap.players[0], snap.mode, snap.seed, "C9X");
    const p2Card = snap.players[1] ? buildScoutCard(snap.players[1], snap.mode, snap.seed, "P2X") : null;
    const winnerText =
      snap.mode === "duel"
        ? snap.winner === 1
          ? "PLAYER 1 WINS THE BOOTH DUEL!"
          : snap.winner === 2
            ? "PLAYER 2 WINS THE BOOTH DUEL!"
            : "DEAD HEAT — PERFECT TIE!"
        : "PRO SCOUT TELEMETRY CARD";

    modalRoot.innerHTML = `
      <div class="studio-card">
        <div class="scout-header">
          <div>
            <div class="hero-kicker">${winnerText}</div>
            <div class="hero-title" style="font-size:26px">${p1Card.score.toLocaleString()} PTS${p2Card ? ` vs ${p2Card.score.toLocaleString()} PTS` : ""}</div>
          </div>
          <div class="rank-badge">${p1Card.rank}</div>
        </div>

        <div class="scout-grid">
          <div class="scout-cell"><div class="k">MEDIAN REACTION</div><div class="v" style="color:var(--cyan-bright)">${p1Card.medianReactionMs || "—"} ms</div></div>
          <div class="scout-cell"><div class="k">FLICK PRECISION</div><div class="v" style="color:var(--emerald)">${p1Card.flickPrecisionPct}%</div></div>
          <div class="scout-cell"><div class="k">TRIGGER DISCIPLINE</div><div class="v" style="color:var(--amber)">${p1Card.triggerDisciplinePct}%</div></div>
          <div class="scout-cell"><div class="k">PEAK STREAK</div><div class="v">${p1Card.peakStreak}</div></div>
          <div class="scout-cell"><div class="k">CLUTCH CHAINS</div><div class="v" style="color:var(--emerald)">${p1Card.clutchChainsCleared}</div></div>
          <div class="scout-cell"><div class="k">${p2Card ? "SURGES SENT" : "PERFECT FLICKS"}</div><div class="v" style="color:#ffd166">${p2Card ? p1Card.surgesSent : p1Card.perfectFlicks}</div></div>
        </div>

        <div class="tag-row">
          <input id="tag-input" class="tag-input" maxlength="3" value="C9X" aria-label="3-letter arcade tag" />
          <button class="btn-primary" id="btn-save-score" style="flex:1">${scoreSaved ? "SAVED TO BOOTH BOARD ✓" : "POST TO LIVE BOOTH BOARD"}</button>
        </div>

        <div class="cta-grid">
          <button class="btn-primary" id="btn-replay">PLAY AGAIN (${snap.mode.toUpperCase()})</button>
          <button class="btn-secondary" id="btn-switch">${snap.mode === "solo" ? "TRY 2P BOOTH DUEL" : "SWITCH TO SOLO"}</button>
        </div>

        <div class="sub-links">
          <button id="btn-export-run">EXPORT TELEMETRY JSON</button>
          <a href="./?board=1" target="_blank" rel="noopener">VIEW 2ND MONITOR BOARD →</a>
        </div>
      </div>
    `;

    const tagInput = document.getElementById("tag-input") as HTMLInputElement | null;
    const btnSave = document.getElementById("btn-save-score") as HTMLButtonElement | null;
    btnSave?.addEventListener("click", () => {
      if (scoreSaved) return;
      const tag = (tagInput?.value || "C9X").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "C9X";
      store.recordRun(buildScoutCard(snap.players[0], snap.mode, snap.seed, tag));
      if (snap.players[1]) {
        store.recordRun(buildScoutCard(snap.players[1], snap.mode, snap.seed, "P2" + tag.slice(0, 1)));
      }
      scoreSaved = true;
      btnSave.textContent = "POSTED TO LIVE BOOTH BOARD ✓";
      btnSave.disabled = true;
      if (isBoothKiosk) scheduleKioskReset();
    });

    document.getElementById("btn-replay")?.addEventListener("click", () => launchMode(snap.mode));
    document.getElementById("btn-switch")?.addEventListener("click", () => launchMode(snap.mode === "solo" ? "duel" : "solo"));
    document.getElementById("btn-export-run")?.addEventListener("click", () => {
      downloadJson(store.exportBoothJson(), "clutch9-booth-telemetry.json");
    });
  };

  // Pointer interaction on 3D arena
  arenaHost.addEventListener("pointerdown", (ev) => {
    const snap = engine.getSnapshot();
    if (snap.phase !== "playing") return;
    const picked = renderer.pickNode(ev.clientX, ev.clientY);
    if (picked) {
      engine.triggerNode(picked.playerId, picked.nodeIndex);
    }
  });

  btnMute.addEventListener("click", () => {
    const muted = audio.toggleMute();
    btnMute.textContent = muted ? "SFX OFF" : "SFX ON";
  });

  btnHome.addEventListener("click", () => {
    clearKioskReset();
    engine.startAttract((Date.now() & 0xffff) + 9);
    renderAttractModal();
  });

  const controller = new BoothInputController({
    getMode: () => engine.getSnapshot().mode,
    isPlaying: () => engine.getSnapshot().phase === "playing",
    isTypingTag: () => document.activeElement?.id === "tag-input",
    onTriggerNode: (playerId, idx) => engine.triggerNode(playerId, idx),
    onQuickStart: () => {
      const phase = engine.getSnapshot().phase;
      if (phase === "attract" || phase === "finished") launchMode("solo");
    },
    onToggleMute: () => {
      const muted = audio.toggleMute();
      btnMute.textContent = muted ? "SFX OFF" : "SFX ON";
    },
    onRestart: () => {
      const snap = engine.getSnapshot();
      if (snap.phase === "playing" || snap.phase === "finished") launchMode(snap.mode);
    },
  });

  const renderHudAndLabels = (snap: MatchSnapshot, labels: ProjectedNodeLabel[]) => {
    const p1 = snap.players[0].telemetry;
    const p2 = snap.players[1]?.telemetry;
    const secs = (snap.remainingMs / 1000).toFixed(1);
    const p1Med = computeMedian(p1.reactionTimesMs);

    if (snap.mode === "duel" && p2) {
      hudMetrics.innerHTML = `
        <div class="metric-box"><div class="metric-label">P1 SCORE</div><div class="metric-val cyan">${p1.score.toLocaleString()}</div></div>
        <div class="metric-box"><div class="metric-label">TIME</div><div class="metric-val ${snap.overtime ? "crimson" : ""}">${secs}s</div></div>
        <div class="metric-box"><div class="metric-label">P2 SCORE</div><div class="metric-val emerald">${p2.score.toLocaleString()}</div></div>
      `;
      paceWrap.style.display = "none";
    } else {
      hudMetrics.innerHTML = `
        <div class="metric-box"><div class="metric-label">SCORE</div><div class="metric-val cyan">${p1.score.toLocaleString()}</div></div>
        <div class="metric-box"><div class="metric-label">TIME</div><div class="metric-val ${snap.overtime ? "crimson" : ""}">${secs}s</div></div>
        <div class="metric-box"><div class="metric-label">MULT</div><div class="metric-val gold">${p1.multiplier}x</div></div>
        <div class="metric-box"><div class="metric-label">REACTION</div><div class="metric-val emerald">${p1Med > 0 ? p1Med + "ms" : "—"}</div></div>
      `;
      if (snap.phase === "playing") {
        const topScore = Math.max(1, store.getTopScore());
        const pct = Math.min(100, (p1.score / topScore) * 100);
        const ghostPct = Math.min(100, (snap.elapsedMs / snap.durationMs) * 100);
        paceWrap.style.display = "block";
        paceFill.style.width = pct.toFixed(1) + "%";
        paceGhost.style.left = ghostPct.toFixed(1) + "%";
        paceDelta.textContent = `${p1.score.toLocaleString()} / ${topScore.toLocaleString()}`;
      } else {
        paceWrap.style.display = "none";
      }
    }

    // Visor flash
    const flashAlpha = Math.max(p1.visorFlashMs, p2?.visorFlashMs ?? 0) / 340;
    visorFlash.style.opacity = flashAlpha > 0 ? (flashAlpha * 0.85).toFixed(2) : "0";

    // Callouts
    const callouts: string[] = [];
    if (p1.lastCalloutTimerMs > 0 && p1.lastCallout) {
      callouts.push(`<div class="callout-pill ${p1.lastCalloutKind}">${snap.mode === "duel" ? "P1 · " : ""}${escapeHtml(p1.lastCallout)}</div>`);
    }
    if (p2 && p2.lastCalloutTimerMs > 0 && p2.lastCallout) {
      callouts.push(`<div class="callout-pill ${p2.lastCalloutKind}">P2 · ${escapeHtml(p2.lastCallout)}</div>`);
    }
    calloutBar.innerHTML = callouts.join("");

    // Projected 2D badges over 3D nodes
    if (snap.phase === "playing" || snap.phase === "attract") {
      nodeOverlay.innerHTML = labels
        .filter((l) => l.visible)
        .map((l) => {
          const keyLabel = l.playerId === 1 ? P1_LABELS[l.nodeIndex] : P2_LABELS[l.nodeIndex];
          const badge =
            l.kind === "decoy"
              ? `<span class="node-badge decoy">HOLD</span>`
              : l.kind === "clutch"
                ? `<span class="node-badge clutch">#${l.clutchOrder}</span>`
                : l.surgeFromRival
                  ? `<span class="node-badge surge">SURGE</span>`
                  : "";
          return `<div class="node-chip" data-player="${l.playerId}" data-idx="${l.nodeIndex}" data-kind="${l.kind}" data-order="${l.clutchOrder}" style="left:${l.x.toFixed(1)}px;top:${l.y.toFixed(1)}px">${badge}<span class="node-key">${keyLabel}</span></div>`;
        })
        .join("");
    } else {
      nodeOverlay.innerHTML = "";
    }
  };

  renderAttractModal();
  window.addEventListener("resize", () => renderer.resize());
  renderer.resize();

  let prevTs = performance.now();
  const loop = (now: number) => {
    const dt = now - prevTs;
    prevTs = now;
    controller.pollGamepads();
    const snap = engine.step(dt);

    if (snap.phase === "countdown") {
      renderCountdownModal(snap);
    } else if (snap.phase === "playing" && lastPhase !== "playing") {
      modalRoot.style.display = "none";
    }
    lastPhase = snap.phase;

    const labels = renderer.render(snap, dt);
    renderHudAndLabels(snap, labels);

    // Stream live telemetry to Second-Monitor Crowd Board (?board=1) at ~8Hz
    if (now - lastBroadcastAt > 125) {
      lastBroadcastAt = now;
      const p1 = snap.players[0].telemetry;
      const p2 = snap.players[1]?.telemetry;
      store.broadcastLive({
        type: "live",
        mode: snap.mode,
        phase: snap.phase,
        remainingMs: snap.remainingMs,
        overtime: snap.overtime,
        p1Score: p1.score,
        p1Streak: p1.streak,
        p1Multiplier: p1.multiplier,
        p1MedianMs: computeMedian(p1.reactionTimesMs),
        p2Score: p2?.score,
        p2Streak: p2?.streak,
        p2Multiplier: p2?.multiplier,
        updatedAt: Date.now(),
      });
    }

    window.requestAnimationFrame(loop);
  };

  window.requestAnimationFrame(loop);
}

registerOfflineSW();
const appRoot = document.getElementById("app")!;
const view = detectView();
const store = new BoothLeaderboardStore();

if (view === "board") {
  mountCrowdBoard(appRoot, store);
} else {
  mountCabinet(appRoot, view, store);
}
