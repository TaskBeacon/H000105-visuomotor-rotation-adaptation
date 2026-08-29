# Web Port Validation Report

Validated on 2026-08-29 against canonical `T000105-visuomotor-rotation-adaptation` and local TAPS v0.2 contracts.

| Check | Result |
|---|---|
| H task TAPS validation | PASS — 5 pass, 0 warn, 0 fail |
| H task and pointer-reach unit tests | PASS — 13/13 targeted tests |
| Scoped strict TypeScript check | PASS |
| Shared runner production build | PASS |
| Browser E2E | PASS — baseline hit, timeout, rotated miss, no-feedback cursor hiding, reduced CSV export |
| Canonical Python gate suite after port | PASS on first attempt |
| Canonical task logic tests | PASS — 4/4 |
| Shared Python runtime regression | PASS — 92/92 |
| Shared web full regression | H000105 tests PASS; 155/157 overall, with two pre-existing unrelated authoring-guard failures in H000097 and H000113 |

The E2E test intercepts only the loaded YAML to shorten the browser run to 2 baseline, 2 adaptation, and 1 aftereffect reach. It preserves formal timing and trial semantics. The committed task configuration remains the canonical 30 / 54 / 6 schedule.
