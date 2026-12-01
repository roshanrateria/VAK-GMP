import { AgentAcousticState } from "@/lib/types";

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private hepaSource: AudioBufferSourceNode | null = null;
  private hepaGain: GainNode | null = null;
  private hepaEnabled = false;
  private micActive = false;
  private nextPlaybackTime = 0;
  private activePlaybackSources = new Set<AudioBufferSourceNode>();
  private onPcm16Callback: ((base64: string) => void) | null = null;
  private phase = 0;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqData = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setPcm16Listener(cb: ((base64: string) => void) | null) {
    this.onPcm16Callback = cb;
  }

  public async startMicrophone(): Promise<boolean> {
    try {
      const ctx = this.ensureContext();
      if (this.micActive && this.micStream) return true;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });

      this.micStream = stream;
      this.micSource = ctx.createMediaStreamSource(stream);
      if (this.analyser) {
        this.micSource.connect(this.analyser);
      }

      // 4096 samples at ~48kHz -> downsample cleanly to 16kHz PCM16
      this.processor = ctx.createScriptProcessor(4096, 1, 1);
      const inputRate = ctx.sampleRate;

      this.processor.onaudioprocess = (event) => {
        if (!this.micActive || !this.onPcm16Callback) return;
        const input = event.inputBuffer.getChannelData(0);
        const downsampled = downsampleTo16k(input, inputRate);
        const pcm16 = float32ToPcm16(downsampled);
        this.onPcm16Callback(arrayBufferToBase64(pcm16.buffer as ArrayBuffer));
      };

      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      this.micSource.connect(this.processor);
      this.processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      this.micActive = true;
      return true;
    } catch {
      this.micActive = false;
      return false;
    }
  }

  public stopMicrophone() {
    this.micActive = false;
    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => track.stop());
      this.micStream = null;
    }
  }

  public setHepaNoiseEnabled(enabled: boolean) {
    this.hepaEnabled = enabled;
    if (typeof window === "undefined") return;

    if (!enabled) {
      if (this.hepaSource) {
        try {
          this.hepaSource.stop();
        } catch {
          // ignore already stopped
        }
        this.hepaSource.disconnect();
        this.hepaSource = null;
      }
      if (this.hepaGain) {
        this.hepaGain.disconnect();
        this.hepaGain = null;
      }
      return;
    }

    const ctx = this.ensureContext();
    if (this.hepaSource) return;

    // 3-second seamless brown/pink noise loop simulating 78 dB HEPA cleanroom blower
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.8;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.value = 280;
    bandpass.Q.value = 0.7;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 950;

    const gain = ctx.createGain();
    gain.gain.value = 0.085;

    source.connect(bandpass);
    bandpass.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);
    if (this.analyser) {
      gain.connect(this.analyser);
    }

    source.start(0);
    this.hepaSource = source;
    this.hepaGain = gain;
  }

  public enqueuePcm24kAudio(base64Pcm: string) {
    const ctx = this.ensureContext();
    const bytes = base64ToUint8Array(base64Pcm);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount === 0) return;

    const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
    const channel = audioBuffer.getChannelData(0);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    for (let i = 0; i < sampleCount; i++) {
      channel[i] = view.getInt16(i * 2, true) / 32768;
    }

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);
    if (this.analyser) {
      src.connect(this.analyser);
    }

    this.activePlaybackSources.add(src);
    src.onended = () => {
      this.activePlaybackSources.delete(src);
    };

    const startAt = Math.max(ctx.currentTime + 0.015, this.nextPlaybackTime);
    src.start(startAt);
    this.nextPlaybackTime = startAt + audioBuffer.duration;
  }

  public clearPlaybackQueue() {
    for (const src of this.activePlaybackSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped sources
      }
    }
    this.activePlaybackSources.clear();
    if (this.ctx) {
      this.nextPlaybackTime = this.ctx.currentTime;
    }
  }

  public getSpectrumBars(
    barCount: number,
    acousticState: AgentAcousticState,
    hepaEnabled: boolean,
    bargeInActive: boolean
  ): number[] {
    this.phase += 0.14;
    const bars = new Array<number>(barCount).fill(0);

    let hasLiveSignal = false;
    if (this.analyser && this.freqData && (this.micActive || this.hepaEnabled)) {
      this.analyser.getByteFrequencyData(this.freqData);
      const binCount = this.freqData.length;
      let sum = 0;
      for (let i = 0; i < barCount; i++) {
        const idx = Math.min(binCount - 1, Math.floor((i / barCount) * binCount * 0.72));
        const val = this.freqData[idx] / 255;
        sum += val;
        bars[i] = val;
      }
      hasLiveSignal = sum > 0.35;
    }

    if (hasLiveSignal && this.micActive) {
      return bars;
    }

    // Deterministic cleanroom acoustic floor (35-45% idle) + state-driven voice formants (75-94%)
    const floorLevel = hepaEnabled ? 0.44 : 0.36;
    for (let i = 0; i < barCount; i++) {
      const normX = i / barCount;
      const hepaJitter =
        floorLevel *
        (0.76 +
          0.14 * Math.sin(this.phase * 1.4 + i * 0.65) +
          0.1 * Math.cos(this.phase * 0.9 + i * 1.45)) *
        (1 - normX * 0.28);

      let signal = hepaJitter;

      if (bargeInActive || acousticState === "BARGE_IN") {
        const spike = Math.exp(-Math.pow((normX - 0.38) * 3.4, 2)) * 0.56;
        const transient = Math.abs(Math.sin(this.phase * 4.2 + i * 0.9)) * 0.28;
        signal = Math.max(signal, Math.min(0.96, floorLevel + spike + transient));
      } else if (
        acousticState === "LISTENING" ||
        acousticState === "SPEAKING" ||
        acousticState === "READ_BACK_LOCK"
      ) {
        const formantA =
          Math.exp(-Math.pow((normX - 0.24) * 4.6, 2)) *
          (0.32 + 0.22 * Math.abs(Math.sin(this.phase * 1.9)));
        const formantB =
          Math.exp(-Math.pow((normX - 0.52) * 4.2, 2)) *
          (0.28 + 0.2 * Math.abs(Math.cos(this.phase * 2.3 + 1)));
        const harmonic =
          0.14 * Math.abs(Math.sin(this.phase * 2.8 + i * 0.45)) * (1 - normX * 0.35);
        signal = Math.max(signal, Math.min(0.94, floorLevel + formantA + formantB + harmonic));
      } else if (acousticState === "TOOL_EXEC") {
        const pulse =
          Math.exp(-Math.pow((normX - ((this.phase * 0.12) % 1)) * 6.5, 2)) * 0.44;
        signal = Math.max(signal, floorLevel + pulse);
      }

      bars[i] = Math.max(0.08, Math.min(0.96, signal));
    }

    return bars;
  }

  public dispose() {
    this.stopMicrophone();
    this.setHepaNoiseEnabled(false);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

function downsampleTo16k(buffer: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === 16000) return buffer;
  const ratio = sampleRate / 16000;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function float32ToPcm16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return output;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
