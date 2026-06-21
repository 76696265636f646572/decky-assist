import { FaChevronDown, FaChevronRight } from "react-icons/fa";
import type { CSSProperties } from "react";
import type { ToolCallStep } from "../types";

const activityHeader: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  fontSize: "0.82em",
  opacity: 0.86,
  userSelect: "none",
  marginBottom: "6px",
};

const activityBody: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "6px",
  marginBottom: "8px",
};

const activityRow: CSSProperties = {
  padding: "8px 10px",
  borderRadius: "8px",
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  fontSize: "0.88em",
  lineHeight: 1.35,
};

const activeLabel: CSSProperties = {
  color: "#d9f7ff",
  textShadow: "0 0 8px rgba(26, 159, 255, 0.75), 0 0 18px rgba(26, 159, 255, 0.35)",
  animation: "deckyAssistSearchGlow 1.6s ease-in-out infinite",
};

interface ToolActivityBlockProps {
  toolCalls: ToolCallStep[];
  expanded: boolean;
  isStreaming: boolean;
  onToggle: () => void;
}

function formatToolName(name: string): string {
  return name.replace(/_/g, " ");
}

export function ToolActivityBlock({
  toolCalls,
  expanded,
  isStreaming,
  onToggle,
}: ToolActivityBlockProps) {
  if (!toolCalls.length) {
    return null;
  }

  const activeTool = [...toolCalls].reverse().find((toolCall) => toolCall.status === "running");
  const latestTool = activeTool ?? toolCalls[toolCalls.length - 1];
  const isActive = Boolean(activeTool) && isStreaming;

  return (
    <div>
      <style>
        {`@keyframes deckyAssistSearchGlow {
          0%, 100% { opacity: 0.78; filter: brightness(0.95); }
          50% { opacity: 1; filter: brightness(1.25); }
        }`}
      </style>
      <button
        type="button"
        onClick={onToggle}
        style={{
          ...activityHeader,
          border: "none",
          background: "transparent",
          color: "inherit",
          padding: 0,
          cursor: "pointer",
        }}
        aria-expanded={expanded}
      >
        {expanded ? <FaChevronDown size={10} /> : <FaChevronRight size={10} />}
        <span>Tool activity</span>
        <span style={isActive ? activeLabel : undefined}>{latestTool.label}</span>
      </button>
      {expanded ? (
        <div style={activityBody}>
          {toolCalls.map((toolCall) => {
            const running = toolCall.status === "running";
            return (
              <div key={toolCall.id} style={activityRow}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "10px",
                    marginBottom: toolCall.output ? "4px" : 0,
                  }}
                >
                  <span style={running && isStreaming ? activeLabel : undefined}>{toolCall.label}</span>
                  <span style={{ opacity: 0.65 }}>
                    {running ? "Running" : toolCall.isError ? "Failed" : "Done"}
                  </span>
                </div>
                {toolCall.output ? (
                  <div style={{ opacity: 0.75, whiteSpace: "pre-wrap" }}>{toolCall.output}</div>
                ) : (
                  <div style={{ opacity: 0.55 }}>{formatToolName(toolCall.name)}</div>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
