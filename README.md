<p align="center">
  <img src="./public/assets/logo.png" alt="CLUTCH9 Studio Emblem" width="136" />
</p>

# CLUTCH9 — 3D Esports Reflex Arena

> **Read. Flick. Clutch.** A 60-second, 60fps 3D booth mini-game engineered for the **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** (**Category 3: Event Mini Game** + **Best AI-Powered Workflow Story** bonus).

- **Play Live (Player Cabinet):** https://silizabusiness.github.io/clutch9/
- **Booth Kiosk Mode (Auto-Attract & Reset):** https://silizabusiness.github.io/clutch9/?booth=1
- **Second-Monitor Crowd Leaderboard (Zero Wi-Fi):** https://silizabusiness.github.io/clutch9/?board=1
- **AI Workflow Case Study ($1,000 Bonus):** [`AI_SHOWCASE.md`](./AI_SHOWCASE.md)
- **Booth Engineering Methodology:** [`METHODOLOGY.md`](./METHODOLOGY.md)

---

## Why CLUTCH9 Works on a Live Cloud9 LAN Floor

Fans walking up to a Cloud9 event booth have **5 seconds** to understand a game and **60 seconds** to feel the rush of pro-level competition. **CLUTCH9** replaces generic clickers with a tactile, 100% original 3D obsidian-and-titanium **9-Node Tactical Hologram Range** that measures three real competitive esports skills:

1. **Hostile Cores (Flick Precision & Reaction ms):** Cyan-to-crimson hexagonal nodes emerge from 3D cover with a shrinking golden precision ring. Neutralize inside the golden window for a **PERFECT FLICK** bonus while your real **reaction time in milliseconds** is logged live.
2. **Flash Decoys (Trigger Discipline):** Amber smoked-glass prisms bait impulsive shots. **Hold fire** to earn `+150` Trigger Discipline and protect your streak; shooting a decoy flashes your visor and resets your multiplier.
3. **Clutch Breach Chains (Overdrive & 2P Pressure Surges):** Every 15 seconds (and during the Final 10s **OVERTIME CLUTCH**), three nodes link via volumetric emerald laser beams (`1 → 2 → 3`). Clearing the sequence activates **Clutch Overdrive (`2× → 4× → 8×`)** — and in **2P Booth Duel**, sends an immediate **Pressure Surge** threat onto your rival's arena.

## Complete Booth-Ready Modes

| Mode / URL | Purpose | Key Features |
| --- | --- | --- |
| **Solo Arcade** (`/`) | 60s individual reflex challenge | Mouse, Touch, 9-Key Grid (`QWE/ASD/ZXC` or `1–9`), Gamepad API + live **#1 Champion Ghost Pace Bar** |
| **2P Booth Duel** (`/`) | Head-to-head LAN crowd battle | Side-by-side 3D split arena, **identical seeded waves** for 100% fairness (`QWE/ASD/ZXC` vs `UIO/JKL/M,.` / Numpad / Dual Gamepads) + **Pressure Surge** attacks |
| **Booth Kiosk** (`/?booth=1`) | Unattended 8-hour LAN floor operation | Live 3D AI pro-bot Attract Mode on idle + clean automatic reset 18s after finish |
| **2nd Monitor Board** (`/?board=1`) | Spectator leaderboard on a separate TV | **Zero-Wi-Fi real-time sync** via `BroadcastChannel` + `localStorage` showing Top 10 standings, LIVE NOW player telemetry, and daily fastest flick |
| **Offline PWA** (`sw.js`) | Convention center dead-zone resilience | Caches all assets locally after first visit; zero external servers or copyrighted audio |

## Pro Scout Telemetry Card & Booth Ops CLI

Every 60-second session finishes with a **Pro Scout Telemetry Card** (`S+` to `C` rank, Median Reaction ms, Flick Precision %, Trigger Discipline %, Peak Streak, Clutch Chains) and 3-letter arcade tag posting directly to the live Crowd Monitor. Booth staff can export daily telemetry JSON in one click and run the included Python **Booth Ops CLI** (`tools/booth_ops.py`) to validate exports and generate Markdown/CSV sponsor KPI summaries.

## Quick Start

```bash
npm install
npm run dev       # Local dev server
npm test          # Vitest unit tests + 50-session consecutive booth soak test
npm run build     # Type-check + production bundle in dist/
python3 -m unittest discover -s tools -p 'test_*.py' -v
```

## JetBrains Tooling Used

Built and audited in **JetBrains PyCharm 2025.3 (Build #PY-253.28294.336)** with versioned `.idea/` project configuration, shared Run Configurations (`.idea/runConfigurations/`), and headless static analysis (`bin/inspect.sh`) archived in [`docs/jetbrains-inspection.json`](./docs/jetbrains-inspection.json). Full workflow story in [`AI_SHOWCASE.md`](./AI_SHOWCASE.md).

## License & IP Compliance

Released under the [MIT License](./LICENSE). All 3D geometry, studio logo, procedural Web Audio synthesis, and game mechanics are 100% original with zero Riot Games assets or third-party copyrighted material.
