"use client";

import React, { useState } from "react";
import {
  Activity,
  CheckCircle2,
  Download,
  FileCheck2,
  Lock,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import {
  BenchmarksResponse,
  CapaBriefItem,
  ToolTraceItem,
} from "@/lib/types";

interface AgentTracePanelProps {
  toolTraces: ToolTraceItem[];
  capaBrief: CapaBriefItem[];
  benchmarks?: BenchmarksResponse | null;
  chainValid?: boolean;
  brokenAtStep?: number | null;
  verifiedSteps?: number;
  onSimulateTamper?: () => void;
  onExportPart11Json?: () => void;
  onOpenBenchmarksTab?: () => void;
}

function fmtStat(
  val: number | null | undefined,
  unit: string,
  digits = 0
): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return "--";
  }
  return `${val.toFixed(digits)}${unit}`;
}

export function AgentTracePanel({
  toolTraces,
  capaBrief,
  benchmarks,
  chainValid = true,
  brokenAtStep = null,
  verifiedSteps = 1,
  onSimulateTamper,
  onExportPart11Json,
  onOpenBenchmarksTab,
}: AgentTracePanelProps) {
  const [activeTab, setActiveTab] = useState<"WATERFALL" | "CAPA" | "BENCHMARKS">(
    "WATERFALL"
  );

  const ttfaStat = benchmarks?.metrics?.audio_ttfa_ms;
  const policyStat = benchmarks?.metrics?.policy_intercept_ms;
  const erpStat = benchmarks?.metrics?.erp_scada_tool_ms;
  const esignStat = benchmarks?.metrics?.dual_witness_signoff_s;
  const alcoaStat = benchmarks?.metrics?.alcoa_commit_delta_ms;

  const effectiveChainValid =
    benchmarks?.chain_verification !== undefined &&
    benchmarks?.chain_verification !== null
      ? benchmarks.chain_verification.chain_valid && chainValid
      : chainValid;
  const effectiveBrokenStep =
    brokenAtStep ?? benchmarks?.chain_verification?.broken_at_step ?? null;
  const effectiveVerifiedSteps =
    benchmarks?.chain_verification?.verified_steps ?? verifiedSteps;

  return (
    <section
      data-studio-target="tool-waterfall"
      className="w-[52%] h-full bg-[#FFFFFF] border-r border-[#DFE3DE] flex flex-col min-w-0"
    >
      {/* Compact Single-Line Tab Strip */}
      <div className="h-[36px] px-2 bg-[#F5F6F4] border-b border-[#DFE3DE] flex items-center justify-between flex-nowrap overflow-hidden gap-1 shrink-0">
        <div className="flex items-center flex-nowrap gap-1 min-w-0">
          <button
            type="button"
            data-studio-target="tool-trace-tab"
            onClick={() => setActiveTab("WATERFALL")}
            className={`px-1.5 py-1 rounded-[4px] font-sans font-semibold text-[9.5px] uppercase tracking-[0.04em] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === "WATERFALL"
                ? "bg-[#FFFFFF] border border-[#DFE3DE] text-[#111513]"
                : "text-[#5A6560] hover:text-[#111513]"
            }`}
          >
            <Terminal size={10} strokeWidth={1.5} className="shrink-0" />
            <span>TOOL TRACE</span>
          </button>

          <button
            type="button"
            data-studio-target="capa-tab"
            onClick={() => setActiveTab("CAPA")}
            className={`px-1.5 py-1 rounded-[4px] font-sans font-semibold text-[9.5px] uppercase tracking-[0.04em] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === "CAPA"
                ? "bg-[#FFFFFF] border border-[#DFE3DE] text-[#111513]"
                : "text-[#5A6560] hover:text-[#111513]"
            }`}
          >
            <FileCheck2 size={10} strokeWidth={1.5} className="shrink-0" />
            <span>CAPA</span>
            {capaBrief.length > 0 && (
              <span className="px-1 rounded-[3px] bg-[#0D7A5F] text-[#FFFFFF] font-mono text-[8.5px]">
                {capaBrief.length}
              </span>
            )}
          </button>

          <button
            type="button"
            data-studio-target="benchmarks-tab"
            onClick={() => {
              setActiveTab("BENCHMARKS");
              onOpenBenchmarksTab?.();
            }}
            className={`px-1.5 py-1 rounded-[4px] font-sans font-semibold text-[9.5px] uppercase tracking-[0.04em] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === "BENCHMARKS"
                ? "bg-[#FFFFFF] border border-[#DFE3DE] text-[#111513]"
                : "text-[#5A6560] hover:text-[#111513]"
            }`}
          >
            <Activity size={10} strokeWidth={1.5} className="shrink-0" />
            <span>BENCHMARKS</span>
          </button>
        </div>

        <span
          className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[8.5px] tracking-[0.04em] whitespace-nowrap shrink-0 ${
            !effectiveChainValid
              ? "border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C] font-semibold"
              : "border-[#DFE3DE] bg-[#FFFFFF] text-[#5A6560]"
          }`}
        >
          {!effectiveChainValid ? "TAMPERED" : "PARALLEL"}
        </span>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto instrument-scroll p-2.5 space-y-2">
        {activeTab === "WATERFALL" ? (
          toolTraces.map((trace) => {
            const isBlocked = trace.status === "POLICY_BLOCKED";
            const isWarn = trace.status === "WARNING";

            const borderClass = isBlocked
              ? "border-[#B91C1C] border-l-[3px] border-l-[#B91C1C] bg-[#FEE2E2]/35"
              : isWarn
              ? "border-[#B45309]/60 border-l-[3px] border-l-[#B45309] bg-[#FEF3C7]/30"
              : "border-[#DFE3DE] bg-[#FFFFFF]";

            const barColor = isBlocked
              ? "bg-[#B91C1C]"
              : isWarn
              ? "bg-[#B45309]"
              : "bg-[#0D7A5F]";

            const barWidthPct = Math.min(
              100,
              Math.max(8, (trace.durationMs / 250) * 100)
            );

            return (
              <div
                key={trace.id}
                className={`rounded-[5px] border p-2 ${borderClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isBlocked ? (
                      <Lock
                        size={12}
                        strokeWidth={1.5}
                        className="text-[#B91C1C] shrink-0"
                      />
                    ) : isWarn ? (
                      <ShieldAlert
                        size={12}
                        strokeWidth={1.5}
                        className="text-[#B45309] shrink-0"
                      />
                    ) : (
                      <CheckCircle2
                        size={12}
                        strokeWidth={1.5}
                        className="text-[#0D7A5F] shrink-0"
                      />
                    )}
                    <span className="font-mono text-[10px] font-semibold text-[#111513] truncate">
                      {trace.toolName}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isBlocked && (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[#B91C1C] text-[#FFFFFF] font-mono text-[8px] font-semibold uppercase tracking-[0.06em]">
                        INFRASTRUCTURE BLOCK
                      </span>
                    )}
                    <span className="font-mono text-[10px] font-medium text-[#111513]">
                      {trace.durationMs}ms
                    </span>
                  </div>
                </div>

                {/* Timing Waterfall Bar */}
                <div className="w-full h-[3px] bg-[#F5F6F4] rounded-[2px] my-1.5 overflow-hidden">
                  <div
                    className={`h-full ${barColor}`}
                    style={{ width: `${barWidthPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`font-mono text-[10px] font-medium ${
                      isBlocked
                        ? "text-[#B91C1C]"
                        : isWarn
                        ? "text-[#B45309]"
                        : "text-[#0D7A5F]"
                    }`}
                  >
                    {trace.resultSummary}
                  </span>
                  {trace.supersededRejected && (
                    <span className="px-1.5 py-0.5 rounded-[3px] border border-[#DFE3DE] bg-[#F5F6F4] font-mono text-[9px] text-[#5A6560]">
                      {trace.supersededRejected}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        ) : activeTab === "CAPA" ? (
          capaBrief.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5A6560]">
                SHIFT CAPA BRIEF · PENDING BATCH SIGN-OFF
              </span>
              <p className="font-sans text-[11px] text-[#5A6560] mt-1 max-w-[280px]">
                Spoken cleanroom anomalies, Policy Gateway interventions, and HVAC
                telemetry events aggregate here upon ALCOA+ sealing (Act 4).
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="p-2 rounded-[5px] border border-[#0D7A5F] bg-[#E8F5F0] flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold text-[#0D7A5F]">
                  DAILY AUDIT-READINESS BRIEF · BATCH B-409
                </span>
                <span className="font-mono text-[9px] text-[#0D7A5F]">
                  100% TRACEABLE
                </span>
              </div>

              {capaBrief.map((item) => (
                <div
                  key={item.id}
                  className="p-2 rounded-[5px] border border-[#DFE3DE] bg-[#FFFFFF]"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.06em] text-[#1E50B5]">
                      {item.category.replace("_", " ")}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9px] ${
                        item.status === "OPEN · PENDING QA"
                          ? "border-[#B91C1C]/40 bg-[#FEE2E2] text-[#B91C1C] font-semibold"
                          : "border-[#DFE3DE] bg-[#F5F6F4] text-[#0D7A5F]"
                      }`}
                    >
                      {item.status} · {item.timestamp}
                    </span>
                  </div>
                  <p className="font-sans text-[11px] font-medium text-[#111513]">
                    {item.summary}
                  </p>
                  <p className="font-mono text-[10px] text-[#5A6560] mt-1">
                    CAPA: {item.actionTaken}
                  </p>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="h-full flex flex-col justify-between gap-2">
            <div className="border border-[#DFE3DE] rounded-[5px] bg-[#FFFFFF] divide-y divide-[#DFE3DE]">
              <div className="px-2.5 py-1 bg-[#F5F6F4] font-mono text-[9px] font-semibold uppercase tracking-[0.06em] text-[#5A6560] flex items-center justify-between">
                <span>LIVE 21 CFR PART 11 TELEMETRY</span>
                <span>{benchmarks?.total_samples ?? 0} SAMPLES</span>
              </div>

              {/* Row 1: TTFA p50 / p95 */}
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-semibold text-[#111513]">
                  TTFA p50 / p95
                </span>
                <span className="font-mono text-[9.5px] text-[#1E50B5] font-semibold">
                  {fmtStat(ttfaStat?.p50, "ms")} / {fmtStat(ttfaStat?.p95, "ms")}
                  {ttfaStat?.samples ? ` (${ttfaStat.samples}n)` : ""}
                </span>
              </div>

              {/* Row 2: Policy Callback + ERP/SCADA */}
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-semibold text-[#111513]">
                  POLICY CALLBACK
                </span>
                <span className="font-mono text-[9.5px] text-[#0D7A5F] font-semibold">
                  {fmtStat(policyStat?.last ?? policyStat?.p50, "ms")} · ERP{" "}
                  {fmtStat(erpStat?.p50, "ms")}
                </span>
              </div>

              {/* Row 3: Dual-Witness E-Sign */}
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-semibold text-[#111513]">
                  DUAL-WITNESS E-SIGN
                </span>
                <span className="font-mono text-[9.5px] text-[#0D7A5F] font-semibold">
                  {fmtStat(esignStat?.last ?? esignStat?.p50, "s", 2)} · SEAL{" "}
                  {fmtStat(alcoaStat?.last ?? alcoaStat?.p50, "ms")}
                </span>
              </div>

              {/* Row 4: ALCOA+ Chain Status */}
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-semibold text-[#111513]">
                  ALCOA+ CHAIN STATUS
                </span>
                <span
                  data-studio-target="chain-status-badge"
                  className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9px] font-semibold whitespace-nowrap ${
                    effectiveChainValid
                      ? "border-[#0D7A5F]/40 bg-[#E8F5F0] text-[#0D7A5F]"
                      : "border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C]"
                  }`}
                >
                  {effectiveChainValid
                    ? `VALID · ${effectiveVerifiedSteps} STEPS`
                    : `TAMPER DETECTED: STEP ${String(
                        effectiveBrokenStep ?? 2
                      ).padStart(2, "0")}`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-studio-target="simulate-tamper-btn"
                onClick={onSimulateTamper}
                className="flex-1 px-2 py-1.5 rounded-[4px] border border-[#B91C1C] bg-[#FFFFFF] hover:bg-[#FEE2E2] font-mono text-[9px] font-semibold text-[#B91C1C] whitespace-nowrap cursor-pointer active:translate-y-[0.5px]"
              >
                SIMULATE TAMPER
              </button>
              <button
                type="button"
                data-studio-target="export-part11-btn"
                onClick={onExportPart11Json}
                className="flex-1 px-2 py-1.5 rounded-[4px] border border-[#1E50B5] bg-[#1E50B5] hover:bg-[#184194] font-mono text-[9px] font-semibold text-[#FFFFFF] whitespace-nowrap flex items-center justify-center gap-1 cursor-pointer active:translate-y-[0.5px]"
              >
                <Download size={10} strokeWidth={1.5} />
                <span>EXPORT PART 11 JSON</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
