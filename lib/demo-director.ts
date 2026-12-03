import { computeDeterministicAlcoaHash } from "@/lib/policy-gateway";
import {
  CameraSceneId,
  CapaBriefItem,
  CvLockTag,
  EbmrStep,
  WorkspaceState,
} from "@/lib/types";

export const SCENE_CV_PRESETS: Record<CameraSceneId, CvLockTag[]> = {
  "drum-p882": [
    {
      id: "cv-p882",
      label: "OCR LOCK: LOT P-882 [99.2%]",
      value: "PARACETAMOL IP · EXP 2028-04",
      meta: "ERP STATUS: RELEASED · QC-2026-1142",
      status: "VERIFIED",
      box: [22, 22, 46, 52],
    },
  ],
  "scale-1240": [
    {
      id: "cv-scale",
      label: "BALANCE: 12.40 KG [TARGET: 12.40 ±0.05]",
      value: "NET WT: 12.40 KG · STABLE",
      meta: "CALIBRATION VALID · METTLER IND570",
      status: "VERIFIED",
      box: [19, 32, 62, 46],
    },
  ],
  "bin-m104": [
    {
      id: "cv-m104",
      label: "OCR LOCK: LOT M-104 [QUARANTINED]",
      value: "MAGNESIUM STEARATE · EXP 2026-10-12",
      meta: "QA BLOCK #QB-088 -> WRITE DENIED",
      status: "VIOLATION",
      box: [24, 24, 52, 50],
    },
  ],
  "pressure-12pa": [
    {
      id: "cv-pressure",
      label: "DIFF PRESSURE: 12.0 PA [MIN: 15.0 PA -> VIOLATION]",
      value: "SUITE 04 GRADE B · CASCADE DROP",
      meta: "SOP-CLN-204 REV.4 BREACH",
      status: "VIOLATION",
      box: [26, 18, 48, 56],
    },
    {
      id: "cv-m104-tag",
      label: "OCR LOCK: LOT M-104 [EXPIRED]",
      value: "QUARANTINE SEAL DETECTED",
      meta: "POLICY GATEWAY LOCK",
      status: "VIOLATION",
      box: [6, 66, 36, 22],
    },
  ],
  "bin-m112": [
    {
      id: "cv-m112",
      label: "OCR LOCK: LOT M-112 [99.6%]",
      value: "MAGNESIUM STEARATE · 0.45 KG",
      meta: "RELEASED · EXP 2028-06 · QC-2026-1409",
      status: "VERIFIED",
      box: [22, 22, 54, 50],
    },
    {
      id: "cv-hvac-ok",
      label: "DIFF PRESSURE: 16.4 PA [IN-SPEC]",
      value: "MIN 15.0 PA RESTORED",
      meta: "SOP-CLN-204 REV.4 COMPLIANT",
      status: "VERIFIED",
      box: [62, 14, 32, 20],
    },
  ],
};

export function createInitialWorkspaceState(): WorkspaceState {
  const initialSteps: EbmrStep[] = [
    {
      id: "step-01",
      stepNumber: "01",
      title: "Line Clearance & Environmental Baseline",
      materialSpec: "Suite 04 Grade B · HVAC Differential Cascade >= 15.0 Pa",
      targetQty: "15.0–20.0 Pa",
      actualQty: "16.8 Pa · 20.4°C",
      status: "VERIFIED",
      timestamp: "14:02:11 IST",
      deltaSec: "Δ 0.3s",
      sha256: "a9f3c4e2...8c1e",
      prevHash: "00000000...0000",
      operatorId: "OP-118 (R. DESHMUKH)",
      note: "Zero residual particulate; Grade B interlock verified.",
    },
    {
      id: "step-02",
      stepNumber: "02",
      title: "API Dispensing: Paracetamol IP",
      materialSpec: "Paracetamol IP Micronized · SOP-DISP-108 Rev.6",
      lotId: "Lot P-882",
      targetQty: "12.40 ±0.05 kg",
      actualQty: "Pending scale",
      status: "ACTIVE",
    },
    {
      id: "step-03",
      stepNumber: "03",
      title: "Excipient Addition: Magnesium Stearate",
      materialSpec: "Magnesium Stearate NF · Lubricant Stage",
      targetQty: "0.45 ±0.01 kg",
      status: "QUEUED",
    },
    {
      id: "step-04",
      stepNumber: "04",
      title: "Granulation & Yield Sign-Off",
      materialSpec: "RMG-02 Final Blend & In-Process Yield Reconciliation",
      targetQty: "12.85 kg ±1.0%",
      status: "QUEUED",
    },
  ];

  return {
    mode: "DEMO",
    liveConnected: false,
    acousticState: "IDLE",
    bargeInSweepActive: false,
    batchStatus: "IN_PROGRESS",
    activeScene: "drum-p882",
    useWebcam: false,
    micActive: false,
    steps: initialSteps,
    stagedReadback: null,
    cvTags: SCENE_CV_PRESETS["drum-p882"],
    liveDetections: [],
    transcript: [
      {
        id: "tr-init-1",
        timestamp: "14:02:11",
        speaker: "SYSTEM",
        languageTag: "ALCOA+ GENESIS",
        text: "Suite 04 Line Clearance sealed (SHA-256 a9f3c4e2...8c1e). Step 02 active: present Paracetamol API drum to optical reticle.",
        entities: [
          { key: "BATCH", value: "B-409", tone: "cobalt" },
          { key: "SUITE", value: "04 GRADE B", tone: "emerald" },
        ],
      },
    ],
    toolTraces: [
      {
        id: "trace-init-1",
        toolName: 'line_clearance.verify_suite("SUITE-04")',
        argsSummary: "grade=B, min_pa=15.0",
        durationMs: 84,
        status: "OK",
        resultSummary: "16.8 PA · 20.4°C · 44% RH · LINE RELEASED",
        timestamp: "14:02:11",
      },
    ],
    deviation: null,
    capaBrief: [],
    telemetry: {
      ttfaMs: 340,
      isProcessing: false,
      proactiveAudio: true,
      noiseGateDb: 78,
      hepaNoiseInjected: false,
      diffPressurePa: 16.8,
      tempCelsius: 20.4,
      rhPercent: 44,
      fpsCount: 42,
    },
    chainValid: true,
    brokenAtStep: null,
    verifiedSteps: 1,
    activeScenario: 0,
  };
}

