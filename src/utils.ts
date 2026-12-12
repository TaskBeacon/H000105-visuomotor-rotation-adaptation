import type { ReducedTrialRow, TaskSettings } from "psyflow-web";

export type FeedbackMode = "veridical" | "rotated" | "none";

export interface SettingsView extends TaskSettings {
  [key: string]: unknown;
}

export interface ReachSpec {
  condition_id: "baseline" | "adaptation" | "aftereffect";
  feedback_mode: FeedbackMode;
  target_angle_deg: number;
  rotation_deg: number;
  block_trial_index: number;
  block_trial_count: number;
  global_trial_index: number;
  analysis_phase: "baseline" | "adaptation" | "aftereffect";
  target_position: [number, number];
}

export function normalizeAngleDeg(value: number): number {
  return ((Number(value) + 180) % 360 + 360) % 360 - 180;
}

export function angularDifferenceDeg(value: number, reference: number): number {
  return normalizeAngleDeg(Number(value) - Number(reference));
}

export function polarPoint(radius: number, angleDeg: number): [number, number] {
  const theta = Number(angleDeg) * Math.PI / 180;
  return [Number(radius) * Math.cos(theta), Number(radius) * Math.sin(theta)];
}

export function portableAssignmentHash(text: string): number {
  let value = 2166136261;
  for (const byte of new TextEncoder().encode(text)) {
    value ^= byte;
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value >>> 0;
}

export function participantAssignment(
  subjectId: unknown,
  seed: number,
  targetAngles: number[],
  rotationMagnitude: number
): { target_angle_deg: number; rotation_deg: number } {
  if (targetAngles.length === 0) throw new Error("targetAngles must not be empty");
  const value = portableAssignmentHash(`${seed}|${String(subjectId)}|visuomotor-rotation`);
  const targetIndex = value % targetAngles.length;
  const direction = Math.floor(value / targetAngles.length) % 2 === 0 ? 1 : -1;
  return {
    target_angle_deg: Number(targetAngles[targetIndex]),
    rotation_deg: Number(rotationMagnitude) * direction
  };
}

export function generateReachSpecs(options: {
  target_angle_deg: number;
  rotation_deg: number;
  target_distance: number;
  baseline_trials: number;
  adaptation_trials: number;
  aftereffect_trials: number;
}): Record<ReachSpec["analysis_phase"], ReachSpec[]> {
  const counts = {
    baseline: Number(options.baseline_trials),
    adaptation: Number(options.adaptation_trials),
    aftereffect: Number(options.aftereffect_trials)
  };
  if (Object.values(counts).some((count) => !Number.isInteger(count) || count <= 0)) {
    throw new Error("all reach blocks require at least one trial");
  }
  const modes: Record<ReachSpec["analysis_phase"], FeedbackMode> = {
    baseline: "veridical", adaptation: "rotated", aftereffect: "none"
  };
  const targetPosition = polarPoint(options.target_distance, options.target_angle_deg);
  const output = { baseline: [], adaptation: [], aftereffect: [] } as Record<ReachSpec["analysis_phase"], ReachSpec[]>;
  let globalIndex = 0;
  for (const phase of ["baseline", "adaptation", "aftereffect"] as const) {
    for (let blockIndex = 0; blockIndex < counts[phase]; blockIndex += 1) {
      output[phase].push({
        condition_id: phase,
        feedback_mode: modes[phase],
        target_angle_deg: options.target_angle_deg,
        rotation_deg: options.rotation_deg,
        block_trial_index: blockIndex,
        block_trial_count: counts[phase],
        global_trial_index: globalIndex,
        analysis_phase: phase,
        target_position: [...targetPosition]
      });
      globalIndex += 1;
    }
  }
  return output;
}

export function compensationAngle(handAngle: number, targetAngle: number, rotationDeg: number): number {
  const direction = rotationDeg >= 0 ? 1 : -1;
  return -direction * angularDifferenceDeg(handAngle, targetAngle);
}

function numbers(values: unknown[]): number[] {
  return values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
}

function mean(values: number[]): number | null {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function populationSd(values: number[]): number {
  const average = mean(values) ?? 0;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / Math.max(1, values.length));
}

export function analyzeReachRow(
  current: Record<string, unknown>,
  priorRows: ReducedTrialRow[]
): Record<string, unknown> {
  const hand = typeof current.hand_angle_deg === "number" ? current.hand_angle_deg : null;
  const target = Number(current.target_angle_deg);
  const rotation = Number(current.rotation_deg);
  const phase = String(current.analysis_phase);
  const handError = hand === null ? null : angularDifferenceDeg(hand, target);
  let outlier = current.completed !== true || handError === null;
  if (handError !== null) {
    if (Math.abs(handError) > 90 || (typeof current.movement_time === "number" && current.movement_time > 1)) outlier = true;
    const history = numbers(priorRows
      .filter((row) => row.analysis_phase === phase)
      .map((row) => row.hand_error_deg));
    if (history.length >= 5) {
      const window = history.slice(-5);
      const spread = populationSd(window);
      if (spread > 0 && Math.abs(handError - (mean(window) ?? 0)) > 3 * spread) outlier = true;
    }
  }
  const compensation = hand === null ? null : compensationAngle(hand, target, rotation);
  const baselineValues = numbers(priorRows
    .filter((row) => row.analysis_phase === "baseline" && row.outlier !== true)
    .map((row) => row.compensation_angle_deg));
  if (phase === "baseline" && !outlier && compensation !== null) baselineValues.push(compensation);
  const baselineBias = mean(baselineValues);
  return {
    hand_error_deg: handError,
    compensation_angle_deg: compensation,
    baseline_bias_deg: baselineBias,
    baseline_corrected_angle_deg: outlier || compensation === null || baselineBias === null ? null : compensation - baselineBias,
    outlier
  };
}

export function summarizePhases(rows: ReducedTrialRow[], window = 10) {
  const valid = rows.filter((row) => row.outlier !== true);
  const adaptation = rows.filter((row) => row.analysis_phase === "adaptation");
  const aftereffect = valid.filter((row) => row.analysis_phase === "aftereffect");
  const average = (group: ReducedTrialRow[]) => mean(numbers(group.filter((row) => row.outlier !== true).map((row) => row.baseline_corrected_angle_deg)));
  const width = Math.max(1, Number(window));
  return {
    trial_count: rows.length,
    valid_trial_count: valid.length,
    timeout_count: rows.filter((row) => row.timed_out === true).length,
    early_adaptation_deg: average(adaptation.slice(0, width)),
    late_adaptation_deg: average(adaptation.slice(-width)),
    aftereffect_deg: average(aftereffect)
  };
}

export function formatSummary(rows: ReducedTrialRow[], window = 10): Record<string, string> {
  const summary = summarizePhases(rows, window);
  const angle = (value: number | null) => value === null ? "--" : `${value.toFixed(1)}°`;
  return {
    trial_count: String(summary.trial_count),
    valid_trial_count: String(summary.valid_trial_count),
    timeout_count: String(summary.timeout_count),
    early_adaptation: angle(summary.early_adaptation_deg),
    late_adaptation: angle(summary.late_adaptation_deg),
    aftereffect: angle(summary.aftereffect_deg)
  };
}
