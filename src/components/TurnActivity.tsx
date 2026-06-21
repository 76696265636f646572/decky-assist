import { FaChevronDown, FaChevronRight } from "react-icons/fa";
import type { CSSProperties } from "react";
import type { TurnItem } from "../types";

const sectionHeader: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  fontSize: "0.82em",
  opacity: 0.75,
  userSelect: "none",
  marginBottom: "6px",
};

const thoughtBody: CSSProperties = {
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
  fontSize: "0.9em",
  opacity: 0.8,
  lineHeight: 1.4,
  padding: "8px 10px",
  borderRadius: "8px",
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  marginBottom: "8px",
};

const toolRow: CSSProperties = {
  padding: "8px 10px",
  borderRadius: "8px",
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  fontSize: "0.88em",
  lineHeight: 1.35,
  marginBottom: "8px",
};

const activeLabel: CSSProperties = {
  color: "#d9f7ff",
  textShadow: "0 0 8px rgba(26, 159, 255, 0.75), 0 0 18px rgba(26, 159, 255, 0.35)",
  animation: "deckyAssistSearchGlow 1.6s ease-in-out infinite",
};

interface TurnActivityProps {
  items: TurnItem[];
  expanded: boolean;
  isStreaming: boolean;
  showReasoning: boolean;
  onToggle: () => void;
}

function thoughtLabel(index: number, total: number): string {
  if (total <= 1) {
    return "Thinking";
  }
  return `Thinking ${index + 1}`;
}

export function TurnActivity({
  items,
  expanded,
  isStreaming,
  showReasoning,
  onToggle,
}: TurnActivityProps) {
  const reasoningItems = items.filter(
    (item): item is Extract<TurnItem, { kind: "reasoning" }> =>
      item.kind === "reasoning" && item.text.trim().length > 0
  );
  const toolItems = items.filter(
    (item): item is Extract<TurnItem, { kind: "tool" }> => item.kind === "tool"
  );

  if (!showReasoning || (!reasoningItems.length && !toolItems.length)) {
    return null;
  }

  const showDetails = expanded || isStreaming;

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
        onClick={!isStreaming ? onToggle : undefined}
        style={{
          ...sectionHeader,
          border: "none",
          background: "transparent",
          color: "inherit",
          padding: 0,
          cursor: isStreaming ? "default" : "pointer",
        }}
        aria-expanded={showDetails}
        disabled={isStreaming}
      >
        {showDetails ? <FaChevronDown size={10} /> : <FaChevronRight size={10} />}
        <span>Activity</span>
        {!showDetails && reasoningItems.length > 1 ? (
          <span style={{ opacity: 0.7 }}>{reasoningItems.length} thoughts</span>
        ) : null}
      </button>
      {showDetails ? (
        <div>
          {items.map((item) => {
            if (item.kind === "reasoning") {
              if (!item.text.trim()) {
                return null;
              }
              const thoughtIndex = reasoningItems.findIndex((entry) => entry.id === item.id);
              return (
                <div key={item.id}>
                  <div style={{ ...sectionHeader, marginBottom: "4px", opacity: 0.65 }}>
                    {thoughtLabel(thoughtIndex, reasoningItems.length)}
                  </div>
                  <div style={thoughtBody}>{item.text}</div>
                </div>
              );
            }

            const running = item.step.status === "running";
            return (
              <div key={item.step.id} style={toolRow}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "10px",
                    marginBottom: item.step.output ? "4px" : 0,
                  }}
                >
                  <span style={running && isStreaming ? activeLabel : undefined}>
                    {item.step.label}
                  </span>
                  <span style={{ opacity: 0.65 }}>
                    {running ? "Running" : item.step.isError ? "Failed" : "Done"}
                  </span>
                </div>
                {item.step.output ? (
                  <div style={{ opacity: 0.75, whiteSpace: "pre-wrap" }}>{item.step.output}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
