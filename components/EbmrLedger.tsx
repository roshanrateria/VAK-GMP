"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Link2,
  Lock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useHashScramble } from "@/hooks/useHashScramble";
import { BatchGlobalStatus, EbmrStep, StagedReadback } from "@/lib/types";

interface EbmrLedgerProps {
  batchStatus: BatchGlobalStatus;
  steps: EbmrStep[];
  stagedReadback: StagedReadback | null;
  onConfirmReadback: () => void;
  onCancelReadback: () => void;
  onRunScenario: (act: 1 | 2 | 3 | 4) => void;
}

const SPRING_PHYSICS = {
  type: "spring" as const,
  stiffness: 500,
  damping: 38,
  mass: 0.8,
};

function batchBadgeProps(status: BatchGlobalStatus) {
  switch (status) {
    case "QA_HOLD":
      return {
        label: "QA_HOLD · POLICY LOCKED",
        container: "bg-[#FEE2E2] border-[#B91C1C] text-[#B91C1C]",
        stripe: "border-l-[3px] border-l-[#B91C1C]",
      };
    case "AWAITING_READBACK":
      return {
        label: "AWAITING SPOKEN READ-BACK",
        container: "bg-[#FEF3C7] border-[#B45309] text-[#B45309]",
        stripe: "border-l-[3px] border-l-[#B45309]",
      };
    case "ALCOA_VERIFIED":
      return {
        label: "ALCOA+ VERIFIED",
        container: "bg-[#E8F5F0] border-[#0D7A5F] text-[#0D7A5F]",
        stripe: "border-l-[3px] border-l-[#0D7A5F]",
      };
    default:
      return {
        label: "IN PROGRESS",
        container: "bg-[#EBF1FC] border-[#1E50B5] text-[#1E50B5]",
        stripe: "border-l-[3px] border-l-[#1E50B5]",
      };
  }
}

