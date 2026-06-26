const BAR_COUNT = 24;
const MIN_BAR_HEIGHT = 3;

function setupCanvas(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const context = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  if (!context || rect.width === 0 || rect.height === 0) {
    return null;
  }

  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.floor(rect.width * dpr));
  const height = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  return context;
}

export function drawTelegramMicBars(
  canvas: HTMLCanvasElement,
  analyser: AnalyserNode,
  dataBuffer?: Uint8Array
): Uint8Array {
  const buffer =
    dataBuffer && dataBuffer.length === analyser.frequencyBinCount
      ? dataBuffer
      : new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(buffer as Uint8Array<ArrayBuffer>);

  const context = setupCanvas(canvas);
  if (!context) {
    return buffer;
  }

  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);

  const styles = getComputedStyle(canvas);
  const color = styles.color;
  const barGap = Math.max(1, width / 120);
  const barWidth = Math.max(2, width / BAR_COUNT - barGap);
  const centerY = height / 2;

  context.fillStyle = color;

  for (let index = 0; index < BAR_COUNT; index += 1) {
    const dataIndex = Math.floor((index / BAR_COUNT) * buffer.length);
    const normalized = buffer[dataIndex] / 255;
    const barHeight = Math.max(MIN_BAR_HEIGHT, normalized * height * 0.85);
    const x = index * (barWidth + barGap);
    context.fillRect(x, centerY - barHeight / 2, barWidth, barHeight);
  }

  return buffer;
}

export function drawIdleMicBars(canvas: HTMLCanvasElement): void {
  const context = setupCanvas(canvas);
  if (!context) {
    return;
  }

  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);

  const styles = getComputedStyle(canvas);
  const barGap = Math.max(1, width / 120);
  const barWidth = Math.max(2, width / BAR_COUNT - barGap);
  const centerY = height / 2;

  context.fillStyle = styles.color;
  context.globalAlpha = 0.35;

  for (let index = 0; index < BAR_COUNT; index += 1) {
    const x = index * (barWidth + barGap);
    context.fillRect(x, centerY - MIN_BAR_HEIGHT / 2, barWidth, MIN_BAR_HEIGHT);
  }

  context.globalAlpha = 1;
}

export function drawAnimatedMicBars(canvas: HTMLCanvasElement, progress: number): void {
  const context = setupCanvas(canvas);
  if (!context) {
    return;
  }

  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);

  const styles = getComputedStyle(canvas);
  const color = styles.color;
  const barGap = Math.max(1, width / 120);
  const barWidth = Math.max(2, width / BAR_COUNT - barGap);
  const centerY = height / 2;

  context.fillStyle = color;

  for (let index = 0; index < BAR_COUNT; index += 1) {
    const envelope = 0.35 + 0.65 * Math.sin((index / (BAR_COUNT - 1)) * Math.PI);
    const shape = 0.72 + 0.28 * ((Math.sin(index * 1.7 + progress * 0.008) + 1) / 2);
    const globalPulse = 0.55 + 0.45 * Math.sin(progress * 0.006);
    const normalized = envelope * shape * globalPulse;
    const barHeight = Math.max(MIN_BAR_HEIGHT, normalized * height * 0.85);
    const x = index * (barWidth + barGap);
    context.fillRect(x, centerY - barHeight / 2, barWidth, barHeight);
  }
}

export class MicVisualizerLoop {
  private frameId?: number;
  private dataBuffer?: Uint8Array;

  start(canvas: HTMLCanvasElement, getAnalyser: () => AnalyserNode | undefined) {
    this.stop();

    const draw = () => {
      const analyser = getAnalyser();
      if (analyser) {
        this.dataBuffer = drawTelegramMicBars(canvas, analyser, this.dataBuffer);
      }

      this.frameId = window.requestAnimationFrame(draw);
    };

    draw();
  }

  stop() {
    if (this.frameId === undefined) {
      return;
    }

    window.cancelAnimationFrame(this.frameId);
    this.frameId = undefined;
    this.dataBuffer = undefined;
  }
}

export class AnimatedMicVisualizerLoop {
  private frameId?: number;

  start(canvas: HTMLCanvasElement) {
    this.stop();

    const draw = (time: number) => {
      drawAnimatedMicBars(canvas, time);
      this.frameId = window.requestAnimationFrame(draw);
    };

    this.frameId = window.requestAnimationFrame(draw);
  }

  stop() {
    if (this.frameId === undefined) {
      return;
    }

    window.cancelAnimationFrame(this.frameId);
    this.frameId = undefined;
  }
}
