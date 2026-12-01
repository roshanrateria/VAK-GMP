"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

type SlateMode = "intro" | "live" | "outro";

interface StudioCueState {
  chapter: string;
  subtitle: string;
  highlightSelector?: string;
}

interface TargetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

declare global {
  interface Window {
    __studioReady?: boolean;
    __studioSlate?: (mode: SlateMode) => void;
    __studioCue?: (
      chapter: string,
      subtitle: string,
      highlightSelector?: string
    ) => void;
    __studioClick?: (selector?: string) => void;
  }
}

export function StudioShell({ children }: { children: React.ReactNode }) {
  const [isStudio, setIsStudio] = useState(false);
  const [slate, setSlate] = useState<SlateMode>("intro");
  const [cue, setCue] = useState<StudioCueState>({
    chapter: "01 / THE CLEANROOM PROBLEM",
    subtitle: "VAK-GMP · Real-Time Cleanroom Voice + Vision Compliance Copilot",
  });
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number }>({
    x: 640,
    y: 360,
  });
  const [cursorVisible, setCursorVisible] = useState(false);
  const [spotlightRect, setSpotlightRect] = useState<TargetRect | null>(null);
  const [clickPulse, setClickPulse] = useState<{
    x: number;
    y: number;
    key: number;
  } | null>(null);

  const bezelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const active = params.get("studio") === "1";
    setIsStudio(active);

    if (!active) return;

    const measureTarget = (selector?: string): TargetRect | null => {
      if (!selector || !bezelRef.current) return null;
      const el = document.querySelector(selector);
      if (!el) return null;
      const bezelBox = bezelRef.current.getBoundingClientRect();
      const targetBox = el.getBoundingClientRect();
      return {
        x: Math.max(0, targetBox.left - bezelBox.left),
        y: Math.max(0, targetBox.top - bezelBox.top),
        w: Math.min(bezelBox.width, targetBox.width),
        h: Math.min(bezelBox.height, targetBox.height),
      };
    };

    window.__studioSlate = (mode: SlateMode) => {
      setSlate(mode);
      if (mode !== "live") {
        setSpotlightRect(null);
        setCursorVisible(false);
      }
    };

    window.__studioCue = (
      chapter: string,
      subtitle: string,
      highlightSelector?: string
    ) => {
      setCue({ chapter, subtitle, highlightSelector });
      if (!highlightSelector) {
        setSpotlightRect(null);
        setCursorVisible(false);
        return;
      }
      const rect = measureTarget(highlightSelector);
      if (rect) {
        setSpotlightRect(rect);
        setCursorVisible(true);
        setCursorPos({
          x: Math.round(rect.x + rect.w * 0.5),
          y: Math.round(rect.y + rect.h * 0.5),
        });
      }
    };

    window.__studioClick = (selector?: string) => {
      const rect = measureTarget(selector);
      const cx = rect ? Math.round(rect.x + rect.w * 0.5) : cursorPos.x;
      const cy = rect ? Math.round(rect.y + rect.h * 0.5) : cursorPos.y;
      if (rect) {
        setSpotlightRect(rect);
        setCursorVisible(true);
        setCursorPos({ x: cx, y: cy });
      }
      setClickPulse({ x: cx, y: cy, key: Date.now() });
      window.setTimeout(() => setClickPulse(null), 260);
    };

    window.__studioReady = true;

    return () => {
      delete window.__studioReady;
      delete window.__studioSlate;
      delete window.__studioCue;
      delete window.__studioClick;
    };
  }, [cursorPos.x, cursorPos.y]);

  if (!isStudio) {
    return <div className="h-dvh w-screen overflow-hidden">{children}</div>;
  }

  return (
    <div className="h-dvh w-screen overflow-hidden bg-[#070908] p-2.5 flex flex-col gap-2 select-none">
      {/* 16:9 Studio Instrument Bezel */}
      <div
        ref={bezelRef}
        data-studio-workspace="true"
        className="flex-1 min-h-0 w-full rounded-[6px] border border-[#222926] overflow-hidden relative bg-[#0D100F]"
      >
        {children}

        {/* Crisp Rectilinear Spotlight Ring */}
        {slate === "live" && spotlightRect && (
          <motion.div
            initial={false}
            animate={{
              left: spotlightRect.x,
              top: spotlightRect.y,
              width: spotlightRect.w,
              height: spotlightRect.h,
            }}
            transition={{ type: "spring", stiffness: 460, damping: 38 }}
            className="absolute pointer-events-none z-40 border-[1.5px] border-[#0D7A5F] bg-[#0D7A5F]/[0.03]"
          >
            <span className="absolute -top-[1px] -left-[1px] w-2.5 h-2.5 border-t-2 border-l-2 border-[#1E50B5]" />
            <span className="absolute -top-[1px] -right-[1px] w-2.5 h-2.5 border-t-2 border-r-2 border-[#1E50B5]" />
            <span className="absolute -bottom-[1px] -left-[1px] w-2.5 h-2.5 border-b-2 border-l-2 border-[#1E50B5]" />
            <span className="absolute -bottom-[1px] -right-[1px] w-2.5 h-2.5 border-b-2 border-r-2 border-[#1E50B5]" />
          </motion.div>
        )}

        {/* Click Confirmation Pulse */}
        {slate === "live" && clickPulse && (
          <motion.div
            key={clickPulse.key}
            initial={{ scale: 0.6, opacity: 0.9 }}
            animate={{ scale: 1.9, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            style={{ left: clickPulse.x - 14, top: clickPulse.y - 14 }}
            className="absolute w-[28px] h-[28px] rounded-full border-2 border-[#0D7A5F] pointer-events-none z-50"
          />
        )}

        {/* Custom Precision Monochrome Vector Cursor */}
        {slate === "live" && cursorVisible && (
          <motion.div
            initial={false}
            animate={{ x: cursorPos.x, y: cursorPos.y }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="absolute top-0 left-0 pointer-events-none z-50"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2.5 2L16.5 9.2L10.2 11.1L8.1 17.2L2.5 2Z"
                fill="#111513"
                stroke="#F1F4F2"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </motion.div>
        )}

        {/* Animated Intro Slate */}
        <AnimatePresence>
          {slate === "intro" && (
            <motion.div
              key="studio-intro"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 z-50 bg-[#0A0D0C] flex flex-col items-center justify-center p-10 text-[#F1F4F2]"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
                backgroundSize: "48px 48px",
              }}
            >
              <div className="border border-[#252C29] bg-[#0D100F] rounded-[6px] px-10 py-8 max-w-[780px] w-full">
                <div className="flex items-center justify-between gap-4 pb-5 mb-6 border-b border-[#252C29]">
                  <div className="flex items-center gap-3">
                    <svg
                      width="28"
                      height="28"
                      viewBox="0 0 20 20"
                      fill="none"
                      aria-hidden="true"
                    >
                      <rect
                        x="1"
                        y="1"
                        width="18"
                        height="18"
                        rx="2"
                        stroke="#F1F4F2"
                        strokeWidth="1.4"
                      />
                      <line
                        x1="10"
                        y1="3.5"
                        x2="10"
                        y2="16.5"
                        stroke="#F1F4F2"
                        strokeWidth="1.2"
                      />
                      <line
                        x1="3.5"
                        y1="10"
                        x2="16.5"
                        y2="10"
                        stroke="#F1F4F2"
                        strokeWidth="1.2"
                      />
                      <circle
                        cx="10"
                        cy="10"
                        r="3"
                        stroke="#0D7A5F"
                        strokeWidth="1.5"
                      />
                    </svg>
                    <span className="font-sans font-semibold text-[26px] tracking-[-0.02em] text-[#F1F4F2]">
                      VAK-GMP
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-[4px] border border-[#0D7A5F] bg-[#0D7A5F]/15 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6EE7B7]">
                    PROPOSED SOLUTION DEMO
                  </span>
                </div>

                <h1 className="font-sans font-medium text-[22px] tracking-[-0.02em] text-[#F1F4F2]">
                  Voice-Vision Cleanroom GMP &amp; Contemporaneous eBMR Copilot
                </h1>

                <p className="font-mono text-[11px] uppercase tracking-[0.07em] text-[#8A9691] mt-4">
                  PS 02: VOICE-DRIVEN AGENTIC WORKFLOW AUTOMATION · GEMINI 3.8
                  LIVE + ADK
                </p>

                <div className="mt-6 pt-4 border-t border-[#252C29] grid grid-cols-3 gap-3 font-mono text-[10px] text-[#8A9691]">
                  <div className="p-2.5 rounded-[4px] border border-[#252C29] bg-[#161B19]">
                    <span className="block text-[#0D7A5F] font-semibold">
                      PROACTIVE AUDIO
                    </span>
                    <span className="text-[#F1F4F2] mt-0.5 block">
                      78 dB HEPA Noise Gate
                    </span>
                  </div>
                  <div className="p-2.5 rounded-[4px] border border-[#252C29] bg-[#161B19]">
                    <span className="block text-[#1E50B5] font-semibold">
                      POLICY GATEWAY
                    </span>
                    <span className="text-[#F1F4F2] mt-0.5 block">
                      Deterministic QA Hard Stop
                    </span>
                  </div>
                  <div className="p-2.5 rounded-[4px] border border-[#252C29] bg-[#161B19]">
                    <span className="block text-[#B45309] font-semibold">
                      ALCOA+ SEAL
                    </span>
                    <span className="text-[#F1F4F2] mt-0.5 block">
                      SHA-256 Spoken Read-Back
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Animated Outro Impact Card */}
        <AnimatePresence>
          {slate === "outro" && (
            <motion.div
              key="studio-outro"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 z-50 bg-[#0A0D0C] flex flex-col items-center justify-center p-10 text-[#F1F4F2]"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
                backgroundSize: "48px 48px",
              }}
            >
              <div className="border border-[#252C29] bg-[#0D100F] rounded-[6px] px-10 py-8 max-w-[820px] w-full">
                <div className="flex items-center justify-between pb-4 mb-6 border-b border-[#252C29]">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#0D7A5F] font-semibold">
                    CLINICAL COMPLIANCE &amp; ECONOMIC TELEMETRY
                  </span>
                  <span className="font-mono text-[10px] text-[#8A9691]">
                    SCHEDULE M · 21 CFR PART 11
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-4 mb-7">
                  <div className="p-4 rounded-[5px] border border-[#252C29] bg-[#161B19]">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[#8A9691]">
                      AUDIO RESPONSE
                    </span>
                    <span className="block font-mono text-[26px] font-semibold text-[#0D7A5F] mt-1">
                      312 ms TTFA
                    </span>
                    <span className="block font-sans text-[11px] text-[#8A9691] mt-1">
                      Hands-free Hinglish turn-taking
                    </span>
                  </div>

                  <div className="p-4 rounded-[5px] border border-[#252C29] bg-[#161B19]">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[#8A9691]">
                      UNIT ECONOMICS
                    </span>
                    <span className="block font-mono text-[26px] font-semibold text-[#F1F4F2] mt-1">
                      ~₹34 / Batch
                    </span>
                    <span className="block font-sans text-[11px] text-[#8A9691] mt-1">
                      Cloud cost for MSME pharma units
                    </span>
                  </div>

                  <div className="p-4 rounded-[5px] border border-[#252C29] bg-[#161B19]">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[#8A9691]">
                      AUDIT INTEGRITY
                    </span>
                    <span className="block font-mono text-[26px] font-semibold text-[#1E50B5] mt-1">
                      100% ALCOA+
                    </span>
                    <span className="block font-sans text-[11px] text-[#8A9691] mt-1">
                      Hash-chained &amp; Policy-gated
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#252C29] flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#F1F4F2] font-semibold">
                    VAK-GMP · Proposed Solution · Built with Google Gemini
                  </span>
                  <span className="text-[#8A9691]">
                    CLEANROOM SUITE 04 · BATCH B-409
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Synchronized Cinema Caption & Chapter Rail (34px) */}
      <footer className="h-[34px] w-full shrink-0 bg-[#0D100F] border border-[#222926] rounded-[4px] px-3 flex items-center justify-between gap-3">
        {/* Left: Chapter Pill */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-[#0D7A5F]" />
          <span className="font-mono text-[10px] font-semibold tracking-[0.06em] text-[#F1F4F2] whitespace-nowrap">
            {cue.chapter}
          </span>
        </div>

        {/* Center: Synced Subtitle */}
        <p className="font-sans text-[12px] text-[#E6EAE7] truncate text-center flex-1 min-w-0 px-2">
          {cue.subtitle}
        </p>

        {/* Right: Mandatory Clinical Watermark Pill */}
        <div className="px-2 py-0.5 rounded-[3px] bg-[#111614] border border-[#2A332F] font-mono text-[10px] tracking-[0.06em] text-[#D5DBD7] whitespace-nowrap shrink-0">
          PROPOSED SOLUTION  ·  CONCEPT PROTOTYPE
        </div>
      </footer>
    </div>
  );
}
