# CLUTCH9 — Methodology & Booth Engineering Write-up

## Problem Statement (Category 3: Event Mini Game)

At live LCS, VCT, and convention booths, Cloud9 needs an interactive experience that:
- Draws spectators from across the aisle within 3 seconds;
- Explains itself visually in 5 seconds with zero staff onboarding;
- Finishes in 60 seconds so the booth queue keeps moving;
- Showcases genuine competitive gaming skills rather than mindless clicking; and
- Runs reliably for 8+ hours **even when convention center Wi-Fi fails**.

## Solution Architecture

1. **Deterministic 60Hz Core (`src/engine/`):** Powered by a Mulberry32 seeded PRNG (`prng.ts`). In **2P Booth Duel**, both players receive identical seeds so every hostile core, flash decoy, and Clutch Breach Chain spawns in the exact same sequence — making head-to-head booth matches 100% fair while adding live **Pressure Surge** counterplay.
2. **3D Studio Range (`src/render/arena3d.ts`):** Built with Three.js using matte obsidian (`#06080D`), brushed dark-titanium hexagonal shutters, smoked-glass cores, shrinking golden precision rings, amber octahedron decoys, and volumetric emerald laser chains. All text/key badges are projected to a razor-sharp 2D DOM overlay for instant readability at any DPI.
3. **Zero-Wi-Fi Multi-Screen Sync (`src/engine/leaderboard.ts`):** Opening `/?board=1` on a second monitor connects automatically via `BroadcastChannel("clutch9-booth-v1")` with `localStorage` + `storage` event fallback. Active player scores, streaks, multipliers, and reaction times stream at ~8 Hz with zero backend or internet dependency.
4. **Universal Controls & Procedural Audio:** Supports Mouse, Touch, 9-Key Keyboard (`QWE/ASD/ZXC` and P2 `UIO/JKL/M,.` / Numpad), and dual USB/Bluetooth Gamepads via the Gamepad API. All sound effects are synthesized procedurally via Web Audio API.
5. **Booth Ops Telemetry CLI (`tools/booth_ops.py`):** Allows Cloud9 event staff to export the day's offline JSON telemetry and generate clean Markdown/CSV KPI reports (total plays, daily #1 record, fastest flick ms, median reaction ms, precision/discipline averages, and 2P duel engagement share).
