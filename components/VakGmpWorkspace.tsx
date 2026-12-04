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
  authorizeDeviation,
  fetchBatchSnapshot,
  fetchBenchmarks,
  getAuditExportUrl,
  loadRuntimeConfig,
  mapSnapshotToWorkspacePatch,
  overrideScadaPressure,
  resetBatch,
  simulateBatchTamper,
  undoStagedReadback,
} from "@/lib/backend-api";
import {
  createInitialWorkspaceState,
  DemoDirector,
  SCENE_CV_PRESETS,
} from "@/lib/demo-director";
import { GeminiLiveClient } from "@/lib/gemini-live";
import {
  BenchmarksResponse,
  CameraSceneId,
  LiveCvDetection,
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
  const [benchmarks, setBenchmarks] = useState<BenchmarksResponse | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  const refreshBenchmarks = useCallback(() => {
    void fetchBenchmarks("B-409")
      .then((res) => setBenchmarks(res))
      .catch(() => {});
  }, []);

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
  const e2eStartMsRef = useRef<number>(
    typeof performance !== "undefined" ? performance.now() : 0
  );
  const audioTapRef = useRef<
    | ((sample: {
        dir: "out" | "in";
        sampleRate: 16000 | 24000;
        data: string;
        tMs: number;
      }) => void)
    | null
  >(null);
  const activeLiveTranscriptIdRef = useRef<{
    OPERATOR?: string;
    "VAK-GMP"?: string;
  }>({});
  const lastSceneSwitchTsRef = useRef<number>(0);

  const directorRef = useRef<DemoDirector | null>(null);
  if (!directorRef.current) {
    directorRef.current = new DemoDirector(
      setState,
      () => frameCapturerRef.current()
    );
  }

  const liveClientRef = useRef<GeminiLiveClient | null>(null);
  if (!liveClientRef.current) {
    liveClientRef.current = new GeminiLiveClient({
      onStatusChange: (connected, info, meta) => {
        setState((prev) => ({
          ...prev,
          liveConnected: connected,
          liveDetections: connected ? prev.liveDetections : [],
          acousticState: connected
            ? prev.micActive
              ? "LISTENING"
              : "IDLE"
            : "IDLE",
          telemetry: {
            ...prev.telemetry,
            proactiveAudio: meta?.proactiveAudio ?? prev.telemetry.proactiveAudio,
            isProcessing: false,
          },
          transcript: info
            ? [
                ...prev.transcript,
                {
                  id: `tr-ws-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  timestamp: new Date().toLocaleTimeString("en-GB", {
                    hour12: false,
                  }),
                  speaker: "SYSTEM",
                  languageTag: "ADK LIVE",
                  text: info,
                },
              ]
            : prev.transcript,
        }));
      },
      onAudioChunk: (base64Pcm, ttfaMs) => {
        audioTapRef.current?.({
          dir: "in",
          sampleRate: 24000,
          data: base64Pcm,
          tMs: Math.round(performance.now() - e2eStartMsRef.current),
        });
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
      onTranscript: ({ speaker, text, finished, languageTag }) => {
        const nowTime = new Date().toLocaleTimeString("en-GB", {
          hour12: false,
        });
        const existingId = activeLiveTranscriptIdRef.current[speaker];
        const targetId =
          existingId ?? `tr-live-${speaker}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        if (finished) {
          delete activeLiveTranscriptIdRef.current[speaker];
        } else {
          activeLiveTranscriptIdRef.current[speaker] = targetId;
        }

        setState((prev) => {
          const idx = existingId
            ? prev.transcript.findIndex((item) => item.id === existingId)
            : -1;
          if (idx >= 0) {
            const currentItem = prev.transcript[idx];
            const curTrim = currentItem.text.trim();
            const newTrim = text.trim();
            const isFullFinalReplace =
              finished &&
              curTrim.length > 0 &&
              newTrim.length >= curTrim.length &&
              newTrim
                .toLowerCase()
                .startsWith(curTrim.slice(0, Math.min(10, curTrim.length)).toLowerCase());
            const separator =
              currentItem.text.endsWith(" ") || text.startsWith(" ") ? "" : " ";
            const nextTranscript = [...prev.transcript];
            nextTranscript[idx] = {
              ...currentItem,
              text: isFullFinalReplace
                ? newTrim
                : `${currentItem.text}${separator}${text}`.trim(),
              timestamp: nowTime,
            };
            return { ...prev, transcript: nextTranscript };
          }

          return {
            ...prev,
            transcript: [
              ...prev.transcript,
              {
                id: targetId,
                timestamp: nowTime,
                speaker,
                languageTag,
                text: text.trim(),
              },
            ],
          };
        });
      },
      onInterrupted: () => {
        activeLiveTranscriptIdRef.current = {};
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
            acousticState: prev.micActive ? "LISTENING" : "IDLE",
          }));
        }, 140);
      },
      onTurnComplete: () => {
        activeLiveTranscriptIdRef.current = {};
        setState((prev) => ({
          ...prev,
          acousticState: prev.micActive ? "LISTENING" : "IDLE",
          telemetry: { ...prev.telemetry, isProcessing: false },
        }));
        refreshBenchmarks();
      },
      onToolTrace: (trace) => {
        setState((prev) => {
          const idx = prev.toolTraces.findIndex((item) => item.id === trace.id);
          if (idx >= 0) {
            const updated = [...prev.toolTraces];
            updated[idx] = {
              ...updated[idx],
              ...trace,
              argsSummary: trace.argsSummary || updated[idx].argsSummary,
            };
            return {
              ...prev,
              acousticState: "TOOL_EXEC",
              toolTraces: updated,
            };
          }
          return {
            ...prev,
            acousticState: "TOOL_EXEC",
            toolTraces: [trace, ...prev.toolTraces],
          };
        });
        if (trace.status !== "RUNNING") {
          refreshBenchmarks();
        }
      },
      onBatchSnapshot: (snapshot) => {
        setPinError(null);
        setState((prev) => ({
          ...prev,
          ...mapSnapshotToWorkspacePatch(
            snapshot,
            prev,
            frameCapturerRef.current
          ),
        }));
        refreshBenchmarks();
      },
      onPolicyBlock: ({ code, reason, snapshot }) => {
        setState((prev) => ({
          ...prev,
          ...(snapshot
            ? mapSnapshotToWorkspacePatch(
                snapshot,
                prev,
                frameCapturerRef.current
              )
            : { batchStatus: "QA_HOLD" as const }),
          transcript: [
            ...prev.transcript,
            {
              id: `tr-policy-${Date.now()}`,
              timestamp: new Date().toLocaleTimeString("en-GB", {
                hour12: false,
              }),
              speaker: "SYSTEM",
              languageTag: `POLICY GATEWAY · ${code}`,
              text: reason,
            },
          ],
        }));
      },
      onTelemetryUpdate: (telemetry) => {
        setState((prev) => ({
          ...prev,
          telemetry: {
            ...prev.telemetry,
            diffPressurePa: telemetry.diff_pressure_pa,
            tempCelsius: telemetry.temp_c,
            rhPercent: Math.round(telemetry.rh_pct),
          },
        }));
      },
      onCvDetections: (detections: LiveCvDetection[]) => {
        if (Date.now() - lastSceneSwitchTsRef.current < 900) return;
        setState((prev) =>
          prev.mode === "LIVE" ? { ...prev, liveDetections: detections } : prev
        );
      },
      onError: (message) => {
        setState((prev) => ({
          ...prev,
          telemetry: { ...prev.telemetry, isProcessing: false },
          transcript: [
            ...prev.transcript,
            {
              id: `tr-err-${Date.now()}`,
              timestamp: new Date().toLocaleTimeString("en-GB", {
                hour12: false,
              }),
              speaker: "SYSTEM",
              languageTag: "ADK ERROR",
              text: message,
            },
          ],
        }));
      },
    });
  }

  // Preload runtime backend configuration and clean up on unmount
  useEffect(() => {
    void loadRuntimeConfig();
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

  const handleModeChange = useCallback((nextMode: OperationMode) => {
    if (nextMode === "DEMO") {
      activeLiveTranscriptIdRef.current = {};
      liveClientRef.current?.disconnect();
      setState((prev) => ({
        ...prev,
        mode: "DEMO",
        liveConnected: false,
        liveDetections: [],
      }));
      return;
    }

    setState((prev) => ({ ...prev, mode: "LIVE", liveDetections: [] }));
    void loadRuntimeConfig().then((cfg) => {
      if (stateRef.current.mode === "LIVE") {
        liveClientRef.current?.connect(cfg.wsUrl, "B-409");
      }
    });
    void fetchBatchSnapshot("B-409")
      .then((snapshot) => {
        setState((prev) => ({
          ...prev,
          ...mapSnapshotToWorkspacePatch(
            snapshot,
            prev,
            frameCapturerRef.current
          ),
        }));
        refreshBenchmarks();
      })
      .catch(() => {
        // Live WebSocket onerror will surface connection notices cleanly
      });
  }, [refreshBenchmarks]);

  const handleToggleHepaNoise = useCallback(() => {
    const next = !stateRef.current.telemetry.hepaNoiseInjected;
    getAudioEngine().setHepaNoiseEnabled(next);
    setState((prev) => ({
      ...prev,
      telemetry: { ...prev.telemetry, hepaNoiseInjected: next },
    }));
  }, []);

  const handleSelectScene = useCallback((scene: CameraSceneId) => {
    lastSceneSwitchTsRef.current = Date.now();
    const pressure = scene === "pressure-12pa" ? 12.0 : 16.8;
    setState((prev) => ({
      ...prev,
      useWebcam: false,
      activeScene: scene,
      cvTags: SCENE_CV_PRESETS[scene],
      liveDetections: [],
      telemetry: {
        ...prev.telemetry,
        diffPressurePa: pressure,
      },
    }));
    if (stateRef.current.mode === "LIVE") {
      void overrideScadaPressure("SUITE-04", pressure, "B-409").catch(() => {
        // ignore transient network errors during scene switch
      });
    }
  }, []);

  const handleToggleWebcam = useCallback(() => {
    setState((prev) => ({
      ...prev,
      useWebcam: !prev.useWebcam,
      liveDetections: [],
    }));
  }, []);

  const handleSendLiveFrame = useCallback((base64Jpeg: string) => {
    if (stateRef.current.mode === "LIVE" && liveClientRef.current?.isConnected()) {
      liveClientRef.current.sendVideoFrameJpeg(base64Jpeg);
    }
  }, []);

  const handleTriggerBargeIn = useCallback(() => {
    if (stateRef.current.mode === "LIVE") {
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
          acousticState: prev.micActive ? "LISTENING" : "IDLE",
        }));
      }, 140);
      return;
    }
    directorRef.current?.triggerBargeIn();
  }, []);

  const handleRunScenario = useCallback((act: 1 | 2 | 3 | 4) => {
    directorRef.current?.runScenario(act);
  }, []);

  const handleResetDemo = useCallback(() => {
    directorRef.current?.reset();
  }, []);

  const handleResetLiveBatch = useCallback(() => {
    setPinError(null);
    void resetBatch("B-409")
      .then((snapshot) => {
        setState((prev) => ({
          ...prev,
          useWebcam: false,
          activeScene: "drum-p882",
          cvTags: SCENE_CV_PRESETS["drum-p882"],
          liveDetections: [],
          ...mapSnapshotToWorkspacePatch(
            snapshot,
            prev,
            frameCapturerRef.current
          ),
        }));
        refreshBenchmarks();
      })
      .catch(() => {});
  }, [refreshBenchmarks]);

  const handleConfirmReadbackAction = useCallback(() => {
    if (stateRef.current.mode === "LIVE") {
      liveClientRef.current?.sendClientText(
        "Read-back verified. Please commit and seal the staged eBMR entry."
      );
      return;
    }
    directorRef.current?.confirmReadback();
  }, []);

  const handleCancelReadbackAction = useCallback(() => {
    if (stateRef.current.mode === "LIVE") {
      const staged = stateRef.current.stagedReadback;
      if (!staged) return;
      void undoStagedReadback("B-409", staged.stepId)
        .then((snapshot) => {
          setState((prev) => ({
            ...prev,
            ...mapSnapshotToWorkspacePatch(
              snapshot,
              prev,
              frameCapturerRef.current
            ),
          }));
        })
        .catch(() => {});
      return;
    }
    directorRef.current?.cancelReadback();
  }, []);

  const handleAuthorizeQaSwapAction = useCallback(
    (qaPin: string) => {
      if (stateRef.current.mode === "LIVE") {
        const dev = stateRef.current.deviation;
        if (!dev) return;
        setPinError(null);
        const needsPressureRestore = stateRef.current.telemetry.diffPressurePa < 15.0;
        void authorizeDeviation(dev.id, {
          decision: "AUTHORIZE_LOT_SWAP",
          approved_replacement_lot: "M-112",
          qa_manager_id: "QA-402",
          qa_manager_name: "Dr. S. Kulkarni",
          operator_id: "OP-108",
          qa_pin: qaPin.trim(),
          restore_pressure_pa: needsPressureRestore ? 16.4 : undefined,
        })
          .then(({ snapshot }) => {
            setPinError(null);
            setState((prev) => ({
              ...prev,
              activeScene: "bin-m112",
              cvTags: SCENE_CV_PRESETS["bin-m112"],
              liveDetections: [],
              ...mapSnapshotToWorkspacePatch(
                snapshot,
                prev,
                frameCapturerRef.current
              ),
            }));
            refreshBenchmarks();
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : "Authorization failed";
            setPinError(msg.includes("403") ? "403 INVALID PIN" : "AUTH FAILED");
          });
        return;
      }
      directorRef.current?.authorizeQaSwap();
    },
    [refreshBenchmarks]
  );

  const handleMaintainHardStopAction = useCallback(
    (qaPin: string) => {
      if (stateRef.current.mode === "LIVE") {
        const dev = stateRef.current.deviation;
        if (!dev) return;
        setPinError(null);
        void authorizeDeviation(dev.id, {
          decision: "MAINTAIN_HARD_STOP",
          qa_manager_id: "QA-402",
          qa_manager_name: "Dr. S. Kulkarni",
          operator_id: "OP-108",
          qa_pin: qaPin.trim(),
        })
          .then(({ snapshot }) => {
            setPinError(null);
            setState((prev) => ({
              ...prev,
              ...mapSnapshotToWorkspacePatch(
                snapshot,
                prev,
                frameCapturerRef.current
              ),
            }));
            refreshBenchmarks();
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : "Authorization failed";
            setPinError(msg.includes("403") ? "403 INVALID PIN" : "AUTH FAILED");
          });
        return;
      }
      directorRef.current?.maintainHardStop();
    },
    [refreshBenchmarks]
  );

  const handleSimulateTamper = useCallback(() => {
    if (stateRef.current.mode === "LIVE") {
      void simulateBatchTamper("B-409")
        .then((res) => {
          setState((prev) => ({
            ...prev,
            ...mapSnapshotToWorkspacePatch(
              res.snapshot,
              prev,
              frameCapturerRef.current
            ),
            chainValid: res.chain_valid,
            brokenAtStep: res.broken_at_step,
            verifiedSteps: res.verified_steps,
          }));
          refreshBenchmarks();
        })
        .catch(() => {});
      return;
    }
    setState((prev) => ({
      ...prev,
      chainValid: false,
      brokenAtStep: 2,
    }));
  }, [refreshBenchmarks]);

  const handleExportPart11Json = useCallback(() => {
    if (stateRef.current.mode === "LIVE") {
      const a = document.createElement("a");
      a.href = getAuditExportUrl("B-409");
      a.download = "VAK-GMP_B-409_Part11_Audit.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    const blob = new Blob([JSON.stringify(stateRef.current, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "VAK-GMP_B-409_Demo_Audit.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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
    let hasE2e = false;
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("e2e") === "1"
    ) {
      hasE2e = true;
      e2eStartMsRef.current = performance.now();
      const e2eApi = {
        sendPcm16: (base64Chunk: string) => {
          if (
            stateRef.current.mode === "LIVE" &&
            liveClientRef.current?.isConnected()
          ) {
            liveClientRef.current.sendAudioPcm16(base64Chunk);
            audioTapRef.current?.({
              dir: "out",
              sampleRate: 16000,
              data: base64Chunk,
              tMs: Math.round(performance.now() - e2eStartMsRef.current),
            });
          }
        },
        sendText: (text: string) => {
          liveClientRef.current?.sendClientText(text);
        },
        sendAudioEnd: () => {
          liveClientRef.current?.sendAudioEnd();
        },
        setAudioTap: (
          cb:
            | ((sample: {
                dir: "out" | "in";
                sampleRate: 16000 | 24000;
                data: string;
                tMs: number;
              }) => void)
            | null
        ) => {
          audioTapRef.current = cb;
        },
        resetTimer: () => {
          e2eStartMsRef.current = performance.now();
        },
        getState: () => ({
          mode: stateRef.current.mode,
          liveConnected: stateRef.current.liveConnected,
          acousticState: stateRef.current.acousticState,
          batchStatus: stateRef.current.batchStatus,
          activeScene: stateRef.current.activeScene,
          deviation: stateRef.current.deviation,
          stagedReadback: stateRef.current.stagedReadback,
          steps: stateRef.current.steps,
          toolTraces: stateRef.current.toolTraces,
          liveDetections: stateRef.current.liveDetections,
          telemetry: stateRef.current.telemetry,
          transcriptCount: stateRef.current.transcript.length,
          transcript: stateRef.current.transcript,
        }),
      };
      (window as unknown as { __vakE2e?: typeof e2eApi }).__vakE2e = e2eApi;
    }
    return () => {
      delete (window as unknown as { __vakDemo?: typeof api }).__vakDemo;
      if (hasE2e) {
        delete (window as unknown as { __vakE2e?: unknown }).__vakE2e;
      }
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
        onResetLiveBatch={handleResetLiveBatch}
      />

      <main className="flex-1 min-h-0 w-full flex">
        {/* Left Pane (42%): Cleanroom Operator Floor Terminal (#0D100F) */}
        <div className="w-[42%] h-full min-h-0 flex flex-col bg-[#0D100F] border-r border-[#252C29]">
          <OpticalViewport
            mode={state.mode}
            activeScene={state.activeScene}
            useWebcam={state.useWebcam}
            cvTags={state.cvTags}
            liveDetections={state.liveDetections}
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
            onConfirmReadback={handleConfirmReadbackAction}
            onCancelReadback={handleCancelReadbackAction}
            onRunScenario={handleRunScenario}
          />

          <div className="flex-1 min-h-0 w-full flex">
            <AgentTracePanel
              toolTraces={state.toolTraces}
              capaBrief={state.capaBrief}
              benchmarks={benchmarks}
              chainValid={state.chainValid}
              brokenAtStep={state.brokenAtStep}
              verifiedSteps={state.verifiedSteps}
              onSimulateTamper={handleSimulateTamper}
              onExportPart11Json={handleExportPart11Json}
              onOpenBenchmarksTab={refreshBenchmarks}
            />

            <QaDeviationDrawer
              deviation={state.deviation}
              pinError={pinError}
              onAuthorizeSwap={handleAuthorizeQaSwapAction}
              onMaintainHardStop={handleMaintainHardStopAction}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