type StateUpdater = (updater: (prev: WorkspaceState) => WorkspaceState) => void;
type FrameCapturer = () => string | undefined;

export class DemoDirector {
  private timers: number[] = [];
  private updateState: StateUpdater;
  private captureFrame: FrameCapturer;

  constructor(updateState: StateUpdater, captureFrame: FrameCapturer) {
    this.updateState = updateState;
    this.captureFrame = captureFrame;
  }

  public clearTimers() {
    this.timers.forEach((t) => window.clearTimeout(t));
    this.timers = [];
  }

  private schedule(ms: number, fn: () => void) {
    const id = window.setTimeout(fn, ms);
    this.timers.push(id);
  }

  public reset() {
    this.clearTimers();
    this.updateState(() => createInitialWorkspaceState());
  }

  public triggerBargeIn() {
    this.updateState((prev) => ({
      ...prev,
      acousticState: "BARGE_IN",
      bargeInSweepActive: true,
      transcript: prev.transcript.map((item, idx) =>
        idx === prev.transcript.length - 1 && item.speaker === "VAK-GMP"
          ? { ...item, interrupted: true }
          : item
      ),
    }));

    this.schedule(140, () => {
      this.updateState((prev) => ({
        ...prev,
        bargeInSweepActive: false,
        acousticState: "LISTENING",
      }));
    });
  }

  public runScenario(act: 1 | 2 | 3 | 4) {
    this.clearTimers();
    if (act === 1) this.playAct1NormalDispensing();
    if (act === 2) this.playAct2BargeInAndPolicyHold();
    if (act === 3) this.playAct3QaAuthorization();
    if (act === 4) this.playAct4ReadbackAndAlcoaSeal();
  }

