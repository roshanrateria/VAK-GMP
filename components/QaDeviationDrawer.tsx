"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  FileWarning,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { QaDeviation } from "@/lib/types";

interface QaDeviationDrawerProps {
  deviation: QaDeviation | null;
  pinError?: string | null;
  onAuthorizeSwap: (qaPin: string) => void;
  onMaintainHardStop: (qaPin: string) => void;
}

const SPRING_TRANSITION = {
  type: "spring" as const,
  stiffness: 500,
  damping: 38,
  mass: 0.8,
};

export function QaDeviationDrawer({
  deviation,
  pinError,
  onAuthorizeSwap,
  onMaintainHardStop,
}: QaDeviationDrawerProps) {
  const [qaPin, setQaPin] = useState("");

  useEffect(() => {
    setQaPin("");
  }, [deviation?.id]);

  if (!deviation) {
    return (
      <section
        data-studio-target="qa-drawer"
        className="w-[48%] h-full bg-[#FFFFFF] flex flex-col min-w-0"
      >
        <div className="h-[36px] px-2.5 bg-[#F5F6F4] border-b border-[#DFE3DE] flex items-center justify-between gap-2 flex-nowrap shrink-0">
          <span className="font-sans font-semibold text-[10px] uppercase tracking-[0.08em] text-[#5A6560] whitespace-nowrap truncate">
            QA AUTHORIZATION & OOS
          </span>
          <span className="px-1.5 py-0.5 rounded-[3px] border border-[#0D7A5F]/40 bg-[#E8F5F0] font-mono text-[9px] font-semibold text-[#0D7A5F] whitespace-nowrap shrink-0">
            0 ACTIVE DEVIATIONS
          </span>
        </div>

        <div className="flex-1 min-h-0 p-2.5 flex flex-col justify-between gap-2 bg-[#FFFFFF] overflow-y-auto instrument-scroll">
          <div className="border border-[#DFE3DE] rounded-[5px] bg-[#F5F6F4] px-2.5 py-2">
            <div className="flex items-center gap-1.5 text-[#0D7A5F] font-mono text-[10.5px] font-semibold whitespace-nowrap">
              <ShieldCheck size={13} strokeWidth={1.5} className="shrink-0" />
              <span>POLICY GATEWAY ARMED · ZERO OOS BLOCKS</span>
            </div>
          </div>

          {/* Live Guardrail Matrix */}
          <div className="border border-[#DFE3DE] rounded-[5px] bg-[#FFFFFF] divide-y divide-[#DFE3DE]">
            <div className="px-2.5 py-1 bg-[#F5F6F4] font-mono text-[9px] font-semibold uppercase tracking-[0.06em] text-[#5A6560] flex items-center justify-between">
              <span>LIVE GUARDRAIL MATRIX</span>
              <span>ENFORCEMENT</span>
            </div>
            {[
              {
                rule: "LOT QUARANTINE LOCK",
                meta: "ERP / EXPIRY",
              },
              {
                rule: "CASCADE PRESSURE >= 15.0 PA",
                meta: "SOP-CLN-204 R4",
              },
              {
                rule: "SPOKEN READ-BACK GATE",
                meta: "ALCOA+ COMMIT",
              },
            ].map((item) => (
              <div
                key={item.rule}
                className="px-2.5 py-1.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0D7A5F] shrink-0" />
                  <span className="font-mono text-[10px] font-medium text-[#111513] truncate">
                    {item.rule}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono text-[9px] text-[#5A6560]">
                    {item.meta}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-[3px] border border-[#0D7A5F]/30 bg-[#E8F5F0] font-mono text-[8.5px] font-semibold text-[#0D7A5F]">
                    ARMED
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
            <div className="p-2 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] min-w-0">
              <span className="block text-[8.5px] text-[#5A6560] uppercase tracking-[0.05em]">
                ON-DUTY QA WITNESS
              </span>
              <span className="block text-[#111513] font-semibold whitespace-nowrap truncate mt-0.5">
                DR. S. KULKARNI
              </span>
              <span className="block text-[9px] text-[#5A6560] whitespace-nowrap">
                ID #QA-402 · Ed25519
              </span>
            </div>
            <div className="p-2 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] min-w-0">
              <span className="block text-[8.5px] text-[#5A6560] uppercase tracking-[0.05em]">
                REGULATORY PROFILE
              </span>
              <span className="block text-[#111513] font-semibold whitespace-nowrap truncate mt-0.5">
                REVISED SCHEDULE M
              </span>
              <span className="block text-[9px] text-[#5A6560] whitespace-nowrap">
                21 CFR PART 11
              </span>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isOpenHold = deviation.status === "OPEN_HOLD";
  const isCleared = deviation.status === "AUTHORIZED_CLEARED";

  return (
    <motion.section
      key={deviation.id}
      data-studio-target="qa-drawer"
      initial={{ opacity: 0.5, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_TRANSITION}
      className={`w-[48%] h-full bg-[#FFFFFF] flex flex-col min-w-0 border-l-[3px] ${
        isCleared
          ? "border-l-[#0D7A5F]"
          : "border-l-[#B91C1C]"
      }`}
    >
      {/* Header */}
      <div
        className={`h-[36px] px-2.5 border-b border-[#DFE3DE] flex items-center justify-between gap-2 flex-nowrap shrink-0 ${
          isCleared ? "bg-[#E8F5F0]" : "bg-[#FEE2E2] hazard-hatch"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {isCleared ? (
            <CheckCircle2
              size={13}
              strokeWidth={1.5}
              className="text-[#0D7A5F] shrink-0"
            />
          ) : (
            <FileWarning
              size={13}
              strokeWidth={1.5}
              className="text-[#B91C1C] shrink-0"
            />
          )}
          <span
            className={`font-mono text-[10px] font-semibold tracking-[0.04em] truncate ${
              isCleared ? "text-[#0D7A5F]" : "text-[#B91C1C]"
            }`}
          >
            OOS DEVIATION · {deviation.code}
          </span>
        </div>

        <span
          className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[9px] font-semibold uppercase whitespace-nowrap ${
            isCleared
              ? "bg-[#0D7A5F] text-[#FFFFFF]"
              : "bg-[#B91C1C] text-[#FFFFFF]"
          }`}
        >
          {isCleared
            ? "CLEARED · LOT M-112"
            : deviation.status === "HARD_STOP_MAINTAINED"
            ? "HARD STOP LOCKED"
            : "QA_HOLD ACTIVE"}
        </span>
      </div>

      {/* Scrollable Compact Report Body */}
      <div className="flex-1 min-h-0 overflow-y-auto instrument-scroll p-2 space-y-1.5">
        {/* Single-line Regulatory Citations */}
        <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] font-mono text-[9px] text-[#111513] whitespace-nowrap overflow-hidden">
          <span className="truncate">CITING: {deviation.citedRegulation}</span>
          <span className="text-[#5A6560] shrink-0">{deviation.citedSop}</span>
        </div>

        {/* Auto-Drafted 2-Line Clinical Report + Compact Thumbnail */}
        <div className="flex gap-2 items-start">
          <div className="flex-1 min-w-0">
            <span className="block font-mono text-[8.5px] uppercase tracking-[0.06em] text-[#5A6560] mb-0.5">
              REGULATOR-READY OOS REPORT (AUTO-TRANSLATED)
            </span>
            <p className="font-sans text-[10.5px] leading-[1.35] text-[#111513] line-clamp-2">
              {deviation.englishReport}
            </p>
            <p className="font-mono text-[9px] text-[#5A6560] mt-1 truncate">
              AUDIO [{deviation.audioTimestamp}]: &ldquo;
              {deviation.hinglishSource}&rdquo;
            </p>
          </div>

          {deviation.capturedFrameUrl && (
            <div className="w-[96px] shrink-0 border border-[#DFE3DE] rounded-[4px] overflow-hidden bg-[#0D100F]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={deviation.capturedFrameUrl}
                alt="Captured cleanroom optical frame"
                className="w-full h-[50px] object-cover block"
              />
              <div className="px-1 py-0.5 font-mono text-[8px] text-[#F1F4F2] text-center bg-[#161B19]">
                {deviation.audioTimestamp}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Pinned Dual-Witness Electronic Signature Footer */}
      <div className="shrink-0 border-t border-[#DFE3DE] bg-[#F5F6F4] p-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2 flex-nowrap">
          <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.04em] text-[#111513] flex items-center gap-1 whitespace-nowrap truncate">
            <UserCheck size={11} strokeWidth={1.5} className="text-[#1E50B5] shrink-0" />
            <span>
              QA: {deviation.qaReviewer} · {deviation.qaBadgeId}
            </span>
          </span>
          {deviation.recommendedLot && (
            <span className="font-mono text-[9px] text-[#0D7A5F] font-semibold whitespace-nowrap shrink-0">
              SWAP: M-112
            </span>
          )}
        </div>

        {/* Inline Part 11 Re-Auth PIN Bar OR Signed Ed25519 Fingerprint Badge */}
        {isOpenHold ? (
          <div className="flex items-center gap-1.5 bg-[#FFFFFF] border border-[#DFE3DE] rounded-[4px] px-1.5 py-1 flex-nowrap">
            <KeyRound size={11} strokeWidth={1.5} className="text-[#1E50B5] shrink-0" />
            <label
              htmlFor="qa-part11-pin"
              className="font-mono text-[8.5px] font-semibold text-[#5A6560] whitespace-nowrap shrink-0"
            >
              QA PIN
            </label>
            <input
              id="qa-part11-pin"
              data-studio-target="qa-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={qaPin}
              onChange={(e) => setQaPin(e.target.value)}
              placeholder="4029"
              className="w-[62px] px-1.5 py-0.5 rounded-[3px] border border-[#DFE3DE] bg-[#F5F6F4] font-mono text-[9.5px] text-[#111513] focus:outline-none focus:border-[#1E50B5]"
            />
            <button
              type="button"
              data-studio-target="fill-qa-pin-btn"
              onClick={() => setQaPin("4029")}
              className="px-1.5 py-0.5 rounded-[3px] border border-[#1E50B5]/35 bg-[#EEF3FC] font-mono text-[8.5px] font-semibold text-[#1E50B5] hover:bg-[#DFE9FB] cursor-pointer whitespace-nowrap shrink-0"
            >
              FILL QA-402
            </button>
            {pinError && (
              <span
                data-studio-target="qa-pin-error"
                className="font-mono text-[8.5px] font-semibold text-[#B91C1C] truncate"
              >
                {pinError}
              </span>
            )}
          </div>
        ) : (
          isCleared && (
            <div
              data-studio-target="ed25519-badge"
              className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-[4px] border border-[#0D7A5F]/40 bg-[#E8F5F0] font-mono text-[8.5px] text-[#0D7A5F] whitespace-nowrap overflow-hidden"
            >
              <span className="font-semibold flex items-center gap-1 shrink-0">
                <ShieldCheck size={11} strokeWidth={1.5} />
                <span>
                  Ed25519 SIG ·{" "}
                  {deviation.signatureValid === false ? "INVALID" : "VALID"}
                </span>
              </span>
              <span className="truncate text-[#111513]">
                {deviation.publicKeyFingerprint
                  ? `FP ${deviation.publicKeyFingerprint.slice(0, 12)}`
                  : "WITNESS OP-108 + #QA-402"}
                {typeof deviation.signoffDurationS === "number"
                  ? ` · ${deviation.signoffDurationS.toFixed(1)}s`
                  : ""}
              </span>
            </div>
          )
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-studio-target="authorize-swap-btn"
            disabled={isCleared}
            onClick={() => onAuthorizeSwap(qaPin)}
            className={`flex-1 px-2 py-1.5 rounded-[4px] border font-mono text-[9.5px] font-semibold tracking-[0.02em] whitespace-nowrap transition-colors active:translate-y-[0.5px] ${
              isCleared
                ? "bg-[#E8F5F0] border-[#0D7A5F] text-[#0D7A5F] cursor-default"
                : "bg-[#0D7A5F] border-[#0D7A5F] text-[#FFFFFF] hover:bg-[#0B664F] cursor-pointer"
            }`}
          >
            {isCleared
              ? `SIGNED ${deviation.qaBadgeId} @ ${deviation.resolvedAt}`
              : "AUTHORIZE LOT SWAP & CLEAR HOLD"}
          </button>

          <button
            type="button"
            disabled={!isOpenHold}
            onClick={() => onMaintainHardStop(qaPin)}
            className={`px-2 py-1.5 rounded-[4px] border font-mono text-[9.5px] font-semibold whitespace-nowrap flex items-center gap-1 shrink-0 active:translate-y-[0.5px] ${
              !isOpenHold
                ? "bg-[#F5F6F4] border-[#DFE3DE] text-[#8A9691] cursor-default"
                : "bg-[#FFFFFF] border-[#B91C1C] text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
            }`}
          >
            <Lock size={10} strokeWidth={1.5} /> MAINTAIN HARD STOP
          </button>
        </div>
      </div>
    </motion.section>
  );
}
