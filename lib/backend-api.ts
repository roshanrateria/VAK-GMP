import {
  BatchGlobalStatus,
  BenchmarksResponse,
  ChainVerificationReport,
  EbmrStep,
  EbmrStepStatus,
  QaDeviation,
  StagedReadback,
  WorkspaceState,
} from "@/lib/types";

const DEFAULT_BACKEND_HTTP_BASE = (
  process.env.NEXT_PUBLIC_BACKEND_HTTP_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const DEFAULT_BACKEND_WS_BASE = (
  process.env.NEXT_PUBLIC_BACKEND_WS_URL || "ws://127.0.0.1:8000/ws/live"
).replace(/\/+$/, "");

export interface RuntimeConfig {
  httpUrl: string;
  wsUrl: string;
}

let cachedRuntimeConfig: RuntimeConfig | null = null;
let runtimeConfigPromise: Promise<RuntimeConfig> | null = null;

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  if (cachedRuntimeConfig) return cachedRuntimeConfig;
  if (typeof window === "undefined") {
    return {
      httpUrl: DEFAULT_BACKEND_HTTP_BASE,
      wsUrl: DEFAULT_BACKEND_WS_BASE,
    };
  }
  if (!runtimeConfigPromise) {
    runtimeConfigPromise = fetch("/api/runtime-config", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("runtime-config fetch failed");
        const data = (await res.json()) as Partial<RuntimeConfig>;
        const resolved: RuntimeConfig = {
          httpUrl: String(data.httpUrl || DEFAULT_BACKEND_HTTP_BASE).replace(
            /\/+$/,
            ""
          ),
          wsUrl: String(data.wsUrl || DEFAULT_BACKEND_WS_BASE).replace(
            /\/+$/,
            ""
          ),
        };
        cachedRuntimeConfig = resolved;
        return resolved;
      })
      .catch(() => {
        const fallback: RuntimeConfig = {
          httpUrl: DEFAULT_BACKEND_HTTP_BASE,
          wsUrl: DEFAULT_BACKEND_WS_BASE,
        };
        cachedRuntimeConfig = fallback;
        return fallback;
      });
  }
  return runtimeConfigPromise;
}

export function getBackendHttpBase(): string {
  return cachedRuntimeConfig?.httpUrl ?? DEFAULT_BACKEND_HTTP_BASE;
}

export interface BackendEbmrEntry {
  id: string;
  batch_id: string;
  step_no: number;
  title: string;
  material_spec: string;
  lot_id: string | null;
  target_qty: string | null;
  actual_qty: string | null;
  net_weight_kg: number | null;
  status: EbmrStepStatus;
  spoken_summary: string | null;
  staged_readback: StagedReadback | null;
  operator_id: string | null;
  qa_witness_id: string | null;
  note: string | null;
  prev_hash: string | null;
  sha256_hash: string | null;
  delta_sec: string | null;
  sealed_at: string | null;
  timestamp: string | null;
}

export interface BackendDeviation {
  id: string;
  code: string;
  batch_id: string;
  reason_code: string;
  title: string;
  severity: "CRITICAL" | "MAJOR";
  status: "OPEN_HOLD" | "AUTHORIZED_CLEARED" | "HARD_STOP_MAINTAINED";
  cited_regulation: string;
  cited_sop: string;
  hinglish_source: string;
  english_report: string;
  recommended_lot: string | null;
  approved_replacement_lot: string | null;
  qa_reviewer: string;
  qa_badge_id: string;
  operator_id?: string | null;
  signature_hex?: string | null;
  public_key_fingerprint?: string | null;
  signed_at_utc?: string | null;
  signoff_duration_s?: number | null;
  signature_algorithm?: string | null;
  signature_valid?: boolean;
  audio_timestamp: string;
  created_at: string;
  resolved_at: string | null;
}

export interface BackendTelemetry {
  suite_id: string;
  opc_node: string;
  diff_pressure_pa: number;
  min_limit_pa: number;
  temp_c: number;
  rh_pct: number;
  in_spec: boolean;
  status: string;
  updated_at: string;
}

export interface BackendBatchSnapshot {
  batch: {
    id: string;
    product_name: string;
    suite_id: string;
    grade: string;
    status: BatchGlobalStatus;
    updated_at: string;
  };
  ebmr_entries: BackendEbmrEntry[];
  staged_readback: StagedReadback | null;
  deviations: BackendDeviation[];
  active_deviation: BackendDeviation | null;
  telemetry: BackendTelemetry;
  chain_valid: boolean;
  verified_steps: number;
  broken_at_step: number | null;
}

