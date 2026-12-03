export type OperationMode = "DEMO" | "LIVE";

export type AgentAcousticState =
  | "IDLE"
  | "LISTENING"
  | "BARGE_IN"
  | "TOOL_EXEC"
  | "SPEAKING"
  | "READ_BACK_LOCK";

export type BatchGlobalStatus =
  | "IN_PROGRESS"
  | "AWAITING_READBACK"
  | "QA_HOLD"
  | "ALCOA_VERIFIED";

export type CameraSceneId =
  | "drum-p882"
  | "scale-1240"
  | "bin-m104"
  | "pressure-12pa"
  | "bin-m112";

export interface CvLockTag {
  id: string;
  label: string;
  value: string;
  meta: string;
  status: "VERIFIED" | "ACTIVE" | "CAUTION" | "VIOLATION";
  /** Normalized percentages [x, y, w, h] relative to viewport */
  box: [number, number, number, number];
}

export interface LiveCvDetection {
  id: string;
  label: string;
  sublabel: string;
  status: "ok" | "violation" | "info";
  /** Gemini 2D normalized coordinates [ymin, xmin, ymax, xmax] in 0..1000 */
  box_2d: [number, number, number, number];
}

export interface EntityChip {
  key: string;
  value: string;
  tone?: "neutral" | "emerald" | "cobalt" | "amber" | "vermilion";
}

export interface TranscriptEntry {
  id: string;
  timestamp: string;
  speaker: "OPERATOR" | "VAK-GMP" | "SYSTEM";
  languageTag: string;
  text: string;
  englishGloss?: string;
  entities?: EntityChip[];
  interrupted?: boolean;
}

export type EbmrStepStatus =
  | "VERIFIED"
  | "ACTIVE"
  | "AWAITING_READBACK"
  | "QA_HOLD"
  | "QUEUED";

export interface EbmrStep {
  id: string;
  stepNumber: string;
  title: string;
  materialSpec: string;
  lotId?: string;
  targetQty?: string;
  actualQty?: string;
  status: EbmrStepStatus;
  timestamp?: string;
  deltaSec?: string;
  sha256?: string;
  prevHash?: string;
  operatorId?: string;
  qaWitnessId?: string;
  note?: string;
}

export interface StagedReadback {
  stepId: string;
  promptText: string;
  fields: Array<{ label: string; value: string }>;
  progressPct: number;
  awaitingConfirmation: boolean;
}

export interface ToolTraceItem {
  id: string;
  toolName: string;
  argsSummary: string;
  durationMs: number;
  status: "OK" | "WARNING" | "POLICY_BLOCKED" | "RUNNING";
  resultSummary: string;
  policyTag?: string;
  supersededRejected?: string;
  timestamp: string;
}

export interface QaDeviation {
  id: string;
  code: string;
  title: string;
  severity: "CRITICAL" | "MAJOR";
  status: "OPEN_HOLD" | "AUTHORIZED_CLEARED" | "HARD_STOP_MAINTAINED";
  citedRegulation: string;
  citedSop: string;
  hinglishSource: string;
  englishReport: string;
  capturedFrameUrl?: string;
  audioTimestamp: string;
  recommendedLot?: string;
  qaReviewer: string;
  qaBadgeId: string;
  operatorId?: string;
  signatureHex?: string;
  publicKeyFingerprint?: string;
  signedAtUtc?: string;
  signoffDurationS?: number;
  signatureValid?: boolean;
  resolvedAt?: string;
}

export interface BenchmarkMetricStats {
  samples: number;
  p50: number | null;
  p95: number | null;
  min: number | null;
  max: number | null;
  last: number | null;
  unit: string;
}

export interface ChainVerificationReport {
  batch_id: string;
  chain_valid: boolean;
  verified_steps: number;
  broken_at_step: number | null;
  signatures_checked: number;
  all_signatures_valid: boolean;
  status: string;
  tampered_step_no?: number;
}

export interface BenchmarksResponse {
  batch_id: string;
  total_samples: number;
  metrics: Record<string, BenchmarkMetricStats>;
  recent_runs: Array<{
    id: number;
    batch_id: string;
    metric_name: string;
    value: number;
    unit: string;
    created_at: string;
  }>;
  chain_verification: ChainVerificationReport | null;
}

export interface CapaBriefItem {
  id: string;
  timestamp: string;
  category: "MATERIAL_CONTROL" | "HVAC_TELEMETRY" | "ALCOA_READBACK";
  summary: string;
  actionTaken: string;
  status: "OPEN · PENDING QA" | "CLOSED" | "MONITORING";
}

export interface TelemetrySnapshot {
  ttfaMs: number;
  isProcessing: boolean;
  proactiveAudio: boolean;
  noiseGateDb: number;
  hepaNoiseInjected: boolean;
  diffPressurePa: number;
  tempCelsius: number;
  rhPercent: number;
  fpsCount: number;
}

export interface WorkspaceState {
  mode: OperationMode;
  liveConnected: boolean;
  acousticState: AgentAcousticState;
  bargeInSweepActive: boolean;
  batchStatus: BatchGlobalStatus;
  activeScene: CameraSceneId;
  useWebcam: boolean;
  micActive: boolean;
  steps: EbmrStep[];
  stagedReadback: StagedReadback | null;
  cvTags: CvLockTag[];
  liveDetections: LiveCvDetection[];
  transcript: TranscriptEntry[];
  toolTraces: ToolTraceItem[];
  deviation: QaDeviation | null;
  capaBrief: CapaBriefItem[];
  telemetry: TelemetrySnapshot;
  chainValid: boolean;
  brokenAtStep: number | null;
  verifiedSteps: number;
  activeScenario: number;
}
