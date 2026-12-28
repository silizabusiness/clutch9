# CLUTCH9 — JetBrains + AI-Powered Workflow Story

> **Bonus Prize Submission — Best AI-Powered Workflow Story ($1,000 USD)** for the Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 (Category 3: Event Mini Game).

## 1. The Challenge

Event booth mini-games fail in two predictable ways: either they look flashy but break after 10 consecutive players (leaked timers, desynced leaderboards, broken Wi-Fi), or they are rock-solid 2D clickers that fail to draw a crowd on a loud LAN floor. For **CLUTCH9**, we set out to build a **locked-60fps 3D Three.js tactical reflex arena** with **Solo Arcade**, **2P Head-to-Head Split-Arena Duels**, **Zero-Wi-Fi Second-Monitor Leaderboard Sync (`?board=1`)**, **Kiosk Attract Mode (`?booth=1`)**, **Procedural Web Audio**, and a **Python Booth Operations Telemetry CLI** — all verified by automated tests and **JetBrains PyCharm 2025.3** static analysis.

## 2. How JetBrains PyCharm 2025.3 + AI Accelerated the Build

We structured the build as a tight **AI generation → deterministic verification → JetBrains static inspection** loop:

1. **Architecture-first decomposition:** We separated the pure deterministic 60Hz simulation (`src/engine/gameEngine.ts`, `src/engine/prng.ts`) completely from the Three.js WebGL renderer (`src/render/arena3d.ts`) and DOM HUD (`src/main.ts`). This let our AI coding workflow iterate rapidly on 3D lighting, hexagonal node animations, and laser breach chains while Vitest continuously verified wave fairness and scoring math in ~300 ms.
2. **50-Session Consecutive Booth Soak Test (`tests/soak.test.ts`):** Instead of assuming clean resets, we used AI to generate a 50-session back-to-back Solo/2P soak harness that proves zero timer leakage, zero stale state, and bounded `localStorage` growth (capped at top 25 entries) over an 8-hour LAN day.
3. **Shared `.idea/` Run Configurations:** Committing `.idea/runConfigurations/` (`CLUTCH9 Vite Dev Server`, `CLUTCH9 Vitest + 50-Session Soak`, and `CLUTCH9 Booth Ops Python Tests`) kept every frontend and Python verification command one click away inside JetBrains PyCharm 2025.3.
4. **Real PyCharm `inspect.sh` Quality Gate:** We ran PyCharm 2025.3's headless inspection engine (`bin/inspect.sh`) directly against `tools/` before and after refactoring, archiving the machine-readable report at [`docs/jetbrains-inspection.json`](./docs/jetbrains-inspection.json).

## 3. Verified Before/After PyCharm 2025.3 Inspection Results

| PyCharm 2025.3 Inspection | Before Refactor | After Refactor | Concrete Fix Applied |
| --- | ---: | ---: | --- |
| `PyAttributeOutsideInitInspection` | 1 | **0** | Replaced `setUp()` instance attribute with pure `sample_payload()` factory helper in `tools/test_booth_ops.py`. |
| `PyPep8NamingInspection` | 1 | **0** | Eliminated non-PEP8 `setUp` naming warning via functional test fixture. |
| `PyTypeHintsInspection` | 1 | **0** | Updated `argv` signature to explicit `Optional[list[str]]` in `tools/booth_ops.py`. |
| `SpellCheckingInspection` | 1 | **0** | Renamed non-dictionary variable `fastests` → `fastest_values` in `tools/booth_ops.py`. |
| **Total Code Issues** | **4** | **0** | **100% clean across `tools/booth_ops.py` & `tools/test_booth_ops.py`** |

## 4. Verification Summary

- **TypeScript (`tsc --noEmit`):** 0 errors.
- **Vitest Suite (`npm test`):** 7/7 tests passing (deterministic PRNG fairness, flick/decoy/clutch/surge rules, offline BroadcastChannel leaderboard, and **50-session booth soak test**).
- **Python Booth Ops (`unittest`):** 2/2 tests passing + verified CLI Markdown/CSV export.
- **Headless Chromium QA:** 0 console errors, 0 page errors, WebGL 3D rendering verified across Desktop (`1920×1080`) and Mobile (`390×844`, `0px` horizontal overflow).
