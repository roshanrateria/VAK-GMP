"use client";

import React, { useEffect, useRef } from "react";
import { Mic, MicOff, Waves } from "lucide-react";
import { EntityChip, TranscriptEntry } from "@/lib/types";

interface TranscriptStreamProps {
  transcript: TranscriptEntry[];
  micActive: boolean;
  onToggleMic: () => void;
  onTriggerBargeIn: () => void;
}

function chipClasses(tone: EntityChip["tone"]): string {
  switch (tone) {
    case "emerald":
      return "border-[#0D7A5F] bg-[#0D7A5F]/15 text-[#6EE7B7]";
    case "cobalt":
      return "border-[#1E50B5] bg-[#1E50B5]/20 text-[#93C5FD]";
    case "amber":
      return "border-[#B45309] bg-[#B45309]/20 text-[#FCD34D]";
    case "vermilion":
      return "border-[#B91C1C] bg-[#B91C1C]/25 text-[#FCA5A5]";
    default:
      return "border-[#252C29] bg-[#161B19] text-[#8A9691]";
  }
}

export function TranscriptStream({
  transcript,
  micActive,
  onToggleMic,
  onTriggerBargeIn,
}: TranscriptStreamProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript.length]);

  return (
    <section className="flex-1 min-h-0 bg-[#0D100F] flex flex-col">
      {/* Header */}
      <div className="px-3 py-1.5 bg-[#161B19] border-b border-[#252C29] flex items-center justify-between shrink-0">
        <span className="font-sans font-semibold text-[10px] uppercase tracking-[0.08em] text-[#8A9691]">
          BILINGUAL LIVE TRANSCRIPT STREAM [HI-EN]
        </span>
        <span className="font-mono text-[10px] text-[#8A9691]">
          {transcript.length} UTTERANCES
        </span>
      </div>

      {/* Structural Dialogue Log (No chat bubbles) */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto instrument-scroll-dark divide-y divide-[#252C29]/70 px-3"
      >
        {transcript.map((entry) => {
          const leftRuleColor =
            entry.speaker === "OPERATOR"
              ? "border-l-[#1E50B5]"
              : entry.speaker === "VAK-GMP"
              ? "border-l-[#0D7A5F]"
              : "border-l-[#5A6560]";

          const speakerColor =
            entry.speaker === "OPERATOR"
              ? "text-[#93C5FD]"
              : entry.speaker === "VAK-GMP"
              ? "text-[#6EE7B7]"
              : "text-[#8A9691]";

          return (
            <div
              key={entry.id}
              className={`py-2 pl-2.5 border-l-2 ${leftRuleColor}`}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono text-[10px] font-semibold tracking-[0.04em] ${speakerColor}`}
                  >
                    {entry.speaker} [{entry.languageTag}]
                  </span>
                  {entry.interrupted && (
                    <span className="px-1 py-0.2 rounded-[3px] border border-[#B45309] bg-[#B45309]/20 font-mono text-[9px] text-[#FCD34D]">
                      INTERRUPTED
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-[#8A9691]">
                  {entry.timestamp}
                </span>
              </div>

              <p
                className={`font-sans text-[12px] leading-[1.4] text-[#F1F4F2] ${
                  entry.interrupted ? "line-through opacity-60" : ""
                }`}
              >
                {entry.text}
              </p>

              {entry.englishGloss && (
                <p className="font-mono text-[10px] leading-[1.35] text-[#8A9691] mt-0.5">
                  GLOSS: {entry.englishGloss}
                </p>
              )}

              {entry.entities && entry.entities.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {entry.entities.map((chip, idx) => (
                    <span
                      key={`${entry.id}-chip-${idx}`}
                      className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9px] tracking-[0.04em] ${chipClasses(
                        chip.tone
                      )}`}
                    >
                      {chip.key}: {chip.value}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Mic & Keyboard Shortcut Bar */}
      <div className="h-[40px] bg-[#161B19] border-t border-[#252C29] px-3.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMic}
            className={`px-2.5 py-1 rounded-[4px] border font-mono text-[10px] font-medium flex items-center gap-1.5 transition-colors active:translate-y-[0.5px] cursor-pointer ${
              micActive
                ? "bg-[#0D7A5F] border-[#0D7A5F] text-[#FFFFFF]"
                : "bg-[#0D100F] border-[#252C29] text-[#F1F4F2] hover:border-[#5A6560]"
            }`}
          >
            {micActive ? (
              <>
                <Mic size={12} strokeWidth={1.5} /> LIVE MIC ON
              </>
            ) : (
              <>
                <MicOff size={12} strokeWidth={1.5} /> MIC MUTED
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onTriggerBargeIn}
            className="px-2 py-1 rounded-[4px] border border-[#252C29] bg-[#0D100F] hover:border-[#B45309] text-[#FCD34D] font-mono text-[10px] flex items-center gap-1 cursor-pointer active:translate-y-[0.5px]"
          >
            <Waves size={11} strokeWidth={1.5} /> BARGE-IN
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono text-[9px] text-[#8A9691] whitespace-nowrap">
          <span>
            <kbd className="px-1 py-0.5 rounded-[3px] border border-[#252C29] bg-[#0D100F] text-[#F1F4F2]">
              SPACE
            </kbd>{" "}
            MUTE
          </span>
          <span>
            <kbd className="px-1 py-0.5 rounded-[3px] border border-[#252C29] bg-[#0D100F] text-[#F1F4F2]">
              B
            </kbd>{" "}
            BARGE-IN
          </span>
          <span>
            <kbd className="px-1 py-0.5 rounded-[3px] border border-[#252C29] bg-[#0D100F] text-[#F1F4F2]">
              1-4
            </kbd>{" "}
            ACTS
          </span>
        </div>
      </div>
    </section>
  );
}