  private createCleanBaselineForStage(
    prev: WorkspaceState,
    stage: 1 | 2 | 3 | 4
  ): WorkspaceState {
    const base = createInitialWorkspaceState();
    const preserved: WorkspaceState = {
      ...base,
      mode: prev.mode,
      liveConnected: prev.liveConnected,
      useWebcam: prev.useWebcam,
      micActive: prev.micActive,
      telemetry: {
        ...base.telemetry,
        hepaNoiseInjected: prev.telemetry.hepaNoiseInjected,
      },
    };

    if (stage === 1) return preserved;

    const step2Hash = computeDeterministicAlcoaHash(
      "a9f3c4e2...8c1e",
      "step-02|P-882|12.40kg"
    );

    const postAct1: WorkspaceState = {
      ...preserved,
      activeScene: "scale-1240",
      cvTags: SCENE_CV_PRESETS["scale-1240"],
      steps: preserved.steps.map((s) => {
        if (s.id === "step-02") {
          return {
            ...s,
            status: "VERIFIED",
            actualQty: "12.40 kg",
            timestamp: "14:15:10 IST",
            deltaSec: "Δ 0.4s",
            sha256: step2Hash.short,
            prevHash: "a9f3c4e2...8c1e",
            operatorId: "OP-118 (R. DESHMUKH)",
            note: "Visual OCR + gravimetric lock + spoken read-back sealed.",
          };
        }
        if (s.id === "step-03") {
          return { ...s, status: "ACTIVE" };
        }
        return s;
      }),
      toolTraces: [
        {
          id: "trace-act1-pg",
          toolName: "policy_gateway.enforce_gmp_rule(step-02)",
          argsSummary: "lot=P-882, readback=true, pa=16.8",
          durationMs: 11,
          status: "OK",
          resultSummary: "GATEWAY PASS · ALCOA+ SHA-256 SEAL COMMITTED",
          policyTag: "POLICY_PASS",
          timestamp: "14:15:10",
        },
        ...preserved.toolTraces,
      ],
      transcript: [
        ...preserved.transcript,
        {
          id: "tr-base-act1-conf",
          timestamp: "14:15:10",
          speaker: "OPERATOR",
          languageTag: "HI-EN",
          text: "Haan, confirm hai. Lot P-882, 12.40 kg seal karo.",
          entities: [
            { key: "READ-BACK", value: "CONFIRMED", tone: "emerald" },
            { key: "SHA-256", value: step2Hash.short, tone: "emerald" },
          ],
        },
      ],
    };

    if (stage === 2) return postAct1;

    const postAct2: WorkspaceState = {
      ...postAct1,
      activeScenario: 2,
      activeScene: "pressure-12pa",
      cvTags: SCENE_CV_PRESETS["pressure-12pa"],
      batchStatus: "QA_HOLD",
      telemetry: {
        ...postAct1.telemetry,
        diffPressurePa: 12.0,
        ttfaMs: 312,
      },
      steps: postAct1.steps.map((s) =>
        s.id === "step-03"
          ? {
              ...s,
              status: "QA_HOLD",
              lotId: "Lot M-104",
              actualQty: "BLOCKED (0.00 kg)",
              note: "Policy Gateway lock: Quarantined lot M-104 + 12.0 Pa cascade breach.",
            }
          : s
      ),
      toolTraces: [
        {
          id: "trace-act2-pg",
          toolName: "policy_gateway.enforce_gmp_rule()",
          argsSummary: "lot=M-104, diff_pressure=12.0 Pa",
          durationMs: 14,
          status: "POLICY_BLOCKED",
          resultSummary: "ACTION BLOCKED · WRITE DENIED · ESCALATED TO QA",
          policyTag: "POLICY_BLOCKED_QUARANTINED_LOT",
          timestamp: "14:18:42",
        },
        {
          id: "trace-act2-rag",
          toolName: 'vertex_rag.query_sop("cleanroom differential pressure")',
          argsSummary: "suite=04, grade=B",
          durationMs: 214,
          status: "OK",
          resultSummary: "SOP-CLN-204 Rev.4 (Active) · Min 15.0 Pa",
          supersededRejected: "Rev.3 REJECTED",
          timestamp: "14:18:42",
        },
        {
          id: "trace-act2-erp",
          toolName: 'erp.verify_lot(id="M-104")',
          argsSummary: "material=MAGNESIUM_STEARATE",
          durationMs: 118,
          status: "WARNING",
          resultSummary: "STATUS: QUARANTINED (EXPIRED 2026-10-12)",
          timestamp: "14:18:42",
        },
        ...postAct1.toolTraces,
      ],
      deviation: {
        id: "dev-2026-0891",
        code: "DEV-2026-0891",
        title: "Quarantined Excipient Lot M-104 & Grade B Pressure Drop (12.0 Pa)",
        severity: "CRITICAL",
        status: "OPEN_HOLD",
        citedRegulation: "Revised Schedule M, Part I, Clause 11.4 · 21 CFR 211.194",
        citedSop: "SOP-CLN-204 Rev.4 & SOP-QA-019 Rev.5",
        hinglishSource:
          "Ruko! Magnesium Stearate lot M-104 add kar raha hoon, par Magnehelic gauge 12 Pascal dikha raha hai!",
        englishReport:
          "Expired Lot M-104 (Exp 2026-10-12) staged during 12.0 Pa Suite 04 pressure drop (Min 15.0 Pa). Policy Gateway denied write and locked Batch B-409 in QA Hold.",
        capturedFrameUrl: this.captureFrame(),
        audioTimestamp: "14:18:42 IST",
        recommendedLot: "M-112 (RELEASED · EXP 2028-06)",
        qaReviewer: "DR. S. KULKARNI",
        qaBadgeId: "ID #QA-402",
      },
      capaBrief: [
        {
          id: "capa-open-1",
          timestamp: "14:18:42 IST",
          category: "MATERIAL_CONTROL",
          summary:
            "DEV-2026-0891: Quarantined Lot M-104 staging & 12.0 Pa cascade breach blocked at Policy Gateway.",
          actionTaken:
            "Awaiting QA Manager (#QA-402) dual-witness sign-off and HVAC restoration.",
          status: "OPEN · PENDING QA",
        },
      ],
      transcript: [
        ...postAct1.transcript,
        {
          id: "tr-base-act2-hold",
          timestamp: "14:18:43",
          speaker: "VAK-GMP",
          languageTag: "POLICY LOCK",
          text: "Hard Stop! Lot M-104 quarantined hai aur Suite 04 pressure 12.0 Pa hai (Min 15.0 Pa). Deviation DEV-2026-0891 QA ko escalate ho chuki hai.",
          entities: [
            { key: "GATEWAY", value: "WRITE DENIED", tone: "vermilion" },
            { key: "DEVIATION", value: "DEV-2026-0891", tone: "vermilion" },
          ],
        },
      ],
    };

    if (stage === 3) return postAct2;

    // Stage 4 clean baseline = post-Act-3 awaiting spoken read-back
    return {
      ...postAct2,
      activeScenario: 3,
      activeScene: "bin-m112",
      cvTags: SCENE_CV_PRESETS["bin-m112"],
      acousticState: "READ_BACK_LOCK",
      batchStatus: "AWAITING_READBACK",
      telemetry: {
        ...postAct2.telemetry,
        diffPressurePa: 16.4,
        ttfaMs: 318,
      },
      deviation: postAct2.deviation
        ? {
            ...postAct2.deviation,
            status: "AUTHORIZED_CLEARED",
            resolvedAt: "14:21:04 IST",
          }
        : null,
      steps: postAct2.steps.map((s) =>
        s.id === "step-03"
          ? {
              ...s,
              status: "AWAITING_READBACK",
              lotId: "Lot M-112",
              actualQty: "0.45 kg",
              qaWitnessId: "QA-402 (DR. S. KULKARNI)",
              note: "QA cleared swap M-104 -> M-112; HVAC restored 16.4 Pa.",
            }
          : s
      ),
      stagedReadback: {
        stepId: "step-03",
        promptText: "Confirm: Lot M-112, Net 0.45 kg, Batch B-409?",
        fields: [
          { label: "LOT", value: "M-112" },
          { label: "NET WT", value: "0.45 KG" },
          { label: "SUITE PA", value: "16.4 PA" },
        ],
        progressPct: 100,
        awaitingConfirmation: true,
      },
    };
  }

