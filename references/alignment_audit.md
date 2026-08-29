# Python / Web Alignment Audit

| Feature | Canonical Python T000105 | Web H000105 | Status |
|---|---|---|---|
| Schedule | 30 baseline + 54 adaptation + 6 aftereffect | Same 90 reaches in the same order | Aligned |
| Target assignment | One of eight 45°-spaced directions, fixed per participant | Same portable FNV-1a assignment | Aligned |
| Rotation assignment | ±45°, fixed per participant | Same portable FNV-1a assignment | Aligned |
| Start / target | 0.25°-radius annulus/circle; target at 6° | Same | Aligned |
| Homing | Cursor visible within 2°; hold start for 500 ms | Same | Aligned |
| Movement | Click-free centre-out pointer motion; 500-ms deadline from movement onset | Same | Aligned |
| Feedback | Veridical / rotated / absent outside start | Same | Aligned |
| Endpoint | Stop at physical 6° radius; freeze visible cursor 50 ms | Same | Aligned |
| Too slow | Red message for 750 ms | Same | Aligned |
| Checks | A comprehension check; B attention check after baseline trial 10 | Same prompts, keys, placement, and 30-s deadline | Aligned |
| Analysis | Compensation opposite rotation, baseline correction, outlier rules | Same equations and field names | Aligned |
| Summary | Adaptation first 10 / last 10; all six aftereffect trials | Same | Aligned |
| Trigger transport | PsychoPy serial/mock driver | Browser runtime events | Intentional platform difference |
| Rendering/input | PsychoPy mouse polling in visual-angle coordinates | Pointer Events on calibrated HTML stage | Intentional platform difference |

## Branch audit

- Complete reach: physical endpoint reaches the configured radius, trajectory and angles are retained, and visible feedback freezes for 50 ms.
- Cursor hit/miss: hit is determined from the displayed endpoint relative to the blue target, so direct hand motion misses under rotation while compensation can hit.
- Timeout: movement begins but does not reach the radial endpoint within 500 ms; `completed=false`, `timed_out=true`, and the red message appears.
- No feedback: after leaving the start annulus, the displayed cursor remains hidden while the physical trajectory and endpoint angle continue to be recorded.

No task-specific DOM listener, pointer sampler, coordinate transform, timeout timer, or hit detector is embedded in `src/run_trial.ts`; those behaviors belong to the shared runtime primitive.
