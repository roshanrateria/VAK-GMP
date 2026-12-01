"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AcousticScope } from "@/components/AcousticScope";
import { AgentTracePanel } from "@/components/AgentTracePanel";
import { EbmrLedger } from "@/components/EbmrLedger";
import { OpticalViewport } from "@/components/OpticalViewport";
import { QaDeviationDrawer } from "@/components/QaDeviationDrawer";
import { TopTelemetryBar } from "@/components/TopTelemetryBar";
import { TranscriptStream } from "@/components/TranscriptStream";
import { AudioEngine } from "@/lib/audio-engine";
import {
  createInitialWorkspaceState,
  DemoDirector,
  SCENE_CV_PRESETS,
} from "@/lib/demo-director";
import { GeminiLiveClient } from "@/lib/gemini-live";
import {
  CameraSceneId,
  OperationMode,
  WorkspaceState,
} from "@/lib/types";

export function VakGmpWorkspace() {
  const [state, setState] = useState<WorkspaceState>(() =>
    createInitialWorkspaceState()
  );
  const [apiKey, setApiKey] = useState<string>(
    process.env.NEXT_PUBLIC_GEMINI_API_KEY ?? ""
  );

  const audioEngineRef = useRef<AudioEngine | null>(null);
  if (!audioEngineRef.current && typeof window !== "undefined") {
    audioEngineRef.current = new AudioEngine();
  }
  const fallbackAudioRef = useRef<AudioEngine | null>(null);
  const getAudioEngine = () => {
    if (audioEngineRef.current) return audioEngineRef.current;
    if (!fallbackAudioRef.current) {
      fallbackAudioRef.current = new AudioEngine();
    }
    return fallbackAudioRef.current;
  };

  const frameCapturerRef = useRef<() => string | undefined>(() => undefined);
  const stateRef = useRef<WorkspaceState>(state);
  stateRef.current = state;

  const directorRef = useRef<DemoDirector | null>(null);
  if (!directorRef.current) {
    directorRef.current = new DemoDirector(
      setState,
      () => frameCapturerRef.current()
    );
  }

  const liveClientRef = useRef<GeminiLiveClient | null>(null);
  if (!liveClientRef.current) {
    liveClientRef.current = new GeminiLiveClient(
      {
        onStatusChange: (connected, info) => {
          setState((prev) => ({
            ...prev,
            liveConnected: connected,
            acousticState: connected ? "LISTENING" : "IDLE",
            transcript: info
              ? [
                  ...prev.transcript,
                  {
                    id: `tr-ws-${Date.now()}`,
                    timestamp: new Date().toLocaleTimeString("en-GB", {
                      hour12: false,
                    }),
                    speaker: "SYSTEM",
                    languageTag: "LIVE SOCKET",
                    text: info,
                  },
                ]
              : prev.transcript,
          }));
        },
        onAudioChunk: (base64Pcm, ttfaMs) => {
          getAudioEngine().enqueuePcm24kAudio(base64Pcm);
          setState((prev) => ({
            ...prev,
            acousticState: "SPEAKING",
            telemetry: {
              ...prev.telemetry,
              ttfaMs: ttfaMs ?? prev.telemetry.ttfaMs,
              isProcessing: false,
            },
          }));
        },
        onTranscriptText: (text) => {
          setState((prev) => ({
            ...prev,
            transcript: [
              ...prev.transcript,
              {
                id: `tr-live-${Date.now()}`,
                timestamp: new Date().toLocaleTimeString("en-GB", {
                  hour12: false,
                }),
                speaker: "VAK-GMP",
                languageTag: "HI-EN",
                text,
              },
            ],
          }));
        },
        onInterrupted: () => {
          getAudioEngine().clearPlaybackQueue();
          setState((prev) => ({
            ...prev,
            acousticState: "BARGE_IN",
            bargeInSweepActive: true,
          }));
          window.setTimeout(() => {
            setState((prev) => ({
              ...prev,
              bargeInSweepActive: false,
              acousticState: "LISTENING",
            }));
          }, 140);
        },
        onToolExecuted: (trace) => {
          setState((prev) => ({
            ...prev,
            acousticState: "TOOL_EXEC",
            toolTraces: [trace, ...prev.toolTraces],
          }));
        },
        onError: (message) => {
          setState((prev) => ({
            ...prev,
            liveConnected: false,
            transcript: [
              ...prev.transcript,
              {
                id: `tr-err-${Date.now()}`,
                timestamp: new Date().toLocaleTimeString("en-GB", {
                  hour12: false,
                }),
                speaker: "SYSTEM",
                languageTag: "GATEWAY NOTICE",
                text: message,
              },
            ],
          }));
        },
      },
      () => {
        const current = stateRef.current;
        const activeStep = current.steps.find(
          (s) => s.status === "ACTIVE" || s.status === "AWAITING_READBACK"
        );
        return {
          lotId: activeStep?.lotId?.replace("Lot ", ""),
          diffPressurePa: current.telemetry.diffPressurePa,
          readbackConfirmed: current.stagedReadback === null,
          qaHoldActive: current.batchStatus === "QA_HOLD",
        };
      }
    );
  }

  // Cleanup on unmount
  useEffect(() => {
    const engine = audioEngineRef.current;
    const live = liveClientRef.current;
    const director = directorRef.current;
    return () => {
      director?.clearTimers();
      live?.disconnect();
      engine?.dispose();
    };
  }, []);

  // Wire PCM16 mic stream to Gemini Live when connected
  useEffect(() => {
    const engine = getAudioEngine();
    engine.setPcm16Listener((base64) => {
      if (stateRef.current.mode === "LIVE" && liveClientRef.current?.isConnected()) {
        liveClientRef.current.sendAudioPcm16(base64);
      }
    });
  }, []);

  const handleToggleMic = useCallback(async () => {
    const engine = getAudioEngine();
    if (stateRef.current.micActive) {
      engine.stopMicrophone();
      setState((prev) => ({
        ...prev,
        micActive: false,
        acousticState: prev.liveConnected ? "IDLE" : prev.acousticState,
      }));
    } else {
      const ok = await engine.startMicrophone();
      setState((prev) => ({
        ...prev,
        micActive: ok,
        acousticState: ok ? "LISTENING" : prev.acousticState,
      }));
    }
  }, []);

  const handleModeChange = useCallback(
    (nextMode: OperationMode) => {
      if (nextMode === "DEMO") {
        liveClientRef.current?.disconnect();
        setState((prev) => ({ ...prev, mode: "DEMO", liveConnected: false }));
        return;
      }

      setState((prev) => ({ ...prev, mode: "LIVE" }));
      const effectiveKey =
        apiKey.trim() || (process.env.NEXT_PUBLIC_GEMINI_API_KEY ?? "").trim();

      if (effectiveKey) {
        liveClientRef.current?.connect(effectiveKey);
      } else {
        setState((prev) => ({
          ...prev,
          transcript: [
            ...prev.transcript,
            {
              id: `tr-nokey-${Date.now()}`,
              timestamp: new Date().toLocaleTimeString("en-GB", {
                hour12: false,
              }),
              speaker: "SYSTEM",
              languageTag: "LIVE CONFIG",
              text: "No Gemini API key detected. Open Simulation & Config Sliders (top-right) to paste a key or set NEXT_PUBLIC_GEMINI_API_KEY.",
            },
          ],
        }));
      }
    },
    [apiKey]
  );

  const handleToggleHepaNoise = useCallback(() => {
    const next = !stateRef.current.telemetry.hepaNoiseInjected;
    getAudioEngine().setHepaNoiseEnabled(next);
    setState((prev) => ({
      ...prev,
      telemetry: { ...prev.telemetry, hepaNoiseInjected: next },
    }));
  }, []);

  const handleSelectScene = useCallback((scene: CameraSceneId) => {
    setState((prev) => ({
      ...prev,
      useWebcam: false,
      activeScene: scene,
      cvTags: SCENE_CV_PRESETS[scene],
      telemetry: {
        ...prev.telemetry,
        diffPressurePa: scene === "pressure-12pa" ? 12.0 : 16.4,
      },
    }));
  }, []);

  const handleToggleWebcam = useCallback(() => {
    setState((prev) => ({ ...prev, useWebcam: !prev.useWebcam }));
  }, []);

  const handleSendLiveFrame = useCallback((base64Jpeg: string) => {
    if (stateRef.current.mode === "LIVE" && liveClientRef.current?.isConnected()) {
      liveClientRef.current.sendVideoFrameJpeg(base64Jpeg);
    }
  }, []);

  const handleTriggerBargeIn = useCallback(() => {
    directorRef.current?.triggerBargeIn();
  }, []);

  const handleRunScenario = useCallback((act: 1 | 2 | 3 | 4) => {
    directorRef.current?.runScenario(act);
  }, []);

  const handleResetDemo = useCallback(() => {
    directorRef.current?.reset();
  }, []);

  // Global keyboard shortcuts: Space mute, B barge-in, 1-4 advance scenario
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        void handleToggleMic();
      } else if (e.key.toLowerCase() === "b") {
        e.preventDefault();
        handleTriggerBargeIn();
      } else if (e.key === "1") {
        handleRunScenario(1);
      } else if (e.key === "2") {
        handleRunScenario(2);
      } else if (e.key === "3") {
        handleRunScenario(3);
      } else if (e.key === "4") {
        handleRunScenario(4);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRunScenario, handleToggleMic, handleTriggerBargeIn]);

  // Expose deterministic studio hooks for automated Playwright demo choreography
  useEffect(() => {
    const api = {
      runScenario: (act: 1 | 2 | 3 | 4) => directorRef.current?.runScenario(act),
      stageAct1Dispensing: () => directorRef.current?.stageAct1Dispensing(),
      sealAct1Step02: () => directorRef.current?.sealAct1Step02(),
      triggerBargeIn: () => directorRef.current?.triggerBargeIn(),
      authorizeQaSwap: () => directorRef.current?.authorizeQaSwap(),
      confirmReadback: () => directorRef.current?.confirmReadback(),
      reset: () => directorRef.current?.reset(),
    };
    (window as unknown as { __vakDemo?: typeof api }).__vakDemo = api;
    return () => {
      delete (window as unknown as { __vakDemo?: typeof api }).__vakDemo;
    };
  }, []);

  return (
    <div className="h-full w-full overflow-hidden flex flex-col bg-[#F5F6F4] text-[#111513]">
      <TopTelemetryBar
        mode={state.mode}
        liveConnected={state.liveConnected}
        activeScene={state.activeScene}
        useWebcam={state.useWebcam}
        telemetry={state.telemetry}
        apiKey={apiKey}
        onApiKeyChange={setApiKey}
        onModeChange={handleModeChange}
        onToggleHepaNoise={handleToggleHepaNoise}
        onSelectScene={handleSelectScene}
        onToggleWebcam={handleToggleWebcam}
        onTriggerBargeIn={handleTriggerBargeIn}
        onRunScenario={handleRunScenario}
        onResetDemo={handleResetDemo}
      />

      <main className="flex-1 min-h-0 w-full flex">
        {/* Left Pane (42%): Cleanroom Operator Floor Terminal (#0D100F) */}
        <div className="w-[42%] h-full min-h-0 flex flex-col bg-[#0D100F] border-r border-[#252C29]">
          <OpticalViewport
            activeScene={state.activeScene}
            useWebcam={state.useWebcam}
            cvTags={state.cvTags}
            telemetry={state.telemetry}
            onSelectScene={handleSelectScene}
            onToggleWebcam={handleToggleWebcam}
            onFrameCaptureReady={(capturer) => {
              frameCapturerRef.current = capturer;
            }}
            onSendLiveFrame={handleSendLiveFrame}
          />

          <AcousticScope
            audioEngine={getAudioEngine()}
            acousticState={state.acousticState}
            hepaEnabled={state.telemetry.hepaNoiseInjected}
            bargeInSweepActive={state.bargeInSweepActive}
          />

          <TranscriptStream
            transcript={state.transcript}
            micActive={state.micActive}
            onToggleMic={() => void handleToggleMic()}
            onTriggerBargeIn={handleTriggerBargeIn}
          />
        </div>

        {/* Right Pane (58%): Enterprise QA Control Tower & eBMR Ledger (#F5F6F4) */}
        <div className="w-[58%] h-full min-h-0 flex flex-col bg-[#F5F6F4]">
          <EbmrLedger
            batchStatus={state.batchStatus}
            steps={state.steps}
            stagedReadback={state.stagedReadback}
            onConfirmReadback={() => directorRef.current?.confirmReadback()}
            onCancelReadback={() => directorRef.current?.cancelReadback()}
            onRunScenario={handleRunScenario}
          />

          <div className="flex-1 min-h-0 w-full flex">
            <AgentTracePanel
              toolTraces={state.toolTraces}
              capaBrief={state.capaBrief}
            />

            <QaDeviationDrawer
              deviation={state.deviation}
              onAuthorizeSwap={() => directorRef.current?.authorizeQaSwap()}
              onMaintainHardStop={() => directorRef.current?.maintainHardStop()}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
