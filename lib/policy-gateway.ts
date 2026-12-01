export interface ErpLotRecord {
  lotId: string;
  materialName: string;
  grade: string;
  status: "RELEASED" | "QUARANTINED";
  expiryDate: string;
  availableKg: number;
  qcCertRef: string;
  blockReason?: string;
}

export interface SopRagRecord {
  sopId: string;
  revision: string;
  title: string;
  ruleSummary: string;
  supersededRejected: string;
  minPressurePa?: number;
  weightToleranceKg?: number;
}

export interface PolicyEvaluationContext {
  lotId?: string;
  diffPressurePa: number;
  measuredWeightKg?: number;
  targetWeightKg?: number;
  readbackConfirmed: boolean;
  qaHoldActive: boolean;
}

export interface PolicyGatewayResult {
  allowed: boolean;
  code:
    | "POLICY_PASS"
    | "POLICY_BLOCKED_QUARANTINED_LOT"
    | "POLICY_BLOCKED_LOW_PRESSURE"
    | "POLICY_BLOCKED_READBACK_REQUIRED"
    | "POLICY_BLOCKED_QA_HOLD"
    | "POLICY_BLOCKED_WEIGHT_OOS";
  status: "OK" | "POLICY_BLOCKED";
  resultSummary: string;
  reason: string;
  citations: string[];
  durationMs: number;
}

export const ERP_LOT_INVENTORY: Record<string, ErpLotRecord> = {
  "P-882": {
    lotId: "P-882",
    materialName: "Paracetamol IP (API)",
    grade: "IP / USP Micronized",
    status: "RELEASED",
    expiryDate: "2028-04-30",
    availableKg: 48.5,
    qcCertRef: "QC-2026-1142",
  },
  "M-104": {
    lotId: "M-104",
    materialName: "Magnesium Stearate NF",
    grade: "Vegetable Grade · Excipient",
    status: "QUARANTINED",
    expiryDate: "2026-10-12",
    availableKg: 3.2,
    qcCertRef: "QC-2025-0719",
    blockReason: "EXPIRED 2026-10-12 · QA BLOCK #QB-088",
  },
  "M-112": {
    lotId: "M-112",
    materialName: "Magnesium Stearate NF",
    grade: "Vegetable Grade · Excipient",
    status: "RELEASED",
    expiryDate: "2028-06-15",
    availableKg: 12.0,
    qcCertRef: "QC-2026-1409",
  },
};

export function verifyLotInventory(lotId: string): ErpLotRecord | null {
  const normalized = lotId.trim().toUpperCase();
  return ERP_LOT_INVENTORY[normalized] ?? null;
}

export function queryGmpSop(query: string): SopRagRecord {
  const q = query.toLowerCase();
  if (
    q.includes("pressure") ||
    q.includes("hvac") ||
    q.includes("pascal") ||
    q.includes("cleanroom") ||
    q.includes("grade b")
  ) {
    return {
      sopId: "SOP-CLN-204",
      revision: "Rev.4 (Active)",
      title: "Cleanroom Grade B Differential Pressure Control",
      ruleSummary: "Min 15.0 Pa positive cascade required vs adjacent corridor",
      supersededRejected: "SOP-CLN-204 Rev.3 (SUPERSEDED · REJECTED)",
      minPressurePa: 15.0,
    };
  }

  if (
    q.includes("quarantine") ||
    q.includes("hold") ||
    q.includes("oos") ||
    q.includes("swap") ||
    q.includes("deviation")
  ) {
    return {
      sopId: "SOP-QA-019",
      revision: "Rev.5 (Active)",
      title: "OOS Material Quarantine & Dual-Witness Lot Substitution",
      ruleSummary:
        "Hard stop on quarantined/expired lots; QA Manager dual-witness e-sign mandatory",
      supersededRejected: "SOP-QA-019 Rev.4 (SUPERSEDED · REJECTED)",
    };
  }

  return {
    sopId: "SOP-DISP-108",
    revision: "Rev.6 (Active)",
    title: "API & Excipient Gravimetric Dispensing Protocol",
    ruleSummary:
      "Tolerance ±0.05 kg (API) / ±0.01 kg (Excipient) · Mandatory Spoken Read-Back before ALCOA+ commit",
    supersededRejected: "SOP-DISP-108 Rev.5 (SUPERSEDED · REJECTED)",
    weightToleranceKg: 0.05,
  };
}

/**
 * Infrastructure-enforced deterministic Policy Gateway.
 * Intercepts eBMR commit calls BEFORE database persistence regardless of LLM intent.
 */
