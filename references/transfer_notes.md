# Transfer Notes

## Canonical source

`T000105-visuomotor-rotation-adaptation` is authoritative for evidence, participant wording, condition semantics, timing, geometry, trigger codes, exclusions, and outcome definitions. This H repository is derived output.

## Runtime boundary

The port required a shared capability absent from the previous web runtime: click-free centre-out pointer reaching. `psyflow-web` now exposes `StimUnit.capturePointerReach()` / `capture_pointer_reach`, including homing/search visibility, start hold, movement-onset detection, radial completion, veridical/rotated/no-feedback display, endpoint freeze, deadline handling, hit detection, event triggers, and raw trajectories. The TAPS v0.2 Python and web profiles declare the public operation.

## Intentional platform differences

- Browser Pointer Events replace PsychoPy mouse polling.
- Trigger codes are stored as browser event metadata rather than written to a serial device.
- The HTML stage maps configured visual-angle coordinates through the shared calibrated viewport renderer.
- Web data export is provided by the shared runner; Python writes local CSV, log, and settings files.

The scientific schedule, geometry, timing, counterbalancing, scoring, and participant-visible wording remain aligned.
