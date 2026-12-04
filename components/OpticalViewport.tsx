"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, VideoOff } from "lucide-react";
import {
  CleanroomSceneCanvas,
  CleanroomSceneCanvasHandle,
} from "@/components/CleanroomSceneCanvas";
import {
  CameraSceneId,
  CvLockTag,
  LiveCvDetection,
  OperationMode,
  TelemetrySnapshot,
} from "@/lib/types";

interface OpticalViewportProps {
  mode: OperationMode;
  activeScene: CameraSceneId;
  useWebcam: boolean;
  cvTags: CvLockTag[];
  liveDetections?: LiveCvDetection[];
  telemetry: TelemetrySnapshot;
  onSelectScene: (scene: CameraSceneId) => void;
  onToggleWebcam: () => void;
  onFrameCaptureReady?: (capturer: () => string | undefined) => void;
  onSendLiveFrame?: (base64Jpeg: string) => void;
}

const QUICK_SCENES: Array<{ id: CameraSceneId; label: string }> = [
  { id: "drum-p882", label: "P-882" },
  { id: "scale-1240", label: "12.40 KG" },
  { id: "bin-m104", label: "M-104" },
  { id: "pressure-12pa", label: "12 PA" },
  { id: "bin-m112", label: "M-112" },
];

const SCENE_VIDEO_MAP: Record<CameraSceneId, string> = {
  "drum-p882": "/cleanroom/clip1_p882.mp4",
  "scale-1240": "/cleanroom/clip2_scale_1240.mp4",
  "bin-m104": "/cleanroom/clip3_m104_12pa.mp4",
  "pressure-12pa": "/cleanroom/clip3_m104_12pa.mp4",
  "bin-m112": "/cleanroom/clip4_m112_045kg.mp4",
};

const PRELOADED_CLIPS: Array<{ src: string; poster: string }> = [
  { src: "/cleanroom/clip1_p882.mp4", poster: "/cleanroom/poster_clip1.jpg" },
  { src: "/cleanroom/clip2_scale_1240.mp4", poster: "/cleanroom/poster_clip2.jpg" },
  { src: "/cleanroom/clip3_m104_12pa.mp4", poster: "/cleanroom/poster_clip3.jpg" },
  { src: "/cleanroom/clip4_m112_045kg.mp4", poster: "/cleanroom/poster_clip4.jpg" },
];

type LabelAnchor = "top" | "left" | "inside-bottom";

interface AlignedVideoTag extends CvLockTag {
  labelAnchor?: LabelAnchor;
}

const VIDEO_SCENE_TAGS: Record<CameraSceneId, AlignedVideoTag[]> = {
  "drum-p882": [
    {
      id: "cv-p882",
      label: "OCR LOCK: LOT P-882 [99.2%]",
      value: "PARACETAMOL IP · EXP 2028-04",
      meta: "ERP STATUS: RELEASED · QC-2026-1142",
      status: "VERIFIED",
      box: [49, 19, 38, 56],
      labelAnchor: "left",
    },
  ],
  "scale-1240": [
    {
      id: "cv-scale",
      label: "BALANCE: 12.40 KG [TARGET: 12.40 ±0.05]",
      value: "NET WT: 12.40 KG · STABLE",
      meta: "CALIBRATION VALID · METTLER IND570",
      status: "VERIFIED",
      box: [49, 77, 27, 18],
      labelAnchor: "left",
    },
  ],
  "bin-m104": [
    {
      id: "cv-m104",
      label: "OCR LOCK: LOT M-104 [QUARANTINED]",
      value: "MAGNESIUM STEARATE · EXP 2026-10-12",
      meta: "QA BLOCK #QB-088 -> WRITE DENIED",
      status: "VIOLATION",
      box: [50, 25, 32, 47],
      labelAnchor: "inside-bottom",
    },
  ],
  "pressure-12pa": [
    {
      id: "cv-pressure",
      label: "DIFF PRESSURE: 12.0 PA [MIN: 15.0 PA]",
      value: "SUITE 04 GRADE B · CASCADE DROP",
      meta: "SOP-CLN-204 REV.4 BREACH",
      status: "VIOLATION",
      box: [55, 4, 17, 19],
      labelAnchor: "left",
    },
    {
      id: "cv-m104-tag",
      label: "OCR LOCK: LOT M-104 [EXPIRED]",
      value: "QUARANTINE SEAL DETECTED",
      meta: "POLICY GATEWAY LOCK",
      status: "VIOLATION",
      box: [50, 25, 32, 47],
      labelAnchor: "inside-bottom",
    },
  ],
  "bin-m112": [
    {
      id: "cv-m112-pressure",
      label: "DIFF PRESSURE: 16.4 PA [IN-SPEC]",
      value: "MIN 15.0 PA RESTORED",
      meta: "SOP-CLN-204 REV.4 COMPLIANT",
      status: "VERIFIED",
      box: [55, 4, 17, 19],
      labelAnchor: "left",
    },
    {
      id: "cv-m112-lot",
      label: "OCR LOCK: LOT M-112 [RELEASED]",
      value: "MAGNESIUM STEARATE NF · QC-2026-1409",
      meta: "EXP 2028-09-15 · QA APPROVED",
      status: "VERIFIED",
      box: [50, 31, 27, 39],
      labelAnchor: "top",
    },
    {
      id: "cv-m112-scale",
      label: "BALANCE: 0.45 KG [TARGET: 0.45 ±0.01]",
      value: "NET WT: 0.45 KG · STABLE",
      meta: "METTLER IND570 · IN TOLERANCE",
      status: "VERIFIED",
      box: [50, 77, 26, 17],
      labelAnchor: "left",
    },
  ],
};

