/** Opens the browser mic only for level visualization (capture stays on the backend). */

export class MicLevelMonitor {
  private audioContext?: AudioContext;
  private stream?: MediaStream;
  private source?: MediaStreamAudioSourceNode;
  private analyser?: AnalyserNode;

  getAnalyser(): AnalyserNode | undefined {
    return this.analyser;
  }

  static isSupported(): boolean {
    return Boolean(
      typeof navigator.mediaDevices?.getUserMedia === "function" &&
        (window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
    );
  }

  async start(): Promise<boolean> {
    if (this.analyser) {
      return true;
    }

    if (!MicLevelMonitor.isSupported()) {
      return false;
    }

    try {
      const AudioContextConstructor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextConstructor) {
        return false;
      }

      const audioContext = new AudioContextConstructor();
      if (audioContext.state === "suspended") {
        await audioContext.resume();
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      this.audioContext = audioContext;
      this.stream = stream;
      this.source = source;
      this.analyser = analyser;
      return true;
    } catch {
      await this.stop();
      return false;
    }
  }

  async stop(): Promise<void> {
    this.analyser?.disconnect();
    this.source?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());

    const context = this.audioContext;
    this.analyser = undefined;
    this.source = undefined;
    this.stream = undefined;
    this.audioContext = undefined;

    if (context && context.state !== "closed") {
      try {
        await context.close();
      } catch {
        // Context may already be closed after node teardown.
      }
    }
  }
}
