"use client";

import React, { useState } from "react";
import {
  Activity,
  Camera,
  KeyRound,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  Waves,
  X,
} from "lucide-react";
import { CameraSceneId, OperationMode, TelemetrySnapshot } from "@/lib/types";

interface TopTelemetryBarProps {
  mode: OperationMode;
  liveConnected: boolean;
  activeScene: CameraSceneId;
  useWebcam: boolean;
  telemetry: TelemetrySnapshot;
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  onModeChange: (mode: OperationMode) => void;
  onToggleHepaNoise: () => void;
  onSelectScene: (scene: CameraSceneId) => void;
  onToggleWebcam: () => void;
  onTriggerBargeIn: () => void;
  onRunScenario: (act: 1 | 2 | 3 | 4) => void;
  onResetDemo: () => void;
  onResetLiveBatch?: () => void;
}

const SCENE_OPTIONS: Array<{ id: CameraSceneId; label: string }> = [
  { id: "drum-p882", label: "Drum P-882 (API)" },
  { id: "scale-1240", label: "Scale 12.40 kg" },
  { id: "bin-m104", label: "Quarantined Bin M-104" },
  { id: "pressure-12pa", label: "Pressure Gauge 12 Pa" },
  { id: "bin-m112", label: "Valid Bin M-112" },
];