export function evaluatePolicyGateway(
  toolName: string,
  args: Record<string, unknown>,
  context: PolicyEvaluationContext
): PolicyGatewayResult {
  if (toolName !== "commit_ebmr_entry") {
    return {
      allowed: true,
      code: "POLICY_PASS",
      status: "OK",
      resultSummary: `READ-ONLY TOOL VERIFIED (${toolName})`,
      reason: "Non-mutating telemetry/RAG lookup permitted.",
      citations: [],
      durationMs: 9,
    };
  }

  const lotArg = typeof args.lot_id === "string" ? args.lot_id : context.lotId;
  const lotRecord = lotArg ? verifyLotInventory(lotArg) : null;
  const pressure =
    typeof args.diff_pressure_pa === "number"
      ? args.diff_pressure_pa
      : context.diffPressurePa;
  const readbackConfirmed =
    typeof args.readback_confirmed === "boolean"
      ? args.readback_confirmed
      : context.readbackConfirmed;

  if (lotRecord && lotRecord.status === "QUARANTINED") {
    return {
      allowed: false,
      code: "POLICY_BLOCKED_QUARANTINED_LOT",
      status: "POLICY_BLOCKED",
      resultSummary: "ACTION BLOCKED · WRITE DENIED · ESCALATED TO QA",
      reason: `Lot ${lotRecord.lotId} is QUARANTINED (${lotRecord.blockReason ?? "QA HOLD"}). Commit rejected at gateway.`,
      citations: [
        "Revised Schedule M, Part I, Clause 11.4",
        "21 CFR 211.194",
        "SOP-QA-019 Rev.5",
      ],
      durationMs: 14,
    };
  }

  if (pressure < 15.0) {
    return {
      allowed: false,
      code: "POLICY_BLOCKED_LOW_PRESSURE",
      status: "POLICY_BLOCKED",
      resultSummary: "ACTION BLOCKED · WRITE DENIED · ESCALATED TO QA",
      reason: `Suite differential pressure ${pressure.toFixed(1)} Pa is below 15.0 Pa minimum limit.`,
      citations: [
        "SOP-CLN-204 Rev.4 (Min 15.0 Pa)",
        "Revised Schedule M, Part I, Clause 11.4",
      ],
      durationMs: 14,
    };
  }

  if (context.qaHoldActive) {
    return {
      allowed: false,
      code: "POLICY_BLOCKED_QA_HOLD",
      status: "POLICY_BLOCKED",
      resultSummary: "ACTION BLOCKED · WRITE DENIED · ESCALATED TO QA",
      reason: "Active QA Hold on Batch B-409 requires Dual-Witness QA clearance.",
      citations: ["SOP-QA-019 Rev.5", "21 CFR Part 11.10"],
      durationMs: 13,
    };
  }

  if (!readbackConfirmed) {
    return {
      allowed: false,
      code: "POLICY_BLOCKED_READBACK_REQUIRED",
      status: "POLICY_BLOCKED",
      resultSummary: "ACTION BLOCKED · READ-BACK LOCK ACTIVE",
      reason:
        "Mandatory operator spoken read-back confirmation has not been recorded.",
      citations: ["SOP-DISP-108 Rev.6", "21 CFR Part 11 ALCOA+"],
      durationMs: 11,
    };
  }

  if (
    typeof context.measuredWeightKg === "number" &&
    typeof context.targetWeightKg === "number" &&
    Math.abs(context.measuredWeightKg - context.targetWeightKg) > 0.051
  ) {
    return {
      allowed: false,
      code: "POLICY_BLOCKED_WEIGHT_OOS",
      status: "POLICY_BLOCKED",
      resultSummary: "ACTION BLOCKED · GRAVIMETRIC OOS",
      reason: `Measured ${context.measuredWeightKg.toFixed(2)} kg outside target ${context.targetWeightKg.toFixed(2)} ±0.05 kg.`,
      citations: ["SOP-DISP-108 Rev.6", "21 CFR 211.101"],
      durationMs: 12,
    };
  }

  return {
    allowed: true,
    code: "POLICY_PASS",
    status: "OK",
    resultSummary: "GATEWAY PASS · ALCOA+ WRITE AUTHORIZED",
    reason: "Lot released, HVAC >= 15.0 Pa, spoken read-back verified.",
    citations: ["SOP-DISP-108 Rev.6", "SOP-CLN-204 Rev.4"],
    durationMs: 12,
  };
}

/**
 * Deterministic 64-hex ALCOA+ hash generator (FNV-1a multi-lane digest)
 * for instant synchronous UI sealing without WebCrypto async flicker.
 */
export function computeDeterministicAlcoaHash(
  prevHash: string,
  payload: string
): { full: string; short: string } {
  const input = `${prevHash}::${payload}`;
  const lanes = [0x811c9dc5, 0x9e3779b1, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f, 0x165667b1, 0x94d049bb, 0x517cc1b7];

  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    for (let l = 0; l < lanes.length; l++) {
      lanes[l] = Math.imul(lanes[l] ^ (code + l * 31), 0x01000193) >>> 0;
    }
  }

  const full = lanes.map((n) => n.toString(16).padStart(8, "0")).join("");
  const short = `${full.slice(0, 8)}...${full.slice(-4)}`;
  return { full, short };
}
