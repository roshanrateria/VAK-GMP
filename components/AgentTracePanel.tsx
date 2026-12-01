"use client";

import React, { useState } from "react";
import { CheckCircle2, FileCheck2, Lock, ShieldAlert, Terminal } from "lucide-react";
import { CapaBriefItem, ToolTraceItem } from "@/lib/types";

interface AgentTracePanelProps {
  toolTraces: ToolTraceItem[];
  capaBrief: CapaBriefItem[];
}

export function AgentTracePanel({
  toolTraces,
  capaBrief,
}: AgentTracePanelProps) {
  const [activeTab, setActiveTab] = useState<"WATERFALL" | "CAPA">("WATERFALL");

  return (
    <section
      data-studio-target="tool-waterfall"
      className="w-[52%] h-full bg-[#FFFFFF] border-r border-[#DFE3DE] flex flex-col min-w-0"
    >
      {/* Compact Single-Line Tab Strip */}
      <div className="h-[36px] px-2.5 bg-[#F5F6F4] border-b border-[#DFE3DE] flex items-center justify-between flex-nowrap overflow-hidden gap-2 shrink-0">
        <div className="flex items-center flex-nowrap gap-1 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab("WATERFALL")}
            className={`px-2 py-1 rounded-[4px] font-sans font-semibold text-[10px] uppercase tracking-[0.06em] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === "WATERFALL"
                ? "bg-[#FFFFFF] border border-[#DFE3DE] text-[#111513]"
                : "text-[#5A6560] hover:text-[#111513]"
            }`}
          >
            <Terminal size={11} strokeWidth={1.5} className="shrink-0" />
            <span>TOOL WATERFALL</span>
          </button>

          <button
            type="button"
            data-studio-target="capa-tab"
            onClick={() => setActiveTab("CAPA")}
            className={`px-2 py-1 rounded-[4px] font-sans font-semibold text-[10px] uppercase tracking-[0.06em] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === "CAPA"
                ? "bg-[#FFFFFF] border border-[#DFE3DE] text-[#111513]"
                : "text-[#5A6560] hover:text-[#111513]"
            }`}
          >
            <FileCheck2 size={11} strokeWidth={1.5} className="shrink-0" />
            <span>CAPA BRIEF</span>
            {capaBrief.length > 0 && (
              <span className="px-1 rounded-[3px] bg-[#0D7A5F] text-[#FFFFFF] font-mono text-[9px]">
                {capaBrief.length}
              </span>
            )}
          </button>
        </div>

        <span className="px-1.5 py-0.5 rounded-[3px] border border-[#DFE3DE] bg-[#FFFFFF] font-mono text-[9px] tracking-[0.05em] text-[#5A6560] whitespace-nowrap shrink-0">
          PARALLEL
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

            const barWidthPct = Math.min(100, Math.max(8, (trace.durationMs / 250) * 100));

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
        ) : capaBrief.length === 0 ? (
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
        )}
      </div>
    </section>
  );
}