export interface AuthorizeDeviationBody {
  decision: "AUTHORIZE_LOT_SWAP" | "MAINTAIN_HARD_STOP";
  approved_replacement_lot?: string;
  qa_manager_id?: string;
  qa_manager_name?: string;
  operator_id?: string;
  qa_pin: string;
  restore_pressure_pa?: number;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const { httpUrl } = await loadRuntimeConfig();
  const res = await fetch(`${httpUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Backend ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export async function fetchBatchSnapshot(
  batchId = "B-409"
): Promise<BackendBatchSnapshot> {
  return requestJson<BackendBatchSnapshot>(
    `/api/batches/${encodeURIComponent(batchId)}`
  );
}

export async function resetBatch(
  batchId = "B-409"
): Promise<BackendBatchSnapshot> {
  return requestJson<BackendBatchSnapshot>(
    `/api/batches/${encodeURIComponent(batchId)}/reset`,
    { method: "POST" }
  );
}

export async function undoStagedReadback(
  batchId: string,
  stagedId: string
): Promise<BackendBatchSnapshot> {
  return requestJson<BackendBatchSnapshot>(
    `/api/batches/${encodeURIComponent(batchId)}/staged/${encodeURIComponent(
      stagedId
    )}/undo`,
    { method: "POST" }
  );
}

export async function authorizeDeviation(
  deviationId: string,
  body: AuthorizeDeviationBody
): Promise<{ deviation: BackendDeviation; snapshot: BackendBatchSnapshot }> {
  return requestJson<{
    deviation: BackendDeviation;
    snapshot: BackendBatchSnapshot;
  }>(`/api/deviations/${encodeURIComponent(deviationId)}/authorize`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function overrideScadaPressure(
  suiteId: string,
  diffPressurePa: number,
  batchId = "B-409"
): Promise<BackendTelemetry> {
  return requestJson<BackendTelemetry>("/connectors/scada/override", {
    method: "POST",
    body: JSON.stringify({
      suite_id: suiteId,
      diff_pressure_pa: diffPressurePa,
      batch_id: batchId,
    }),
  });
}

export async function fetchBenchmarks(
  batchId = "B-409"
): Promise<BenchmarksResponse> {
  return requestJson<BenchmarksResponse>(
    `/api/benchmarks?batch_id=${encodeURIComponent(batchId)}`
  );
}

export async function verifyBatchChainApi(
  batchId = "B-409"
): Promise<ChainVerificationReport> {
  return requestJson<ChainVerificationReport>(
    `/api/batches/${encodeURIComponent(batchId)}/verify-chain`
  );
}

export async function simulateBatchTamper(
  batchId = "B-409"
): Promise<ChainVerificationReport & { snapshot: BackendBatchSnapshot }> {
  return requestJson<ChainVerificationReport & { snapshot: BackendBatchSnapshot }>(
    `/api/batches/${encodeURIComponent(batchId)}/simulate-tamper`,
    { method: "POST" }
  );
}

export function getAuditExportUrl(batchId = "B-409"): string {
  return `${getBackendHttpBase()}/api/batches/${encodeURIComponent(batchId)}/audit-export`;
}

export async function verifyDeviationSignature(deviationId: string): Promise<{
  deviation_id: string;
  signature_valid: boolean;
  algorithm: string;
  witnesses: string[];
  public_key_fingerprint: string;
  signed_at_utc: string | null;
  signoff_duration_s: number | null;
}> {
  return requestJson(`/api/deviations/${encodeURIComponent(deviationId)}/verify-signature`, {
    method: "POST",
  });
}

function mapDeviation(
  dev: BackendDeviation | null,
  prevDeviation: QaDeviation | null,
  captureFrame?: () => string | undefined
): QaDeviation | null {
  if (!dev) return null;
  const existingFrame =
    prevDeviation && prevDeviation.id === dev.id
      ? prevDeviation.capturedFrameUrl
      : undefined;
  return {
    id: dev.id,
    code: dev.code,
    title: dev.title,
    severity: dev.severity,
    status: dev.status,
    citedRegulation: dev.cited_regulation,
    citedSop: dev.cited_sop,
    hinglishSource: dev.hinglish_source,
    englishReport: dev.english_report,
    capturedFrameUrl: existingFrame ?? captureFrame?.(),
    audioTimestamp: dev.audio_timestamp,
    recommendedLot: dev.recommended_lot ?? undefined,
    qaReviewer: dev.qa_reviewer,
    qaBadgeId: dev.qa_badge_id,
    operatorId: dev.operator_id ?? undefined,
    signatureHex: dev.signature_hex ?? undefined,
    publicKeyFingerprint: dev.public_key_fingerprint ?? undefined,
    signedAtUtc: dev.signed_at_utc ?? undefined,
    signoffDurationS: dev.signoff_duration_s ?? undefined,
    signatureValid: dev.signature_valid,
    resolvedAt: dev.resolved_at ?? undefined,
  };
}

export function mapSnapshotToWorkspacePatch(
  snapshot: BackendBatchSnapshot,
  prev: WorkspaceState,
  captureFrame?: () => string | undefined
): Partial<WorkspaceState> {
  const steps: EbmrStep[] = snapshot.ebmr_entries.map((entry) => ({
    id: entry.id,
    stepNumber: String(entry.step_no).padStart(2, "0"),
    title: entry.title,
    materialSpec: entry.material_spec,
    lotId: entry.lot_id
      ? entry.lot_id.startsWith("Lot ") || entry.lot_id === "SUITE-04"
        ? entry.lot_id
        : `Lot ${entry.lot_id}`
      : undefined,
    targetQty: entry.target_qty ?? undefined,
    actualQty: entry.actual_qty ?? undefined,
    status: entry.status,
    timestamp: entry.timestamp ?? undefined,
    deltaSec: entry.delta_sec ?? undefined,
    sha256: entry.sha256_hash ?? undefined,
    prevHash: entry.prev_hash ?? undefined,
    operatorId: entry.operator_id ?? undefined,
    qaWitnessId: entry.qa_witness_id ?? undefined,
    note: entry.note ?? undefined,
  }));

  return {
    batchStatus: snapshot.batch.status,
    steps,
    stagedReadback: snapshot.staged_readback ?? null,
    deviation: mapDeviation(
      snapshot.active_deviation,
      prev.deviation,
      captureFrame
    ),
    chainValid: snapshot.chain_valid,
    brokenAtStep: snapshot.broken_at_step,
    verifiedSteps: snapshot.verified_steps,
    telemetry: {
      ...prev.telemetry,
      diffPressurePa: snapshot.telemetry.diff_pressure_pa,
      tempCelsius: snapshot.telemetry.temp_c,
      rhPercent: Math.round(snapshot.telemetry.rh_pct),
    },
  };
}