export function TopTelemetryBar({
  mode,
  liveConnected,
  activeScene,
  useWebcam,
  telemetry,
  apiKey,
  onApiKeyChange,
  onModeChange,
  onToggleHepaNoise,
  onSelectScene,
  onToggleWebcam,
  onTriggerBargeIn,
  onRunScenario,
  onResetDemo,
  onResetLiveBatch,
}: TopTelemetryBarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);

  const ttfaInTarget = telemetry.ttfaMs < 800;

  return (
    <header className="h-[44px] w-full bg-[#FFFFFF] border-b border-[#DFE3DE] px-3 flex items-center justify-between gap-2.5 shrink-0 relative z-30">
      {/* Left: Brand Mark + Cleanroom Context */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="1"
              y="1"
              width="18"
              height="18"
              rx="2"
              stroke="#111513"
              strokeWidth="1.4"
            />
            <line
              x1="10"
              y1="3.5"
              x2="10"
              y2="16.5"
              stroke="#111513"
              strokeWidth="1.2"
            />
            <line
              x1="3.5"
              y1="10"
              x2="16.5"
              y2="10"
              stroke="#111513"
              strokeWidth="1.2"
            />
            <circle cx="10" cy="10" r="3" stroke="#0D7A5F" strokeWidth="1.5" />
          </svg>
          <span className="font-sans font-semibold text-[13px] tracking-[-0.02em] text-[#111513] whitespace-nowrap">
            VAK-GMP
          </span>
        </div>

        <span className="px-1.5 py-0.5 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] font-mono text-[9.5px] uppercase tracking-[0.04em] text-[#5A6560] whitespace-nowrap shrink-0">
          SUITE 04 · GRADE B
        </span>

        <div className="hidden lg:flex items-center gap-1.5 pl-2 border-l border-[#DFE3DE] text-[10px] font-mono text-[#111513] whitespace-nowrap min-w-0">
          <span className="font-semibold">BATCH B-409</span>
          <span className="text-[#8A9691]">·</span>
          <span>PARACETAMOL 500MG</span>
          <span className="hidden 2xl:inline text-[#8A9691]">·</span>
          <span className="hidden 2xl:inline text-[#5A6560]">
            REVISED SCHEDULE M / 21 CFR PART 11
          </span>
          <span className="inline 2xl:hidden text-[#5A6560]">
            · SCH M / 21 CFR 11
          </span>
        </div>
      </div>

      {/* Center: Live Performance Telemetry */}
      <div className="hidden lg:flex items-center gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 px-1.5 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] whitespace-nowrap">
          <span className="text-[9.5px] font-sans font-semibold uppercase tracking-[0.06em] text-[#5A6560]">
            TTFA
          </span>
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              ttfaInTarget ? "bg-[#0D7A5F]" : "bg-[#B45309]"
            }`}
          />
          <span className="font-mono text-[10.5px] font-medium text-[#111513] w-[42px] text-right">
            {telemetry.ttfaMs} ms
          </span>
          {telemetry.isProcessing && (
            <Activity
              size={11}
              strokeWidth={1.5}
              className="text-[#1E50B5] animate-pulse"
            />
          )}
        </div>

        <div className="flex items-center gap-1.5 px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#FFFFFF] font-mono text-[9.5px] uppercase tracking-[0.03em] text-[#5A6560] whitespace-nowrap">
          <span className="text-[#111513] font-medium">
            GEMINI LIVE · NATIVE AUDIO
          </span>
          <span className="text-[#DFE3DE]">|</span>
          <span className="text-[#0D7A5F] font-medium">
            PROACTIVE: {telemetry.proactiveAudio ? "ON" : "OFF"}
          </span>
          <span className="text-[#DFE3DE]">|</span>
          <span>HEPA GATE: {telemetry.noiseGateDb} dB</span>
        </div>
      </div>

      {/* Right: Segmented Mode Switcher + Sim/Config Popover */}
      <div className="flex items-center gap-2 shrink-0 relative">
        <div
          className="inline-flex rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] p-0.5"
          role="group"
          aria-label="Execution Mode"
        >
          <button
            type="button"
            onClick={() => onModeChange("LIVE")}
            className={`px-2 py-0.5 rounded-[3px] font-mono text-[10px] uppercase tracking-[0.06em] transition-colors active:translate-y-[0.5px] cursor-pointer flex items-center gap-1.5 ${
              mode === "LIVE"
                ? "bg-[#111513] text-[#F1F4F2]"
                : "text-[#5A6560] hover:text-[#111513]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                mode === "LIVE"
                  ? liveConnected
                    ? "bg-[#0D7A5F]"
                    : "bg-[#B45309]"
                  : "bg-[#8A9691]"
              }`}
            />
            LIVE API
          </button>
          <button
            type="button"
            onClick={() => onModeChange("DEMO")}
            className={`px-2 py-0.5 rounded-[3px] font-mono text-[10px] uppercase tracking-[0.06em] transition-colors active:translate-y-[0.5px] cursor-pointer ${
              mode === "DEMO"
                ? "bg-[#111513] text-[#F1F4F2]"
                : "text-[#5A6560] hover:text-[#111513]"
            }`}
          >
            DEMO SCRIPT
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPopoverOpen((prev) => !prev)}
          aria-label="Open simulation and audio controls"
          className={`h-[28px] w-[28px] rounded-[4px] border flex items-center justify-center transition-colors active:translate-y-[0.5px] cursor-pointer ${
            popoverOpen
              ? "border-[#111513] bg-[#111513] text-[#FFFFFF]"
              : "border-[#DFE3DE] bg-[#FFFFFF] text-[#111513] hover:bg-[#F5F6F4]"
          }`}
        >
          <SlidersHorizontal size={14} strokeWidth={1.5} />
        </button>

        {popoverOpen && (
          <div className="absolute right-0 top-[36px] w-[320px] bg-[#FFFFFF] border border-[#DFE3DE] rounded-[6px] p-3 z-50 text-[#111513]">
            <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-[#DFE3DE]">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5A6560]">
                BENCH & SIMULATION CONTROLS
              </span>
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                className="text-[#5A6560] hover:text-[#111513] cursor-pointer"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3">
              {/* HEPA Ambient Noise Injector */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Volume2 size={13} strokeWidth={1.5} className="text-[#5A6560]" />
                  <span className="text-[11px] font-medium">
                    HEPA Blower Noise (78 dB)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onToggleHepaNoise}
                  className={`px-2 py-0.5 rounded-[4px] border font-mono text-[10px] uppercase cursor-pointer active:translate-y-[0.5px] ${
                    telemetry.hepaNoiseInjected
                      ? "bg-[#E8F5F0] border-[#0D7A5F] text-[#0D7A5F]"
                      : "bg-[#F5F6F4] border-[#DFE3DE] text-[#5A6560]"
                  }`}
                >
                  {telemetry.hepaNoiseInjected ? "ACTIVE" : "OFF"}
                </button>
              </div>

              {/* Camera Source Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5A6560] flex items-center gap-1">
                    <Camera size={12} strokeWidth={1.5} /> OPTICAL FEED SOURCE
                  </span>
                  <button
                    type="button"
                    onClick={onToggleWebcam}
                    className={`px-1.5 py-0.5 rounded-[4px] border font-mono text-[9px] uppercase cursor-pointer ${
                      useWebcam
                        ? "bg-[#EBF1FC] border-[#1E50B5] text-[#1E50B5]"
                        : "bg-[#F5F6F4] border-[#DFE3DE] text-[#5A6560]"
                    }`}
                  >
                    {useWebcam ? "WEBCAM ON" : "USE WEBCAM"}
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {SCENE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectScene(opt.id)}
                      className={`text-left px-2 py-1 rounded-[4px] border font-mono text-[10px] transition-colors cursor-pointer ${
                        !useWebcam && activeScene === opt.id
                          ? "border-[#1E50B5] bg-[#EBF1FC] text-[#1E50B5] font-medium"
                          : "border-[#DFE3DE] bg-[#F5F6F4] text-[#5A6560] hover:text-[#111513]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scenario & Barge-In Triggers */}
              <div className="pt-2 border-t border-[#DFE3DE]">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5A6560] mb-1.5">
                  90-SEC CHOREOGRAPHY ACTS
                </span>
                <div className="grid grid-cols-2 gap-1.5 mb-2">
                  <button
                    type="button"
                    onClick={() => onRunScenario(1)}
                    className="px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] hover:border-[#111513] font-mono text-[10px] text-left cursor-pointer active:translate-y-[0.5px]"
                  >
                    [1] P-882 Dispense
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunScenario(2)}
                    className="px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] hover:border-[#B91C1C] font-mono text-[10px] text-left cursor-pointer active:translate-y-[0.5px]"
                  >
                    [2] Barge-In & Hold
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunScenario(3)}
                    className="px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] hover:border-[#1E50B5] font-mono text-[10px] text-left cursor-pointer active:translate-y-[0.5px]"
                  >
                    [3] QA Dual-Sign
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunScenario(4)}
                    className="px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] hover:border-[#0D7A5F] font-mono text-[10px] text-left cursor-pointer active:translate-y-[0.5px]"
                  >
                    [4] Read-Back Seal
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={onTriggerBargeIn}
                    className="flex-1 px-2 py-1 rounded-[4px] border border-[#B45309] bg-[#FEF3C7] text-[#B45309] font-mono text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer active:translate-y-[0.5px]"
                  >
                    <Waves size={12} strokeWidth={1.5} /> BARGE-IN [B]
                  </button>
                  <button
                    type="button"
                    onClick={onResetDemo}
                    className="px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#FFFFFF] text-[#5A6560] hover:text-[#111513] font-mono text-[10px] flex items-center gap-1 cursor-pointer active:translate-y-[0.5px]"
                  >
                    <RotateCcw size={12} strokeWidth={1.5} /> RESET
                  </button>
                  {mode === "LIVE" && onResetLiveBatch && (
                    <button
                      type="button"
                      onClick={onResetLiveBatch}
                      className="px-2 py-1 rounded-[4px] border border-[#1E50B5] bg-[#EBF1FC] text-[#1E50B5] hover:bg-[#DCE7FA] font-mono text-[10px] font-medium flex items-center gap-1 cursor-pointer active:translate-y-[0.5px]"
                    >
                      <RotateCcw size={12} strokeWidth={1.5} /> RESET B-409
                    </button>
                  )}
                </div>
              </div>

              {/* Gemini Live API Key */}
              <div className="pt-2 border-t border-[#DFE3DE]">
                <label className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5A6560] mb-1 flex items-center gap-1">
                  <KeyRound size={11} strokeWidth={1.5} /> GEMINI LIVE API KEY
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => onApiKeyChange(e.target.value)}
                  placeholder="Optional (uses NEXT_PUBLIC_GEMINI_API_KEY)"
                  className="w-full px-2 py-1 rounded-[4px] border border-[#DFE3DE] bg-[#F5F6F4] font-mono text-[10px] text-[#111513] focus:outline-none focus:border-[#1E50B5] select-text"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
