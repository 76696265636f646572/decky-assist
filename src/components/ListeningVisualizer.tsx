import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import {
  AnimatedMicVisualizerLoop,
  drawIdleMicBars,
  MicVisualizerLoop,
} from "../lib/assistMicVisualizer";

const LISTENING_PULSE_STYLE_ID = "decky-assist-listening-pulse";

const listeningVisualizer: CSSProperties = {
  alignItems: "center",
  background: "rgba(255, 255, 255, 0.06)",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  borderRadius: "8px",
  boxSizing: "border-box",
  color: "inherit",
  display: "flex",
  fontSize: "14px",
  gap: "8px",
  height: "100%",
  minHeight: "40px",
  padding: "0 12px",
  width: "100%",
};

const listeningDot: CSSProperties = {
  animation: "decky-assist-listening-pulse 1.4s ease-in-out infinite",
  background: "rgba(26, 159, 255, 0.85)",
  borderRadius: "50%",
  flex: "0 0 auto",
  height: "8px",
  width: "8px",
};

const listeningLabel: CSSProperties = {
  flex: "0 0 auto",
  fontSize: "14px",
  opacity: 0.9,
  whiteSpace: "nowrap",
};

const listeningCanvas: CSSProperties = {
  display: "block",
  flex: "1 1 auto",
  height: "28px",
  minWidth: 0,
  width: "100%",
};

function ensureListeningPulseKeyframes() {
  if (document.getElementById(LISTENING_PULSE_STYLE_ID)) {
    return;
  }

  const style = document.createElement("style");
  style.id = LISTENING_PULSE_STYLE_ID;
  style.textContent = `
    @keyframes decky-assist-listening-pulse {
      0%, 100% {
        opacity: 1;
        transform: scale(1);
      }
      50% {
        opacity: 0.55;
        transform: scale(0.85);
      }
    }
  `;
  document.head.appendChild(style);
}

type ListeningVisualizerProps = {
  label: string;
  ariaLabel: string;
  animateBars?: boolean;
  getAnalyser?: () => AnalyserNode | undefined;
};

export function ListeningVisualizer({
  label,
  ariaLabel,
  animateBars = true,
  getAnalyser,
}: ListeningVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const micLoopRef = useRef<MicVisualizerLoop | undefined>(undefined);
  const fallbackLoopRef = useRef<AnimatedMicVisualizerLoop | undefined>(undefined);

  useEffect(() => {
    ensureListeningPulseKeyframes();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    micLoopRef.current?.stop();
    fallbackLoopRef.current?.stop();

    if (!animateBars) {
      drawIdleMicBars(canvas);
      return;
    }

    if (getAnalyser) {
      if (!micLoopRef.current) {
        micLoopRef.current = new MicVisualizerLoop();
      }
      micLoopRef.current.start(canvas, getAnalyser);
      return () => {
        micLoopRef.current?.stop();
      };
    }

    if (!fallbackLoopRef.current) {
      fallbackLoopRef.current = new AnimatedMicVisualizerLoop();
    }
    fallbackLoopRef.current.start(canvas);
    return () => {
      fallbackLoopRef.current?.stop();
    };
  }, [animateBars, getAnalyser]);

  return (
    <div style={listeningVisualizer} aria-live="polite" aria-label={ariaLabel}>
      <span style={listeningDot} aria-hidden="true" />
      <span style={listeningLabel}>{label}</span>
      <canvas ref={canvasRef} style={listeningCanvas} aria-hidden="true" />
    </div>
  );
}
