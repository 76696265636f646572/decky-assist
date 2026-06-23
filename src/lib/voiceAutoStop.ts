/** Silence-based auto-stop after the user finishes speaking. */

export const DEFAULT_SPEECH_RMS_THRESHOLD = 0.01;
const SPEECH_PEAK_THRESHOLD = 0.02;

export const DEFAULT_VOICE_SILENCE_MS = 1200;
export const DEFAULT_VOICE_MIN_SPEECH_MS = 300;
export const DEFAULT_VOICE_MAX_RECORDING_MS = 30_000;

export type AnalyserAudioLevels = {
  rms: number;
  peak: number;
};

export function getAnalyserAudioLevels(analyser: AnalyserNode): AnalyserAudioLevels {
  const buffer = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(buffer as Uint8Array<ArrayBuffer>);

  let sumSquares = 0;
  let peak = 0;

  for (let index = 0; index < buffer.length; index += 1) {
    const normalized = Math.abs((buffer[index] - 128) / 128);
    peak = Math.max(peak, normalized);
    sumSquares += normalized * normalized;
  }

  return {
    rms: Math.sqrt(sumSquares / buffer.length),
    peak,
  };
}

export function hasMeaningfulAnalyserAudio(
  levels: AnalyserAudioLevels,
  rmsThreshold = DEFAULT_SPEECH_RMS_THRESHOLD,
  peakThreshold = SPEECH_PEAK_THRESHOLD
): boolean {
  return levels.rms >= rmsThreshold || levels.peak >= peakThreshold;
}

export type VoiceAutoStopConfig = {
  silenceMs?: number;
  minSpeechMs?: number;
  maxRecordingMs?: number;
  rmsThreshold?: number;
  peakThreshold?: number;
};

export type VoiceAutoStopState = {
  startedAt: number;
  lastSpeechAt: number;
  hasSpeech: boolean;
  firstSpeechAt: number | null;
};

export type VoiceAutoStopTick = {
  state: VoiceAutoStopState;
  shouldStop: boolean;
  reason?: "silence" | "max_duration";
};

export function createVoiceAutoStopState(now: number): VoiceAutoStopState {
  return {
    startedAt: now,
    lastSpeechAt: now,
    hasSpeech: false,
    firstSpeechAt: null,
  };
}

export function tickVoiceAutoStop(
  state: VoiceAutoStopState,
  now: number,
  meaningfulAudio: boolean,
  config: Required<VoiceAutoStopConfig>
): VoiceAutoStopTick {
  if (now - state.startedAt >= config.maxRecordingMs) {
    return { state, shouldStop: true, reason: "max_duration" };
  }

  if (meaningfulAudio) {
    const firstSpeechAt = state.firstSpeechAt ?? now;
    return {
      state: {
        ...state,
        hasSpeech: true,
        lastSpeechAt: now,
        firstSpeechAt,
      },
      shouldStop: false,
    };
  }

  if (
    state.hasSpeech &&
    state.firstSpeechAt !== null &&
    now - state.lastSpeechAt >= config.silenceMs &&
    now - state.firstSpeechAt >= config.minSpeechMs
  ) {
    return { state, shouldStop: true, reason: "silence" };
  }

  return { state, shouldStop: false };
}

type VoiceAutoStopOptions = VoiceAutoStopConfig & {
  getAnalyser: () => AnalyserNode | undefined;
  onAutoStop: () => void;
};

export class VoiceAutoStopMonitor {
  private frameId?: number;
  private state?: VoiceAutoStopState;
  private getAnalyser: (() => AnalyserNode | undefined) | undefined;
  private onAutoStop: (() => void) | undefined;
  private config: Required<VoiceAutoStopConfig> = {
    silenceMs: DEFAULT_VOICE_SILENCE_MS,
    minSpeechMs: DEFAULT_VOICE_MIN_SPEECH_MS,
    maxRecordingMs: DEFAULT_VOICE_MAX_RECORDING_MS,
    rmsThreshold: DEFAULT_SPEECH_RMS_THRESHOLD,
    peakThreshold: SPEECH_PEAK_THRESHOLD,
  };

  start(options: VoiceAutoStopOptions) {
    this.stop();

    this.getAnalyser = options.getAnalyser;
    this.onAutoStop = options.onAutoStop;
    this.config = {
      silenceMs: options.silenceMs ?? DEFAULT_VOICE_SILENCE_MS,
      minSpeechMs: options.minSpeechMs ?? DEFAULT_VOICE_MIN_SPEECH_MS,
      maxRecordingMs: options.maxRecordingMs ?? DEFAULT_VOICE_MAX_RECORDING_MS,
      rmsThreshold: options.rmsThreshold ?? DEFAULT_SPEECH_RMS_THRESHOLD,
      peakThreshold: options.peakThreshold ?? SPEECH_PEAK_THRESHOLD,
    };
    this.state = createVoiceAutoStopState(performance.now());

    const tick = () => {
      const analyser = this.getAnalyser?.();
      const now = performance.now();
      const currentState = this.state ?? createVoiceAutoStopState(now);

      const meaningfulAudio = analyser
        ? hasMeaningfulAnalyserAudio(
            getAnalyserAudioLevels(analyser),
            this.config.rmsThreshold,
            this.config.peakThreshold
          )
        : false;

      const result = tickVoiceAutoStop(currentState, now, meaningfulAudio, this.config);
      this.state = result.state;

      if (result.shouldStop) {
        this.stop();
        this.onAutoStop?.();
        return;
      }

      this.frameId = window.requestAnimationFrame(tick);
    };

    this.frameId = window.requestAnimationFrame(tick);
  }

  stop() {
    if (this.frameId !== undefined) {
      window.cancelAnimationFrame(this.frameId);
      this.frameId = undefined;
    }

    this.state = undefined;
    this.getAnalyser = undefined;
    this.onAutoStop = undefined;
  }
}