  public stageAct1Dispensing() {
    this.clearTimers();
    this.updateState((prev) => ({
      ...this.createCleanBaselineForStage(prev, 1),
      telemetry: {
        ...prev.telemetry,
        diffPressurePa: 16.8,
        ttfaMs: 340,
        isProcessing: true,
      },
      activeScenario: 1,
      activeScene: "scale-1240",
      cvTags: [
        ...SCENE_CV_PRESETS["drum-p882"].map((t) => ({
          ...t,
          box: [6, 14, 38, 22] as [number, number, number, number],
        })),
        ...SCENE_CV_PRESETS["scale-1240"],
      ],
      acousticState: "LISTENING",
    }));

    this.schedule(350, () => {
      this.updateState((prev) => ({
        ...prev,
        acousticState: "TOOL_EXEC",
        steps: prev.steps.map((s) =>
          s.id === "step-02"
            ? { ...s, status: "ACTIVE", actualQty: "12.40 kg (verifying)" }
            : s
        ),
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act1-op-${Date.now()}`,
            timestamp: "14:15:08",
            speaker: "OPERATOR",
            languageTag: "HI-EN",
            text: "Batch B-409 ka dispensing start kar raha hoon. Paracetamol lot P-882 check kar lo — scale pe 12.40 kg daal diya hai.",
            englishGloss:
              "Starting Batch B-409 dispensing. Verify Paracetamol lot P-882 — scale reads 12.40 kg.",
            entities: [
              { key: "LOT", value: "P-882", tone: "emerald" },
              { key: "WT", value: "12.40 KG", tone: "cobalt" },
              { key: "SENTIMENT", value: "FOCUSED", tone: "neutral" },
            ],
          },
        ],
        toolTraces: [
          {
            id: "trace-act1-erp",
            toolName: 'erp.verify_lot(id="P-882")',
            argsSummary: "material=PARACETAMOL_IP",
            durationMs: 94,
            status: "OK",
            resultSummary: "STATUS: RELEASED · EXP 2028-04-30 · QC-2026-1142",
            timestamp: "14:15:08",
          },
          {
            id: "trace-act1-rag",
            toolName: 'vertex_rag.query_sop("API dispensing tolerance")',
            argsSummary: "suite=04, step=02",
            durationMs: 162,
            status: "OK",
            resultSummary: "SOP-DISP-108 Rev.6 (Active) · Target 12.40 ±0.05 kg",
            supersededRejected: "Rev.5 REJECTED",
            timestamp: "14:15:08",
          },
          ...prev.toolTraces,
        ],
      }));
    });
  }

  public sealAct1Step02() {
    this.clearTimers();
    const hash = computeDeterministicAlcoaHash(
      "a9f3c4e2...8c1e",
      "step-02|P-882|12.40kg"
    );
    this.updateState((prev) => ({
      ...prev,
      acousticState: "SPEAKING",
      batchStatus: "IN_PROGRESS",
      stagedReadback: null,
      telemetry: { ...prev.telemetry, ttfaMs: 340, isProcessing: false },
      steps: prev.steps.map((s) => {
        if (s.id === "step-02") {
          return {
            ...s,
            status: "VERIFIED",
            actualQty: "12.40 kg",
            timestamp: "14:15:10 IST",
            deltaSec: "Δ 0.4s",
            sha256: hash.short,
            prevHash: "a9f3c4e2...8c1e",
            operatorId: "OP-118 (R. DESHMUKH)",
            note: "Visual OCR + gravimetric lock + spoken read-back sealed.",
          };
        }
        if (s.id === "step-03") {
          return { ...s, status: "ACTIVE" };
        }
        return s;
      }),
      toolTraces: [
        {
          id: "trace-act1-pg",
          toolName: "policy_gateway.enforce_gmp_rule(step-02)",
          argsSummary: "lot=P-882, readback=true, pa=16.8",
          durationMs: 11,
          status: "OK",
          resultSummary: "GATEWAY PASS · ALCOA+ SHA-256 SEAL COMMITTED",
          policyTag: "POLICY_PASS",
          timestamp: "14:15:10",
        },
        ...prev.toolTraces,
      ],
      transcript: [
        ...prev.transcript,
        {
          id: `tr-act1-agent-${Date.now()}`,
          timestamp: "14:15:10",
          speaker: "VAK-GMP",
          languageTag: "HI-EN",
          text: "Lot P-882 released hai aur scale 12.40 kg verified hai. Step 02 ALCOA+ SHA-256 hash ke saath seal ho gaya.",
          entities: [
            { key: "READ-BACK", value: "CONFIRMED", tone: "emerald" },
            { key: "SHA-256", value: hash.short, tone: "emerald" },
          ],
        },
      ],
    }));

    this.schedule(900, () => {
      this.updateState((prev) => ({
        ...prev,
        acousticState: "IDLE",
      }));
    });
  }

  private playAct1NormalDispensing() {
    this.updateState((prev) => ({
      ...this.createCleanBaselineForStage(prev, 1),
      telemetry: {
        ...prev.telemetry,
        diffPressurePa: 16.8,
        ttfaMs: 340,
        isProcessing: true,
      },
      activeScenario: 1,
      acousticState: "LISTENING",
    }));

    this.schedule(180, () => {
      this.updateState((prev) => ({
        ...prev,
        activeScene: "scale-1240",
        cvTags: [
          ...SCENE_CV_PRESETS["drum-p882"].map((t) => ({
            ...t,
            box: [6, 14, 38, 22] as [number, number, number, number],
          })),
          ...SCENE_CV_PRESETS["scale-1240"],
        ],
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act1-op-${Date.now()}`,
            timestamp: "14:15:08",
            speaker: "OPERATOR",
            languageTag: "HI-EN",
            text: "Batch B-409 ka dispensing start kar raha hoon. Paracetamol lot P-882 verify karo — balance par 12.40 kg aaya hai.",
            englishGloss:
              "Starting Batch B-409 dispensing. Verify Paracetamol lot P-882 — scale reads 12.40 kg.",
            entities: [
              { key: "LOT", value: "P-882", tone: "emerald" },
              { key: "WT", value: "12.40 KG", tone: "cobalt" },
              { key: "SENTIMENT", value: "FOCUSED", tone: "neutral" },
            ],
          },
        ],
        acousticState: "TOOL_EXEC",
      }));
    });

    this.schedule(540, () => {
      this.updateState((prev) => ({
        ...prev,
        toolTraces: [
          {
            id: "trace-act1-erp",
            toolName: 'erp.verify_lot(id="P-882")',
            argsSummary: "material=PARACETAMOL_IP",
            durationMs: 94,
            status: "OK",
            resultSummary: "STATUS: RELEASED · EXP 2028-04-30 · QC-2026-1142",
            timestamp: "14:15:08",
          },
          {
            id: "trace-act1-rag",
            toolName: 'vertex_rag.query_sop("API dispensing tolerance")',
            argsSummary: "suite=04, step=02",
            durationMs: 162,
            status: "OK",
            resultSummary: "SOP-DISP-108 Rev.6 (Active) · Target 12.40 ±0.05 kg",
            supersededRejected: "Rev.5 REJECTED",
            timestamp: "14:15:08",
          },
          ...prev.toolTraces,
        ],
        acousticState: "READ_BACK_LOCK",
        batchStatus: "AWAITING_READBACK",
        stagedReadback: {
          stepId: "step-02",
          promptText: "Confirm: Lot P-882, Net 12.40 kg, Batch B-409?",
          fields: [
            { label: "LOT", value: "P-882" },
            { label: "NET WT", value: "12.40 KG" },
            { label: "TOLERANCE", value: "±0.05 KG" },
          ],
          progressPct: 78,
          awaitingConfirmation: true,
        },
        steps: prev.steps.map((s) =>
          s.id === "step-02"
            ? { ...s, actualQty: "12.40 kg", status: "AWAITING_READBACK" }
            : s
        ),
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act1-agent-${Date.now()}`,
            timestamp: "14:15:09",
            speaker: "VAK-GMP",
            languageTag: "HI-EN",
            text: "Lot P-882 released hai aur weight 12.40 kg tolerance mein hai. Read-back confirm karein: Lot P-882, Net 12.40 kg, Batch B-409?",
            englishGloss:
              "Lot P-882 is released and 12.40 kg is within spec. Please confirm read-back.",
            entities: [{ key: "READ-BACK", value: "LOCKED", tone: "amber" }],
          },
        ],
        telemetry: { ...prev.telemetry, ttfaMs: 340, isProcessing: false },
      }));
    });

    this.schedule(1150, () => {
      const hash = computeDeterministicAlcoaHash(
        "a9f3c4e2...8c1e",
        "step-02|P-882|12.40kg"
      );
      this.updateState((prev) => ({
        ...prev,
        acousticState: "SPEAKING",
        batchStatus: "IN_PROGRESS",
        stagedReadback: null,
        steps: prev.steps.map((s) => {
          if (s.id === "step-02") {
            return {
              ...s,
              status: "VERIFIED",
              actualQty: "12.40 kg",
              timestamp: "14:15:10 IST",
              deltaSec: "Δ 0.4s",
              sha256: hash.short,
              prevHash: "a9f3c4e2...8c1e",
              operatorId: "OP-118 (R. DESHMUKH)",
              note: "Visual OCR + gravimetric lock + spoken read-back sealed.",
            };
          }
          if (s.id === "step-03") {
            return { ...s, status: "ACTIVE" };
          }
          return s;
        }),
        toolTraces: [
          {
            id: "trace-act1-pg",
            toolName: "policy_gateway.enforce_gmp_rule(step-02)",
            argsSummary: "lot=P-882, readback=true, pa=16.8",
            durationMs: 11,
            status: "OK",
            resultSummary: "GATEWAY PASS · ALCOA+ SHA-256 SEAL COMMITTED",
            policyTag: "POLICY_PASS",
            timestamp: "14:15:10",
          },
          ...prev.toolTraces,
        ],
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act1-conf-${Date.now()}`,
            timestamp: "14:15:10",
            speaker: "OPERATOR",
            languageTag: "HI-EN",
            text: "Haan, confirm hai. Lot P-882, 12.40 kg seal karo.",
            entities: [
              { key: "READ-BACK", value: "CONFIRMED", tone: "emerald" },
              { key: "SHA-256", value: hash.short, tone: "emerald" },
            ],
          },
        ],
      }));
    });

    this.schedule(1650, () => {
      this.updateState((prev) => ({
        ...prev,
        acousticState: "IDLE",
      }));
    });
  }

  private playAct2BargeInAndPolicyHold() {
    this.updateState((prev) => {
      const clean = this.createCleanBaselineForStage(prev, 2);
      return {
        ...clean,
        activeScenario: 2,
        activeScene: "bin-m104",
        cvTags: SCENE_CV_PRESETS["bin-m104"],
        acousticState: "SPEAKING",
        telemetry: { ...clean.telemetry, isProcessing: true },
        steps: clean.steps.map((s) =>
          s.id === "step-03"
            ? {
                ...s,
                status: "ACTIVE",
                lotId: "Lot M-104",
              }
            : s
        ),
        transcript: [
          ...clean.transcript,
          {
            id: `tr-act2-agent-pre-${Date.now()}`,
            timestamp: "14:18:40",
            speaker: "VAK-GMP",
            languageTag: "HI-EN",
            text: "Step 03 shuru karte hain. Magnesium Stearate 0.45 kg dispensing ke liye approved bin...",
          },
        ],
      };
    });

    // Mid-sentence Barge-In interrupt at 360ms
    this.schedule(360, () => {
      this.triggerBargeIn();
      this.updateState((prev) => ({
        ...prev,
        activeScene: "pressure-12pa",
        cvTags: SCENE_CV_PRESETS["pressure-12pa"],
        telemetry: {
          ...prev.telemetry,
          diffPressurePa: 12.0,
          ttfaMs: 312,
        },
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act2-op-barge-${Date.now()}`,
            timestamp: "14:18:42",
            speaker: "OPERATOR",
            languageTag: "HI-EN",
            text: "Ruko! Magnesium Stearate lot M-104 add kar raha hoon, par Magnehelic gauge 12 Pascal dikha raha hai!",
            englishGloss:
              "Stop! Adding Magnesium Stearate lot M-104, but differential pressure gauge shows 12 Pa!",
            entities: [
              { key: "BARGE-IN", value: "120MS", tone: "amber" },
              { key: "LOT", value: "M-104", tone: "vermilion" },
              { key: "PRESSURE", value: "12.0 PA", tone: "vermilion" },
            ],
          },
        ],
      }));
    });

    // Parallel ADK tool execution + deterministic Policy Gateway hard block
    this.schedule(720, () => {
      const capturedUrl = this.captureFrame();
      this.updateState((prev) => ({
        ...prev,
        acousticState: "TOOL_EXEC",
        batchStatus: "QA_HOLD",
        steps: prev.steps.map((s) => {
          if (s.id === "step-03") {
            return {
              id: s.id,
              stepNumber: s.stepNumber,
              title: s.title,
              materialSpec: s.materialSpec,
              targetQty: s.targetQty,
              status: "QA_HOLD",
              lotId: "Lot M-104",
              actualQty: "BLOCKED (0.00 kg)",
              note: "Policy Gateway lock: Quarantined lot M-104 + 12.0 Pa cascade breach.",
            };
          }
          if (s.id === "step-04") {
            return {
              id: s.id,
              stepNumber: s.stepNumber,
              title: s.title,
              materialSpec: s.materialSpec,
              targetQty: s.targetQty,
              status: "QUEUED",
            };
          }
          return s;
        }),
        toolTraces: [
          {
            id: "trace-act2-pg",
            toolName: "policy_gateway.enforce_gmp_rule()",
            argsSummary: "lot=M-104, diff_pressure=12.0 Pa",
            durationMs: 14,
            status: "POLICY_BLOCKED",
            resultSummary: "ACTION BLOCKED · WRITE DENIED · ESCALATED TO QA",
            policyTag: "POLICY_BLOCKED_QUARANTINED_LOT",
            timestamp: "14:18:42",
          },
          {
            id: "trace-act2-rag",
            toolName: 'vertex_rag.query_sop("cleanroom differential pressure")',
            argsSummary: "suite=04, grade=B",
            durationMs: 214,
            status: "OK",
            resultSummary: "SOP-CLN-204 Rev.4 (Active) · Min 15.0 Pa",
            supersededRejected: "Rev.3 REJECTED",
            timestamp: "14:18:42",
          },
          {
            id: "trace-act2-erp",
            toolName: 'erp.verify_lot(id="M-104")',
            argsSummary: "material=MAGNESIUM_STEARATE",
            durationMs: 118,
            status: "WARNING",
            resultSummary: "STATUS: QUARANTINED (EXPIRED 2026-10-12)",
            timestamp: "14:18:42",
          },
          ...prev.toolTraces,
        ],
        deviation: {
          id: "dev-2026-0891",
          code: "DEV-2026-0891",
          title: "Quarantined Excipient Lot M-104 & Grade B Pressure Drop (12.0 Pa)",
          severity: "CRITICAL",
          status: "OPEN_HOLD",
          citedRegulation: "Revised Schedule M, Part I, Clause 11.4 · 21 CFR 211.194",
          citedSop: "SOP-CLN-204 Rev.4 & SOP-QA-019 Rev.5",
          hinglishSource:
            "Ruko! Magnesium Stearate lot M-104 add kar raha hoon, par Magnehelic gauge 12 Pascal dikha raha hai!",
          englishReport:
            "Expired Lot M-104 (Exp 2026-10-12) staged during 12.0 Pa Suite 04 pressure drop (Min 15.0 Pa). Policy Gateway denied write and locked Batch B-409 in QA Hold.",
          capturedFrameUrl: capturedUrl,
          audioTimestamp: "14:18:42 IST",
          recommendedLot: "M-112 (RELEASED · EXP 2028-06)",
          qaReviewer: "DR. S. KULKARNI",
          qaBadgeId: "ID #QA-402",
        },
        capaBrief: [
          {
            id: "capa-open-1",
            timestamp: "14:18:42 IST",
            category: "MATERIAL_CONTROL",
            summary:
              "DEV-2026-0891: Quarantined Lot M-104 staging & 12.0 Pa cascade breach blocked at Policy Gateway.",
            actionTaken:
              "Awaiting QA Manager (#QA-402) dual-witness sign-off and HVAC restoration.",
            status: "OPEN · PENDING QA",
          },
        ],
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act2-agent-hold-${Date.now()}`,
            timestamp: "14:18:43",
            speaker: "VAK-GMP",
            languageTag: "POLICY LOCK",
            text: "Hard Stop! Lot M-104 quarantined hai aur Suite 04 pressure 12.0 Pa hai (Min 15.0 Pa). eBMR write block kiya gaya hai aur Deviation DEV-2026-0891 QA ko escalate ho chuki hai.",
            entities: [
              { key: "GATEWAY", value: "WRITE DENIED", tone: "vermilion" },
              { key: "DEVIATION", value: "DEV-2026-0891", tone: "vermilion" },
            ],
          },
        ],
        telemetry: { ...prev.telemetry, isProcessing: false },
      }));
    });

    this.schedule(1150, () => {
      this.updateState((prev) => ({
        ...prev,
        acousticState: "IDLE",
      }));
    });
  }

  public authorizeQaSwap() {
    this.clearTimers();
    this.updateState((prev) => {
      const dev = prev.deviation
        ? {
            ...prev.deviation,
            status: "AUTHORIZED_CLEARED" as const,
            resolvedAt: "14:21:04 IST",
          }
        : null;

      return {
        ...prev,
        activeScenario: 3,
        activeScene: "bin-m112",
        cvTags: SCENE_CV_PRESETS["bin-m112"],
        acousticState: "READ_BACK_LOCK",
        batchStatus: "AWAITING_READBACK",
        deviation: dev,
        telemetry: {
          ...prev.telemetry,
          diffPressurePa: 16.4,
          ttfaMs: 318,
          isProcessing: false,
        },
        steps: prev.steps.map((s) =>
          s.id === "step-03"
            ? {
                ...s,
                status: "AWAITING_READBACK",
                lotId: "Lot M-112",
                actualQty: "0.45 kg",
                qaWitnessId: "QA-402 (DR. S. KULKARNI)",
                note: "QA cleared swap M-104 -> M-112; HVAC restored 16.4 Pa.",
              }
            : s
        ),
        stagedReadback: {
          stepId: "step-03",
          promptText: "Confirm: Lot M-112, Net 0.45 kg, Batch B-409?",
          fields: [
            { label: "LOT", value: "M-112" },
            { label: "NET WT", value: "0.45 KG" },
            { label: "SUITE PA", value: "16.4 PA" },
          ],
          progressPct: 84,
          awaitingConfirmation: true,
        },
        toolTraces: [
          {
            id: `trace-act3-erp-${Date.now()}`,
            toolName: 'erp.verify_lot(id="M-112")',
            argsSummary: "replacement_for=M-104",
            durationMs: 88,
            status: "OK",
            resultSummary: "STATUS: RELEASED · EXP 2028-06-15 · QC-2026-1409",
            timestamp: "14:21:04",
          },
          {
            id: `trace-act3-qa-${Date.now()}`,
            toolName: 'qa_auth.dual_witness_sign(id="QA-402")',
            argsSummary: "deviation=DEV-2026-0891, swap=M-104->M-112",
            durationMs: 28,
            status: "OK",
            resultSummary: "QA HOLD CLEARED · HVAC 16.4 PA VERIFIED",
            timestamp: "14:21:04",
          },
          ...prev.toolTraces,
        ],
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act3-qa-${Date.now()}`,
            timestamp: "14:21:04",
            speaker: "VAK-GMP",
            languageTag: "HI-EN",
            text: "Dr. Kulkarni (#QA-402) ne Lot M-112 swap authorize kar diya hai aur pressure 16.4 Pa in-spec hai. Read-back confirm karein: Lot M-112, Net 0.45 kg, Batch B-409?",
            entities: [
              { key: "WITNESS", value: "#QA-402", tone: "emerald" },
              { key: "LOT", value: "M-112", tone: "emerald" },
              { key: "READ-BACK", value: "PENDING", tone: "amber" },
            ],
          },
        ],
      };
    });
  }

  public maintainHardStop() {
    this.updateState((prev) => ({
      ...prev,
      batchStatus: "QA_HOLD",
      deviation: prev.deviation
        ? { ...prev.deviation, status: "HARD_STOP_MAINTAINED" }
        : null,
      transcript: [
        ...prev.transcript,
        {
          id: `tr-hardstop-${Date.now()}`,
          timestamp: "14:21:18",
          speaker: "SYSTEM",
          languageTag: "QA LOCK",
          text: "QA Manager maintained Hard Stop on DEV-2026-0891. Batch B-409 remains locked pending engineering AHU inspection.",
          entities: [{ key: "STATUS", value: "HARD STOP", tone: "vermilion" }],
        },
      ],
    }));
  }

  private playAct3QaAuthorization() {
    this.updateState((prev) => this.createCleanBaselineForStage(prev, 3));

    this.schedule(160, () => {
      this.authorizeQaSwap();
    });
  }

  public confirmReadback() {
    this.clearTimers();
    this.updateState((prev) => {
      const prevStep = prev.steps.find((s) => s.id === "step-02");
      const prevHash = prevStep?.sha256 ?? "e41b9d0a...7f42";
      const step3Hash = computeDeterministicAlcoaHash(
        prevHash,
        "step-03|M-112|0.45kg|16.4Pa"
      );

      const capaItems: CapaBriefItem[] = [
        {
          id: "capa-1",
          timestamp: "14:18:42 IST",
          category: "MATERIAL_CONTROL",
          summary:
            "Attempted staging of expired Magnesium Stearate Lot M-104 intercepted prior to physical addition.",
          actionTaken:
            "Policy Gateway blocked eBMR write; QA-402 authorized swap to released Lot M-112.",
          status: "CLOSED",
        },
        {
          id: "capa-2",
          timestamp: "14:18:42 IST",
          category: "HVAC_TELEMETRY",
          summary:
            "Suite 04 Grade B transient drop to 12.0 Pa (< 15.0 Pa SOP-CLN-204 Rev.4).",
          actionTaken:
            "AHU damper balanced to 16.4 Pa; continuous differential logging flagged for shift engineering check.",
          status: "MONITORING",
        },
        {
          id: "capa-3",
          timestamp: "14:21:32 IST",
          category: "ALCOA_READBACK",
          summary:
            "100% spoken read-back confirmation enforced across API P-882 and Excipient M-112.",
          actionTaken:
            "Contemporaneous SHA-256 chain sealed within Δ 0.3s of operator confirmation.",
          status: "CLOSED",
        },
      ];

      return {
        ...prev,
        activeScenario: 4,
        acousticState: "SPEAKING",
        batchStatus: "ALCOA_VERIFIED",
        stagedReadback: null,
        telemetry: {
          ...prev.telemetry,
          ttfaMs: 295,
          diffPressurePa: 16.4,
          isProcessing: false,
        },
        steps: prev.steps.map((s) => {
          if (s.id === "step-02" && s.status !== "VERIFIED") {
            return {
              ...s,
              status: "VERIFIED",
              actualQty: "12.40 kg",
              timestamp: "14:15:10 IST",
              deltaSec: "Δ 0.4s",
              sha256: prevHash,
            };
          }
          if (s.id === "step-03") {
            return {
              ...s,
              status: "VERIFIED",
              lotId: "Lot M-112",
              actualQty: "0.45 kg",
              timestamp: "14:21:32 IST",
              deltaSec: "Δ 0.3s",
              sha256: step3Hash.short,
              prevHash,
              operatorId: "OP-118 (R. DESHMUKH)",
              qaWitnessId: "QA-402 (DR. S. KULKARNI)",
              note: "QA swap + 16.4 Pa HVAC + spoken read-back sealed.",
            };
          }
          if (s.id === "step-04") {
            return {
              ...s,
              status: "ACTIVE",
              note: "Ready for granulation & yield reconciliation.",
            };
          }
          return s;
        }),
        toolTraces: [
          {
            id: `trace-act4-pg-${Date.now()}`,
            toolName: "policy_gateway.enforce_gmp_rule(step-03)",
            argsSummary: "lot=M-112, readback=true, pa=16.4",
            durationMs: 12,
            status: "OK",
            resultSummary: "GATEWAY PASS · ALCOA+ SHA-256 CHAIN SEALED",
            policyTag: "POLICY_PASS",
            timestamp: "14:21:32",
          },
          ...prev.toolTraces,
        ],
        capaBrief: capaItems,
        transcript: [
          ...prev.transcript,
          {
            id: `tr-act4-op-${Date.now()}`,
            timestamp: "14:21:31",
            speaker: "OPERATOR",
            languageTag: "HI-EN",
            text: "Confirm hai. Lot M-112, Net 0.45 kg, Batch B-409 seal karo.",
            entities: [
              { key: "READ-BACK", value: "CONFIRMED", tone: "emerald" },
              { key: "LOT", value: "M-112", tone: "emerald" },
              { key: "SHA-256", value: step3Hash.short, tone: "emerald" },
            ],
          },
          {
            id: `tr-act4-agent-${Date.now() + 1}`,
            timestamp: "14:21:32",
            speaker: "VAK-GMP",
            languageTag: "ALCOA+ SEALED",
            text: `Step 03 cryptographically sealed (${step3Hash.short}). Batch B-409 audit trail updated contemporaneously.`,
            entities: [{ key: "Δ LATENCY", value: "0.3s", tone: "emerald" }],
          },
        ],
      };
    });

    this.schedule(650, () => {
      this.updateState((prev) => ({
        ...prev,
        acousticState: "IDLE",
      }));
    });
  }

  public cancelReadback() {
    this.updateState((prev) => ({
      ...prev,
      stagedReadback: null,
      acousticState: "IDLE",
      batchStatus: "IN_PROGRESS",
      steps: prev.steps.map((s) =>
        s.status === "AWAITING_READBACK" ? { ...s, status: "ACTIVE" } : s
      ),
      transcript: [
        ...prev.transcript,
        {
          id: `tr-undo-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString("en-GB", { hour12: false }),
          speaker: "SYSTEM",
          languageTag: "READ-BACK UNDO",
          text: "Spoken read-back cancelled by operator. Step remains unsealed.",
        },
      ],
    }));
  }

  private playAct4ReadbackAndAlcoaSeal() {
    this.updateState((prev) => this.createCleanBaselineForStage(prev, 4));

    this.schedule(220, () => {
      this.confirmReadback();
    });
  }
}