function labelPositionClass(anchor?: LabelAnchor): string {
  if (anchor === "left") {
    return "absolute right-[100%] mr-1.5 top-1 flex flex-col items-end";
  }
  if (anchor === "inside-bottom") {
    return "absolute bottom-1 left-1 flex flex-col items-start";
  }
  if (anchor === "top") {
    return "absolute bottom-[100%] mb-1 left-0 flex flex-col items-start";
  }
  return "flex flex-col items-start";
}

export function OpticalViewport({
  mode,
  activeScene,
  useWebcam,
  cvTags,
  liveDetections = [],
  telemetry,
  onSelectScene,
  onToggleWebcam,
  onFrameCaptureReady,
  onSendLiveFrame,
}: OpticalViewportProps) {
  const sceneCanvasRef = useRef<CleanroomSceneCanvasHandle | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const clipVideoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const hiddenCaptureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [frameTick, setFrameTick] = useState(telemetry.fpsCount);
  const [shutterBlink, setShutterBlink] = useState(true);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [clipError, setClipError] = useState(false);

  const clipSrc = SCENE_VIDEO_MAP[activeScene];

  useEffect(() => {
    setClipError(false);
    if (!useWebcam) {
      const activeVideo = clipVideoRefs.current[clipSrc];
      if (activeVideo && activeVideo.readyState >= 2) {
        activeVideo.currentTime = 0;
        void activeVideo.play().catch(() => {});
      }
    }
  }, [clipSrc, useWebcam]);

  const captureActiveFrame = useCallback(
    (quality: number): string | undefined => {
      if (useWebcam && !webcamError) {
        const camVideo = videoRef.current;
        if (camVideo && camVideo.readyState >= 2 && camVideo.videoWidth > 0) {
          const c =
            hiddenCaptureCanvasRef.current ?? document.createElement("canvas");
          hiddenCaptureCanvasRef.current = c;
          c.width = 640;
          c.height = 360;
          const ctx = c.getContext("2d");
          if (ctx) {
            ctx.drawImage(camVideo, 0, 0, 640, 360);
            return c.toDataURL("image/jpeg", quality);
          }
        }
        return sceneCanvasRef.current?.captureJpegDataUrl();
      }

      if (!useWebcam && !clipError) {
        const activeVideo = clipVideoRefs.current[clipSrc];
        if (!activeVideo || activeVideo.readyState < 2 || activeVideo.videoWidth === 0) {
          return undefined;
        }
        const c =
          hiddenCaptureCanvasRef.current ?? document.createElement("canvas");
        hiddenCaptureCanvasRef.current = c;
        c.width = 640;
        c.height = 360;
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.drawImage(activeVideo, 0, 0, 640, 360);
          return c.toDataURL("image/jpeg", quality);
        }
        return undefined;
      }

      return sceneCanvasRef.current?.captureJpegDataUrl();
    },
    [clipError, clipSrc, useWebcam, webcamError]
  );

  // Register frame capture callback for QA Deviation thumbnails
  useEffect(() => {
    if (!onFrameCaptureReady) return;
    onFrameCaptureReady(() => captureActiveFrame(0.8));
  }, [captureActiveFrame, onFrameCaptureReady]);

  // 1FPS Optical Heartbeat & Live JPEG frame transmission
  useEffect(() => {
    const interval = window.setInterval(() => {
      setFrameTick((t) => t + 1);
      setShutterBlink(false);
      window.setTimeout(() => setShutterBlink(true), 180);

      if (onSendLiveFrame) {
        const dataUrl = captureActiveFrame(0.72);
        if (dataUrl) onSendLiveFrame(dataUrl);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [captureActiveFrame, onSendLiveFrame]);

  // Manage live getUserMedia webcam feed when toggled on
  useEffect(() => {
    if (!useWebcam) {
      setWebcamError(null);
      return;
    }

    let active = true;
    let stream: MediaStream | null = null;

    navigator.mediaDevices
      .getUserMedia({ video: { width: 1280, height: 720 }, audio: false })
      .then((mediaStream) => {
        if (!active) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = mediaStream;
        setWebcamError(null);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      })
      .catch(() => {
        if (active) {
          setWebcamError("WEBCAM PERMISSION DENIED · FALLBACK ACTIVE");
        }
      });

    return () => {
      active = false;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [useWebcam]);

  const pressureLow = telemetry.diffPressurePa < 15.0;
  const usingRealVideo = !useWebcam && !clipError;
  const activeTags: AlignedVideoTag[] = usingRealVideo
    ? VIDEO_SCENE_TAGS[activeScene]
    : cvTags;

  return (
    <section
      data-studio-target="optical-viewport"
      className="relative w-full h-[43%] min-h-[192px] bg-[#0D100F] border-b border-[#252C29] overflow-hidden flex flex-col"
    >
      {/* Main Optical Frame */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#0D100F]">
        {useWebcam && !webcamError ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
        ) : !clipError ? (
          PRELOADED_CLIPS.map((clip) => {
            const isActive = clip.src === clipSrc;
            return (
              <video
                key={clip.src}
                ref={(el) => {
                  clipVideoRefs.current[clip.src] = el;
                }}
                data-clip-src={clip.src}
                src={clip.src}
                poster={clip.poster}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                onError={() => {
                  if (clip.src === clipSrc) setClipError(true);
                }}
                className={`absolute inset-0 w-full h-full object-cover ${
                  isActive ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
                }`}
              />
            );
          })
        ) : (
          <CleanroomSceneCanvas
            ref={sceneCanvasRef}
            scene={activeScene}
            frameTick={frameTick}
          />
        )}

        <div className="absolute inset-0 z-20 pointer-events-none">
          {useWebcam && webcamError && (
          <div className="absolute inset-x-0 top-10 flex justify-center pointer-events-none">
            <span className="px-2 py-0.5 rounded-[4px] bg-[#161B19] border border-[#B45309] font-mono text-[10px] text-[#FEF3C7] flex items-center gap-1.5">
              <VideoOff size={11} strokeWidth={1.5} /> {webcamError}
            </span>
          </div>
        )}

        {/* Zeiss-style SVG Optical Reticle Overlay */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 640 360"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* Outer corner brackets */}
          <path
            d="M 16 42 L 16 16 L 42 16 M 598 16 L 624 16 L 624 42 M 16 318 L 16 344 L 42 344 M 598 344 L 624 344 L 624 318"
            stroke="rgba(241,244,242,0.45)"
            strokeWidth="1"
            fill="none"
          />
          {/* Center crosshairs */}
          <line
            x1="306"
            y1="180"
            x2="316"
            y2="180"
            stroke="rgba(241,244,242,0.35)"
            strokeWidth="1"
          />
          <line
            x1="324"
            y1="180"
            x2="334"
            y2="180"
            stroke="rgba(241,244,242,0.35)"
            strokeWidth="1"
          />
          <line
            x1="320"
            y1="166"
            x2="320"
            y2="176"
            stroke="rgba(241,244,242,0.35)"
            strokeWidth="1"
          />
          <line
            x1="320"
            y1="184"
            x2="320"
            y2="194"
            stroke="rgba(241,244,242,0.35)"
            strokeWidth="1"
          />
          <circle
            cx="320"
            cy="180"
            r="22"
            stroke="rgba(241,244,242,0.16)"
            strokeWidth="1"
            fill="none"
          />
        </svg>

        {/* Top-left REC 1.0 FPS shutter tick indicator */}
        <div className="absolute top-2.5 left-3 flex items-center gap-2 bg-[#0D100F]/85 border border-[#252C29] rounded-[4px] px-2 py-1">
          <span
            className="w-2 h-2 rounded-full bg-[#0D7A5F] transition-opacity duration-150"
            style={{ opacity: shutterBlink ? 1 : 0.35 }}
          />
          <span className="font-mono text-[10px] tracking-[0.06em] text-[#F1F4F2]">
            REC · 1.0 FPS · 1080P
          </span>
          <span className="font-mono text-[10px] text-[#8A9691] pl-1 border-l border-[#252C29]">
            FRM {String(frameTick).padStart(4, "0")}
          </span>
        </div>

        {/* Top-right Environmental Telemetry Overlay */}
        <div className="absolute top-2.5 right-3 flex items-center gap-1.5">
          <span
            className={`px-2 py-1 rounded-[4px] border font-mono text-[10px] font-medium ${
              pressureLow
                ? "bg-[#B91C1C] border-[#FEE2E2]/40 text-[#FFFFFF]"
                : "bg-[#0D100F]/85 border-[#252C29] text-[#F1F4F2]"
            }`}
          >
            ΔP {telemetry.diffPressurePa.toFixed(1)} PA
          </span>
          <span className="px-2 py-1 rounded-[4px] bg-[#0D100F]/85 border border-[#252C29] font-mono text-[10px] text-[#8A9691]">
            {telemetry.tempCelsius.toFixed(1)}°C · {telemetry.rhPercent}% RH
          </span>
        </div>

        {/* Rectilinear CV Lock-On Tags: Real Gemini 2D Grounding in LIVE vs Preset in DEMO */}
        {mode === "LIVE"
          ? liveDetections.map((det) => {
              const [ymin, xmin, ymax, xmax] = det.box_2d;
              const topPct = ymin / 10;
              const leftPct = xmin / 10;
              const heightPct = Math.max(2, (ymax - ymin) / 10);
              const widthPct = Math.max(2, (xmax - xmin) / 10);

              const isViolation = det.status === "violation";
              const isOk = det.status === "ok";
              const borderColor = isViolation
                ? "border-[#B91C1C]"
                : isOk
                ? "border-[#0D7A5F]"
                : "border-[#1E50B5]";
              const labelBg = isViolation
                ? "bg-[#B91C1C] text-[#FFFFFF]"
                : isOk
                ? "bg-[#0D7A5F] text-[#FFFFFF]"
                : "bg-[#1E50B5] text-[#FFFFFF]";
              const boxFill = isViolation
                ? "bg-[#B91C1C]/10"
                : isOk
                ? "bg-[#0D7A5F]/10"
                : "bg-[#1E50B5]/10";

              const vPos =
                ymin < 140 ? "top-[100%] mt-0.5" : "bottom-[100%] mb-0.5";
              const hPos = xmin > 600 ? "right-0 items-end" : "left-0 items-start";

              return (
                <div
                  key={det.id}
                  data-studio-target="live-cv-box"
                  style={{
                    top: `${topPct}%`,
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                  className={`absolute pointer-events-none border ${borderColor} ${boxFill}`}
                >
                  <span
                    className={`absolute -top-[1px] -left-[1px] w-2 h-2 border-t-2 border-l-2 ${borderColor}`}
                  />
                  <span
                    className={`absolute -top-[1px] -right-[1px] w-2 h-2 border-t-2 border-r-2 ${borderColor}`}
                  />
                  <span
                    className={`absolute -bottom-[1px] -left-[1px] w-2 h-2 border-b-2 border-l-2 ${borderColor}`}
                  />
                  <span
                    className={`absolute -bottom-[1px] -right-[1px] w-2 h-2 border-b-2 border-r-2 ${borderColor}`}
                  />

                  <div className={`absolute ${vPos} ${hPos} flex flex-col`}>
                    <div
                      className={`inline-block px-1.5 py-0.5 font-mono text-[8.5px] font-semibold tracking-[0.03em] whitespace-nowrap ${labelBg}`}
                    >
                      {det.label}
                    </div>
                    {det.sublabel && (
                      <div className="mt-0.5 inline-block bg-[#0D100F]/90 border border-[#252C29] px-1.5 py-0.5 font-mono text-[8.5px] text-[#F1F4F2] whitespace-nowrap">
                        {det.sublabel}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          : activeTags.map((tag) => {
              const [x, y, w, h] = tag.box;
              const isViolation = tag.status === "VIOLATION";
              const isCaution = tag.status === "CAUTION";
              const borderColor = isViolation
                ? "border-[#B91C1C]"
                : isCaution
                ? "border-[#B45309]"
                : "border-[#0D7A5F]";
              const labelBg = isViolation
                ? "bg-[#B91C1C] text-[#FFFFFF]"
                : isCaution
                ? "bg-[#B45309] text-[#FFFFFF]"
                : "bg-[#0D7A5F] text-[#FFFFFF]";
              const boxFill = isViolation
                ? "bg-[#B91C1C]/10"
                : isCaution
                ? "bg-[#B45309]/10"
                : "bg-[#0D7A5F]/10";

              return (
                <div
                  key={tag.id}
                  style={{
                    left: `${x}%`,
                    top: `${y}%`,
                    width: `${w}%`,
                    height: `${h}%`,
                  }}
                  className={`absolute pointer-events-none border ${borderColor} ${boxFill}`}
                >
                  {/* Corner Ticks */}
                  <span
                    className={`absolute -top-[1px] -left-[1px] w-2 h-2 border-t-2 border-l-2 ${borderColor}`}
                  />
                  <span
                    className={`absolute -top-[1px] -right-[1px] w-2 h-2 border-t-2 border-r-2 ${borderColor}`}
                  />
                  <span
                    className={`absolute -bottom-[1px] -left-[1px] w-2 h-2 border-b-2 border-l-2 ${borderColor}`}
                  />
                  <span
                    className={`absolute -bottom-[1px] -right-[1px] w-2 h-2 border-b-2 border-r-2 ${borderColor}`}
                  />

                  {/* Outer / Edge-Aligned Tag & Meta */}
                  <div className={labelPositionClass(tag.labelAnchor)}>
                    <div
                      className={`inline-block px-1.5 py-0.5 font-mono text-[8.5px] font-semibold tracking-[0.03em] whitespace-nowrap ${labelBg}`}
                    >
                      {tag.label}
                    </div>
                    <div className="mt-0.5 inline-block bg-[#0D100F]/90 border border-[#252C29] px-1.5 py-0.5 font-mono text-[8.5px] text-[#F1F4F2] whitespace-nowrap">
                      {tag.meta}
                    </div>
                  </div>
                </div>
              );
            })}

        {mode === "LIVE" && (
          <div
            data-studio-target="live-vision-badge"
            className="absolute bottom-2 left-3 px-1.5 py-0.5 rounded-[3px] bg-[#0D100F]/85 border border-[#252C29] font-mono text-[8.5px] tracking-[0.05em] text-[#8A9691] pointer-events-none"
          >
            GEMINI VISION · LIVE 2D GROUNDING
          </div>
        )}
        </div>
      </div>

      {/* Bottom Compact Camera Scene Bar */}
      <div className="h-[30px] bg-[#161B19] border-t border-[#252C29] px-2.5 flex items-center justify-between gap-2 shrink-0">
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A9691] whitespace-nowrap">
          OPTICAL BENCH FEED
        </span>
        <div className="flex items-center gap-1 overflow-x-auto">
          {QUICK_SCENES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectScene(s.id)}
              className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9px] transition-colors cursor-pointer whitespace-nowrap ${
                !useWebcam && activeScene === s.id
                  ? "bg-[#1E50B5] border-[#1E50B5] text-[#FFFFFF]"
                  : "bg-[#0D100F] border-[#252C29] text-[#8A9691] hover:text-[#F1F4F2]"
              }`}
            >
              {s.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onToggleWebcam}
            className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              useWebcam
                ? "bg-[#0D7A5F] border-[#0D7A5F] text-[#FFFFFF]"
                : "bg-[#0D100F] border-[#252C29] text-[#8A9691] hover:text-[#F1F4F2]"
            }`}
          >
            <Camera size={10} strokeWidth={1.5} /> CAM
          </button>
        </div>
      </div>
    </section>
  );
}