function EbmrStepRow({ step, isLast }: { step: EbmrStep; isLast: boolean }) {
  const animatedHash = useHashScramble(step.sha256, step.status);

  const isVerified = step.status === "VERIFIED";
  const isHold = step.status === "QA_HOLD";
  const isReadback = step.status === "AWAITING_READBACK";
  const isActive = step.status === "ACTIVE";

  const nodeColor = isVerified
    ? "bg-[#0D7A5F] border-[#0D7A5F] text-[#FFFFFF]"
    : isHold
    ? "bg-[#B91C1C] border-[#B91C1C] text-[#FFFFFF]"
    : isReadback
    ? "bg-[#B45309] border-[#B45309] text-[#FFFFFF]"
    : isActive
    ? "bg-[#1E50B5] border-[#1E50B5] text-[#FFFFFF]"
    : "bg-[#FFFFFF] border-[#D1D6D1] text-[#5A6560]";

  const cardAccent = isHold
    ? "border-[#B91C1C] border-l-[3px] border-l-[#B91C1C] bg-[#FFFFFF]"
    : isReadback
    ? "border-[#B45309] border-l-[3px] border-l-[#B45309] bg-[#FFFFFF]"
    : isActive
    ? "border-[#1E50B5] bg-[#FFFFFF]"
    : "border-[#DFE3DE] bg-[#FFFFFF]";

  const statusPill = isVerified
    ? "bg-[#E8F5F0] text-[#0D7A5F] border-[#0D7A5F]/30"
    : isHold
    ? "bg-[#FEE2E2] text-[#B91C1C] border-[#B91C1C]/40"
    : isReadback
    ? "bg-[#FEF3C7] text-[#B45309] border-[#B45309]/40"
    : isActive
    ? "bg-[#EBF1FC] text-[#1E50B5] border-[#1E50B5]/30"
    : "bg-[#F5F6F4] text-[#5A6560] border-[#DFE3DE]";

  return (
    <div className="relative flex gap-2">
      {/* Vertical Structural Rail */}
      <div className="flex flex-col items-center shrink-0 pt-1.5">
        <div
          className={`w-[20px] h-[20px] rounded-[4px] border font-mono text-[10px] font-semibold flex items-center justify-center z-10 ${nodeColor}`}
        >
          {step.stepNumber}
        </div>
        {!isLast && <div className="w-[1px] flex-1 bg-[#D1D6D1] my-0.5" />}
      </div>

      {/* Step Card */}
      <div
        className={`flex-1 rounded-[5px] border py-1.5 px-2 ${
          isLast ? "mb-0" : "mb-1"
        } transition-colors ${cardAccent}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-sans font-semibold text-[11.5px] leading-tight tracking-[-0.01em] text-[#111513]">
                {step.title}
              </h3>
              {step.lotId && (
                <span className="px-1.5 py-0.5 rounded-[3px] bg-[#F5F6F4] border border-[#DFE3DE] font-mono text-[9.5px] leading-none font-medium text-[#111513]">
                  {step.lotId}
                </span>
              )}
            </div>
            <p className="font-sans text-[10.5px] leading-tight text-[#5A6560] mt-0.5">
              {step.materialSpec}
            </p>
          </div>

          <span
            className={`px-1.5 py-0.5 rounded-[4px] border font-mono text-[9px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap shrink-0 flex items-center gap-1 ${statusPill}`}
          >
            {isVerified && <CheckCircle2 size={10} strokeWidth={1.5} />}
            {isHold && <Lock size={10} strokeWidth={1.5} />}
            {isReadback && <Clock size={10} strokeWidth={1.5} />}
            {step.status.replace("_", " ")}
          </span>
        </div>

        {/* Telemetry & Gravimetric Strip */}
        <div className="mt-1 pt-1 border-t border-[#DFE3DE]/80 flex items-center justify-between gap-2 flex-wrap font-mono text-[9.5px]">
          <div className="flex items-center gap-2.5 text-[#5A6560]">
            {step.targetQty && (
              <span>
                TARGET:{" "}
                <strong className="text-[#111513] font-medium">
                  {step.targetQty}
                </strong>
              </span>
            )}
            {step.actualQty && (
              <span>
                ACTUAL:{" "}
                <strong
                  className={
                    isHold
                      ? "text-[#B91C1C] font-semibold"
                      : isVerified
                      ? "text-[#0D7A5F] font-semibold"
                      : "text-[#111513] font-medium"
                  }
                >
                  {step.actualQty}
                </strong>
              </span>
            )}
            {step.qaWitnessId && (
              <span className="text-[#0D7A5F]">WITNESS: {step.qaWitnessId}</span>
            )}
          </div>

          {/* ALCOA+ Hash Seal Stamp */}
          {step.sha256 ? (
            <div className="flex items-center gap-1.5">
              {step.deltaSec && (
                <span className="px-1.5 py-0.5 rounded-[3px] bg-[#E8F5F0] text-[#0D7A5F] font-mono text-[9px] font-semibold leading-none">
                  CONTEMPORANEOUS · {step.deltaSec}
                </span>
              )}
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-[#F5F6F4] border border-[#DFE3DE] text-[#111513] font-mono text-[9px] leading-none">
                <Link2 size={9} strokeWidth={1.5} className="text-[#0D7A5F]" />
                SHA-256 {animatedHash}
              </span>
              {step.timestamp && (
                <span className="text-[#5A6560] text-[9px]">{step.timestamp}</span>
              )}
            </div>
          ) : (
            step.note && (
              <span
                className={`text-[9.5px] ${
                  isHold ? "text-[#B91C1C] font-medium" : "text-[#5A6560]"
                }`}
              >
                {step.note}
              </span>
            )
          )}
        </div>
      </div>
    </div>
  );
}

export function EbmrLedger({
  batchStatus,
  steps,
  stagedReadback,
  onConfirmReadback,
  onCancelReadback,
  onRunScenario,
}: EbmrLedgerProps) {
  const badge = batchBadgeProps(batchStatus);
  const verifiedCount = steps.filter((s) => s.status === "VERIFIED").length;

  return (
    <section
      data-studio-target="ebmr-ledger"
      className="w-full h-[60%] min-h-[296px] flex flex-col border-b border-[#DFE3DE] bg-[#F5F6F4]"
    >
      {/* Top Batch Status Strip */}
      <div
        className={`h-[34px] bg-[#FFFFFF] border-b border-[#DFE3DE] px-3 flex items-center justify-between gap-2 shrink-0 ${badge.stripe}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-sans font-semibold text-[10.5px] uppercase tracking-[0.08em] text-[#5A6560] whitespace-nowrap">
            CONTEMPORANEOUS eBMR LEDGER
          </span>
          <span
            className={`px-2 py-0.5 rounded-[4px] border font-mono text-[9.5px] font-semibold tracking-[0.04em] whitespace-nowrap ${badge.container}`}
          >
            {badge.label}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Demo Quick Choreography Strip */}
          <div className="hidden md:flex items-center gap-1 pr-2 border-r border-[#DFE3DE]">
            <span className="font-mono text-[9px] uppercase tracking-[0.06em] text-[#5A6560] mr-0.5">
              ACTS
            </span>
            {([1, 2, 3, 4] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => onRunScenario(act)}
                title={`Run Demo Act ${act}`}
                className="w-[19px] h-[19px] rounded-[3px] border border-[#DFE3DE] bg-[#F5F6F4] hover:border-[#111513] hover:bg-[#FFFFFF] font-mono text-[10px] font-medium text-[#111513] cursor-pointer active:translate-y-[0.5px]"
              >
                {act}
              </button>
            ))}
          </div>

          <span className="font-mono text-[10px] text-[#0D7A5F] flex items-center gap-1 whitespace-nowrap">
            <ShieldCheck size={12} strokeWidth={1.5} />
            ALCOA+ ({verifiedCount}/{steps.length})
          </span>
        </div>
      </div>

      {/* Expandable Amber Spoken Read-Back Safety Bar */}
      <AnimatePresence initial={false}>
        {stagedReadback && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SPRING_PHYSICS}
            className="overflow-hidden bg-[#FEF3C7] border-b border-[#B45309] shrink-0"
          >
            <div className="px-3 py-2 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    size={13}
                    strokeWidth={1.5}
                    className="text-[#B45309] shrink-0"
                  />
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#B45309]">
                    MANDATORY SPOKEN READ-BACK LOCK
                  </span>
                  <span className="font-sans text-[12px] font-semibold text-[#111513] truncate">
                    &ldquo;{stagedReadback.promptText}&rdquo;
                  </span>
                </div>

                {/* Progress Indicator & Readback Fields */}
                <div className="mt-1.5 flex items-center gap-3">
                  <div className="w-[130px] h-[4px] bg-[#B45309]/20 rounded-[2px] overflow-hidden shrink-0">
                    <motion.div
                      initial={{ width: "15%" }}
                      animate={{ width: `${stagedReadback.progressPct}%` }}
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full bg-[#B45309]"
                    />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {stagedReadback.fields.map((f) => (
                      <span
                        key={f.label}
                        className="px-1.5 py-0.5 rounded-[3px] bg-[#FFFFFF] border border-[#B45309]/40 font-mono text-[9px] text-[#111513]"
                      >
                        {f.label}: <strong>{f.value}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-studio-target="confirm-readback-btn"
                  onClick={onConfirmReadback}
                  className="px-2.5 py-1 rounded-[4px] border border-[#0D7A5F] bg-[#0D7A5F] text-[#FFFFFF] font-mono text-[10px] font-medium hover:bg-[#0B664F] cursor-pointer active:translate-y-[0.5px]"
                >
                  CONFIRM & SEAL
                </button>
                <button
                  type="button"
                  onClick={onCancelReadback}
                  className="px-2 py-1 rounded-[4px] border border-[#B45309] bg-[#FFFFFF] text-[#B45309] font-mono text-[10px] font-medium flex items-center gap-1 hover:bg-[#F5F6F4] cursor-pointer active:translate-y-[0.5px]"
                >
                  <RotateCcw size={11} strokeWidth={1.5} /> UNDO
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scrollable Timeline Steps */}
      <div className="flex-1 min-h-0 overflow-y-auto instrument-scroll p-2 space-y-1">
        {steps.map((step, idx) => (
          <EbmrStepRow
            key={step.id}
            step={step}
            isLast={idx === steps.length - 1}
          />
        ))}
      </div>
    </section>
  );
}
