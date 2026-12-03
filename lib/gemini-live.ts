import { BackendBatchSnapshot, BackendTelemetry } from "@/lib/backend-api";
import { LiveCvDetection, ToolTraceItem } from "@/lib/types";

export interface GeminiLiveCallbacks {
  onStatusChange: (
    connected: boolean,
    info?: string,
    meta?: { proactiveAudio?: boolean; model?: string; provider?: string }
  ) => void;
  onAudioChunk: (base64Pcm24k: string, ttfaMs?: number) => void;
  onTranscript: (payload: {
    speaker: "OPERATOR" | "VAK-GMP";
    text: string;
    finished: boolean;
    languageTag: string;
  }) => void;
  onInterrupted: () => void;
  onTurnComplete: () => void;
  onToolTrace: (
    trace: ToolTraceItem,
    rawResult?: Record<string, unknown>
  ) => void;
  onBatchSnapshot?: (snapshot: BackendBatchSnapshot) => void;
  onPolicyBlock?: (payload: {
    code: string;
    reason: string;
    snapshot?: BackendBatchSnapshot;
  }) => void;
  onTelemetryUpdate?: (telemetry: BackendTelemetry) => void;
  onCvDetections?: (detections: LiveCvDetection[]) => void;
  onError: (message: string) => void;
}

const DEFAULT_BACKEND_WS_BASE =
  process.env.NEXT_PUBLIC_BACKEND_WS_URL ?? "ws://localhost:8000/ws/live";

export function normalizeWsBaseUrl(rawUrl: string): string {
  let clean = rawUrl.trim().replace(/\/+$/, "");
  if (
    typeof window !== "undefined" &&
    window.location.protocol === "https:" &&
    clean.startsWith("ws://")
  ) {
    clean = `wss://${clean.slice("ws://".length)}`;
  }
  return clean;
}

