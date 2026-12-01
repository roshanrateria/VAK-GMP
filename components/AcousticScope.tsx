"use client";

import React, { useEffect, useRef } from "react";
import { AudioEngine } from "@/lib/audio-engine";
import { AgentAcousticState } from "@/lib/types";

interface AcousticScopeProps {
  audioEngine: AudioEngine;
  acousticState: AgentAcousticState;
  hepaEnabled: boolean;
  bargeInSweepActive: boolean;
}

const STATE_PILLS: Array<{ id: AgentAcousticState; label: string }> = [
  { id: "IDLE", label: "IDLE" },
  { id: "LISTENING", label: "LISTEN" },
  { id: "BARGE_IN", label: "BARGE-IN" },
  { id: "TOOL_EXEC", label: "TOOLS" },
  { id: "SPEAKING", label: "SPEAK" },
  { id: "READ_BACK_LOCK", label: "READ-BACK" },
];

export function AcousticScope({
  audioEngine,
  acousticState,
  hepaEnabled,
  bargeInSweepActive,
}: AcousticScopeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sweepProgressRef = useRef(0);
  const peakHoldsRef = useRef<number[]>([]);

  useEffect(() => {
    if (bargeInSweepActive) {
      sweepProgressRef.current = 0.02;
    }
  }, [bargeInSweepActive]);

  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const targetW = Math.max(200, Math.floor(rect.width * dpr));
        const targetH = Math.max(60, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext("2d");
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Instrument scope recess background
          ctx.fillStyle = "#0F1312";
          ctx.fillRect(0, 0, w, h);

          const scaleGutterW = Math.round(34 * dpr);
          const plotX = scaleGutterW;
          const plotW = Math.max(80, w - scaleGutterW - 6 * dpr);
          const topPad = Math.round(8 * dpr);
          const baseLineY = Math.floor(h * 0.9);
          const plotH = Math.max(30, baseLineY - topPad);
          const noiseFloorY = Math.floor(baseLineY - plotH * 0.48);

          // Braun / Tektronix graticule grid (4 horizontal, 8 vertical divisions)
          ctx.strokeStyle = "rgba(255, 255, 255, 0.045)";
          ctx.lineWidth = Math.max(1, dpr * 0.75);

          const dbTicks: Array<{ label: string; ratio: number }> = [
            { label: "90", ratio: 0.92 },
            { label: "78", ratio: 0.48 },
            { label: "60", ratio: 0.28 },
            { label: "40", ratio: 0.08 },
          ];

          for (const tick of dbTicks) {
            const y = Math.round(baseLineY - plotH * tick.ratio);
            ctx.beginPath();
            ctx.moveTo(plotX, y);
            ctx.lineTo(w - 4 * dpr, y);
            ctx.stroke();

            // Left dB tick label
            ctx.fillStyle = tick.label === "78" ? "#D97706" : "#64748B";
            ctx.font = `500 ${Math.round(8 * dpr)}px monospace`;
            ctx.textAlign = "right";
            ctx.fillText(tick.label, scaleGutterW - 5 * dpr, y + 3 * dpr);
          }
          ctx.textAlign = "left";

          // Vertical graticule divisions
          const vDivs = 8;
          for (let v = 0; v <= vDivs; v++) {
            const gx = Math.round(plotX + (plotW / vDivs) * v);
            ctx.beginPath();
            ctx.moveTo(gx, topPad);
            ctx.lineTo(gx, baseLineY);
            ctx.stroke();
          }

          // Continuous baseline & left scale separator
          ctx.strokeStyle = "#252C29";
          ctx.lineWidth = Math.max(1, dpr);
          ctx.beginPath();
          ctx.moveTo(plotX, topPad);
          ctx.lineTo(plotX, baseLineY);
          ctx.lineTo(w - 4 * dpr, baseLineY);
          ctx.stroke();

          // Spectrum bars + peak hold caps
          const barCount = Math.max(52, Math.floor(plotW / (4.8 * dpr)));
          const bars = audioEngine.getSpectrumBars(
            barCount,
            acousticState,
            hepaEnabled,
            bargeInSweepActive
          );

          if (peakHoldsRef.current.length !== barCount) {
            peakHoldsRef.current = new Array<number>(barCount).fill(0);
          }

          const barWidth = Math.max(1.8 * dpr, Math.min(2.5 * dpr, (plotW / barCount) * 0.56));
          const step = plotW / barCount;

          for (let i = 0; i < barCount; i++) {
            const val = bars[i];
            const prevPeak = peakHoldsRef.current[i] ?? 0;
            const nextPeak = val >= prevPeak ? val : Math.max(val, prevPeak - 0.011);
            peakHoldsRef.current[i] = nextPeak;

            const barH = Math.max(2 * dpr, val * plotH);
            const x = plotX + i * step + (step - barWidth) * 0.5;
            const y = baseLineY - barH;
            const aboveNoiseFloor = y < noiseFloorY;

            let barColor = "#475569";
            let capColor = "#94A3B8";

            if (aboveNoiseFloor) {
              if (bargeInSweepActive || acousticState === "BARGE_IN") {
                barColor = "#D97706";
                capColor = "#FDE68A";
              } else if (acousticState === "READ_BACK_LOCK") {
                barColor = "#D97706";
                capColor = "#FCD34D";
              } else if (acousticState === "SPEAKING") {
                barColor = "#10B981";
                capColor = "#6EE7B7";
              } else if (acousticState === "LISTENING" || acousticState === "TOOL_EXEC") {
                barColor = "#3B82F6";
                capColor = "#93C5FD";
              } else {
                barColor = "#3B82F6";
                capColor = "#93C5FD";
              }
            }

            // Crisp bar split: #475569 base below threshold + active color above threshold
            if (aboveNoiseFloor) {
              const belowH = baseLineY - noiseFloorY;
              const aboveH = noiseFloorY - y;
              ctx.fillStyle = "#475569";
              ctx.fillRect(x, noiseFloorY, barWidth, belowH);
              ctx.fillStyle = barColor;
              ctx.fillRect(x, y, barWidth, aboveH);
            } else {
              ctx.fillStyle = "#475569";
              ctx.fillRect(x, y, barWidth, barH);
            }

            // 1px bright peak-hold cap
            const peakY = Math.max(topPad, baseLineY - nextPeak * plotH - 2 * dpr);
            ctx.fillStyle = capColor;
            ctx.fillRect(x, peakY, barWidth, Math.max(1, Math.round(1.2 * dpr)));
          }

          // Dashed Proactive Audio HEPA 78 dB threshold line
          ctx.save();
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.strokeStyle = hepaEnabled
            ? "rgba(245, 158, 11, 0.9)"
            : "rgba(148, 163, 184, 0.65)";
          ctx.lineWidth = Math.max(1, dpr);
          ctx.beginPath();
          ctx.moveTo(plotX, noiseFloorY);
          ctx.lineTo(w - 4 * dpr, noiseFloorY);
          ctx.stroke();
          ctx.restore();

          // Right-aligned label so it stays clear of left dB scale
          ctx.fillStyle = hepaEnabled ? "#FBBF24" : "#94A3B8";
          ctx.font = `600 ${Math.round(8.5 * dpr)}px monospace`;
          ctx.textAlign = "right";
          ctx.fillText(
            `HEPA AMBIENT FLOOR (78 dB)${hepaEnabled ? " · FILTERING" : ""}`,
            w - 8 * dpr,
            noiseFloorY - 4 * dpr
          );
          ctx.textAlign = "left";

          // 120ms Cobalt-to-Amber horizontal sweep on barge-in
          if (bargeInSweepActive || sweepProgressRef.current > 0) {
            if (sweepProgressRef.current === 0) sweepProgressRef.current = 0.05;
            const sweepX = plotX + sweepProgressRef.current * plotW;
            const sweepGrad = ctx.createLinearGradient(
              Math.max(plotX, sweepX - 70 * dpr),
              0,
              sweepX + 20 * dpr,
              0
            );
            sweepGrad.addColorStop(0, "rgba(30, 80, 181, 0)");
            sweepGrad.addColorStop(0.55, "rgba(59, 130, 246, 0.5)");
            sweepGrad.addColorStop(1, "rgba(217, 119, 6, 0.92)");

            ctx.fillStyle = sweepGrad;
            ctx.fillRect(plotX, 0, Math.min(plotW, sweepX - plotX + 20 * dpr), h);

            ctx.fillStyle = "#FEF3C7";
            ctx.font = `600 ${Math.round(9.5 * dpr)}px monospace`;
            ctx.fillText("INTERRUPTED · CONTEXT UPDATED", plotX + 8 * dpr, 15 * dpr);

            sweepProgressRef.current += 0.14;
            if (sweepProgressRef.current > 1.2) {
              sweepProgressRef.current = 0;
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [audioEngine, acousticState, hepaEnabled, bargeInSweepActive]);

  const pillClasses = (id: AgentAcousticState, isActive: boolean) => {
    if (!isActive) {
      return "border-[#252C29] bg-[#161B19] text-[#8A9691]";
    }
    switch (id) {
      case "LISTENING":
      case "TOOL_EXEC":
        return "border-[#1E50B5] bg-[#1E50B5] text-[#FFFFFF]";
      case "BARGE_IN":
      case "READ_BACK_LOCK":
        return "border-[#B45309] bg-[#B45309] text-[#FFFFFF]";
      case "SPEAKING":
        return "border-[#0D7A5F] bg-[#0D7A5F] text-[#FFFFFF]";
      default:
        return "border-[#5A6560] bg-[#252C29] text-[#F1F4F2]";
    }
  };

  return (
    <section
      data-studio-target="acoustic-scope"
      className="w-full h-[20%] min-h-[112px] bg-[#0D100F] border-b border-[#252C29] flex flex-col shrink-0"
    >
      {/* Hardware LED State Pill Strip — single row, zero horizontal overflow */}
      <div className="px-2.5 py-1.5 bg-[#161B19] border-b border-[#252C29] flex items-center flex-nowrap justify-between w-full overflow-hidden gap-1">
        <span className="font-mono text-[9px] uppercase tracking-[0.06em] text-[#8A9691] whitespace-nowrap shrink-0">
          ACOUSTIC
        </span>
        <div className="flex items-center flex-nowrap gap-1 min-w-0">
          {STATE_PILLS.map((pill) => {
            const active = acousticState === pill.id;
            return (
              <span
                key={pill.id}
                className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9px] tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors ${pillClasses(
                  pill.id,
                  active
                )}`}
              >
                {pill.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* 60fps Canvas Oscilloscope */}
      <div className="relative flex-1 min-h-0 w-full">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          aria-label="Real-time cleanroom acoustic oscilloscope"
        />
      </div>
    </section>
  );
}