export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private callbacks: GeminiLiveCallbacks;
  private turnStartMs = 0;
  private firstAudioRecorded = false;
  private activeSessionId = "";

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public connect(wsBaseUrl?: string, batchId = "B-409") {
    this.disconnect();
    const base = normalizeWsBaseUrl(wsBaseUrl?.trim() || DEFAULT_BACKEND_WS_BASE);
    this.activeSessionId = `vak-b409-${Date.now().toString(36)}`;
    const url = `${base}/${encodeURIComponent(
      this.activeSessionId
    )}?batch_id=${encodeURIComponent(batchId)}`;

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onStatusChange(true, "CONNECTING ADK LIVE SPINE...");
    };

    ws.onmessage = (event) => {
      void this.handleMessage(event.data);
    };

    ws.onerror = () => {
      this.callbacks.onError(
        `ADK Live WebSocket error (${url}). Ensure FastAPI backend is running on port 8000.`
      );
      this.callbacks.onStatusChange(false, "TRANSPORT ERROR");
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
        this.turnStartMs = 0;
        this.firstAudioRecorded = false;
        this.callbacks.onStatusChange(false, "ADK LIVE DISCONNECTED");
      }
    };
  }

  public disconnect() {
    if (this.ws) {
      const target = this.ws;
      this.ws = null;
      this.turnStartMs = 0;
      this.firstAudioRecorded = false;
      try {
        target.close();
      } catch {
        // ignore close errors
      }
    }
  }

  public sendAudioPcm16(base64Audio: string) {
    if (!this.isConnected()) return;
    if (this.turnStartMs === 0) {
      this.turnStartMs = performance.now();
      this.firstAudioRecorded = false;
    }
    this.ws?.send(
      JSON.stringify({
        type: "audio",
        mimeType: "audio/pcm;rate=16000",
        data: base64Audio,
      })
    );
  }

  public sendVideoFrameJpeg(base64Jpeg: string) {
    if (!this.isConnected()) return;
    const clean = base64Jpeg.replace(/^data:image\/jpeg;base64,/, "");
    this.ws?.send(
      JSON.stringify({
        type: "video",
        mimeType: "image/jpeg",
        data: clean,
      })
    );
  }

  public sendClientText(text: string) {
    if (!this.isConnected()) return;
    this.turnStartMs = performance.now();
    this.firstAudioRecorded = false;
    this.ws?.send(
      JSON.stringify({
        type: "text",
        text,
      })
    );
  }

  public sendAudioEnd() {
    if (!this.isConnected()) return;
    this.turnStartMs = performance.now();
    this.firstAudioRecorded = false;
    this.ws?.send(JSON.stringify({ type: "audio_end" }));
  }

  private async handleMessage(rawData: unknown) {
    let textPayload = "";
    if (typeof rawData === "string") {
      textPayload = rawData;
    } else if (rawData instanceof Blob) {
      textPayload = await rawData.text();
    } else {
      return;
    }

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(textPayload) as Record<string, unknown>;
    } catch {
      return;
    }

    const kind = String(msg.type ?? "");

    if (kind === "session_ready") {
      const model = typeof msg.model === "string" ? msg.model : "gemini-live";
      const provider =
        typeof msg.provider === "string" ? msg.provider.toUpperCase() : "ADK";
      const proactiveAudio =
        typeof msg.proactiveAudio === "boolean" ? msg.proactiveAudio : undefined;
      this.callbacks.onStatusChange(
        true,
        `ADK LIVE READY · ${provider} · ${model}`,
        { proactiveAudio, model, provider }
      );
      return;
    }

    if (kind === "session_notice") {
      const message =
        typeof msg.message === "string"
          ? msg.message
          : "Live session limit notice received.";
      this.callbacks.onStatusChange(true, message);
      return;
    }

    if (kind === "audio") {
      const data = typeof msg.data === "string" ? msg.data : "";
      if (!data) return;

      let ttfaMs =
        typeof msg.ttfaMs === "number" && msg.ttfaMs > 0
          ? Math.round(msg.ttfaMs)
          : undefined;
      if (ttfaMs === undefined && !this.firstAudioRecorded && this.turnStartMs > 0) {
        ttfaMs = Math.max(80, Math.round(performance.now() - this.turnStartMs));
        this.firstAudioRecorded = true;
      } else if (ttfaMs !== undefined) {
        this.firstAudioRecorded = true;
      }
      this.callbacks.onAudioChunk(data, ttfaMs);
      return;
    }

    if (kind === "transcript") {
      const text = typeof msg.text === "string" ? msg.text : "";
      if (!text.trim()) return;
      const speaker = msg.speaker === "OPERATOR" ? "OPERATOR" : "VAK-GMP";
      this.callbacks.onTranscript({
        speaker,
        text,
        finished: msg.finished === true,
        languageTag:
          typeof msg.languageTag === "string" ? msg.languageTag : "HI-EN",
      });
      return;
    }

    if (kind === "barge_in") {
      this.turnStartMs = 0;
      this.firstAudioRecorded = false;
      this.callbacks.onInterrupted();
      return;
    }

    if (kind === "turn_complete") {
      this.turnStartMs = 0;
      this.firstAudioRecorded = false;
      this.callbacks.onTurnComplete();
      return;
    }

    if (kind === "tool_call") {
      const id =
        typeof msg.id === "string" ? msg.id : `tool-${Date.now().toString(36)}`;
      const toolName = String(msg.toolName ?? "adk.tool");
      const argsSummary = JSON.stringify(msg.args ?? {});
      this.callbacks.onToolTrace({
        id,
        toolName,
        argsSummary,
        durationMs: 0,
        status: "RUNNING",
        resultSummary: "Executing ADK live tool...",
        timestamp:
          typeof msg.timestamp === "string"
            ? msg.timestamp
            : new Date().toLocaleTimeString("en-GB", { hour12: false }),
      });
      return;
    }

    if (kind === "tool_result") {
      this.turnStartMs = performance.now();
      this.firstAudioRecorded = false;
      const id =
        typeof msg.id === "string" ? msg.id : `tool-${Date.now().toString(36)}`;
      const status =
        msg.status === "WARNING" || msg.status === "POLICY_BLOCKED"
          ? msg.status
          : "OK";
      this.callbacks.onToolTrace(
        {
          id,
          toolName: String(msg.toolName ?? "adk.tool"),
          argsSummary: "",
          durationMs:
            typeof msg.durationMs === "number" ? Math.round(msg.durationMs) : 12,
          status,
          resultSummary: String(msg.resultSummary ?? "Completed"),
          policyTag:
            typeof msg.policyTag === "string" ? msg.policyTag : undefined,
          supersededRejected:
            typeof msg.supersededRejected === "string"
              ? msg.supersededRejected
              : undefined,
          timestamp:
            typeof msg.timestamp === "string"
              ? msg.timestamp
              : new Date().toLocaleTimeString("en-GB", { hour12: false }),
        },
        (msg.rawResult as Record<string, unknown> | undefined) ?? undefined
      );
      return;
    }

    if (kind === "tool_trace") {
      const trace = msg.trace as ToolTraceItem | undefined;
      if (trace && trace.id) {
        this.callbacks.onToolTrace(
          trace,
          (msg.rawResult as Record<string, unknown> | undefined) ?? undefined
        );
      }
      return;
    }

    if (kind === "ebmr_update" || kind === "readback_staged" || kind === "deviation_alert") {
      const snapshot = msg.snapshot as BackendBatchSnapshot | undefined;
      if (snapshot) {
        this.callbacks.onBatchSnapshot?.(snapshot);
      }
      return;
    }

    if (kind === "policy_block") {
      this.callbacks.onPolicyBlock?.({
        code: String(msg.code ?? "POLICY_BLOCKED"),
        reason: String(msg.reason ?? "Blocked by Policy Gateway"),
        snapshot: msg.snapshot as BackendBatchSnapshot | undefined,
      });
      return;
    }

    if (kind === "telemetry_update") {
      const telemetry = msg.telemetry as BackendTelemetry | undefined;
      if (telemetry) {
        this.callbacks.onTelemetryUpdate?.(telemetry);
      }
      return;
    }

    if (kind === "cv_detections") {
      const raw = msg.detections;
      if (Array.isArray(raw)) {
        this.callbacks.onCvDetections?.(raw as LiveCvDetection[]);
      }
      return;
    }

    if (kind === "error") {
      const message =
        typeof msg.message === "string"
          ? msg.message
          : "Unknown ADK Live backend error.";
      this.callbacks.onError(message);
    }
  }
}
