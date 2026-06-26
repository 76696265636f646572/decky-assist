import { FaChevronDown, FaChevronRight } from "react-icons/fa";
import { useEffect, useState, type CSSProperties } from "react";
import { shouldShowToolOutput, isCompactToolStep, toolStepDisplayLabel } from "../lib/toolLabels";
import { thoughtDisplayLabel } from "../lib/thoughtLabel";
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
  onToggleThought: (thoughtId: string) => void;
}

function isThoughtExpanded(
  item: Extract<TurnItem, { kind: "reasoning" }>,
  isLatestThought: boolean
): boolean {
  if (item.expanded === false) {
    return false;
  }
  if (item.expanded === true) {
    return true;
  }
  return isLatestThought;
}

export function TurnActivity({
  items,
  expanded,
  isStreaming,
  showReasoning,
  onToggle,
  onToggleThought,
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
  const latestThoughtId = reasoningItems[reasoningItems.length - 1]?.id;
  const hasActiveThought = Boolean(
    isStreaming &&
      latestThoughtId &&
      reasoningItems.some((item) => item.id === latestThoughtId && !item.endedAt)
  );
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!hasActiveThought) {
      return;
    }
    setNow(Date.now());
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [hasActiveThought]);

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
              const isLatestThought = item.id === latestThoughtId;
              const thoughtExpanded = isThoughtExpanded(item, isLatestThought);
              const label = thoughtDisplayLabel(item, {
                isLatestThought,
                isStreaming,
                now,
              });
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    onClick={() => onToggleThought(item.id)}
                    style={{
                      ...sectionHeader,
                      marginBottom: thoughtExpanded ? "4px" : "8px",
                      opacity: 0.65,
                      border: "none",
                      background: "transparent",
                      color: "inherit",
                      padding: 0,
                      cursor: "pointer",
                      width: "100%",
                      textAlign: "left",
                    }}
                    aria-expanded={thoughtExpanded}
                  >
                    {thoughtExpanded ? <FaChevronDown size={10} /> : <FaChevronRight size={10} />}
                    <span>{label}</span>
                  </button>
                  {thoughtExpanded ? <div style={thoughtBody}>{item.text}</div> : null}
                </div>
              );
            }

            const running = item.step.status === "running";
            const displayLabel = toolStepDisplayLabel(item.step);
            const showOutput = shouldShowToolOutput(item.step) && item.step.output;
            return (
              <div key={item.step.id} style={toolRow}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "10px",
                    marginBottom: showOutput ? "4px" : 0,
                  }}
                >
                  <span style={running && isStreaming ? activeLabel : undefined}>
                    {displayLabel}
                  </span>
                  {isCompactToolStep(item.step) ? null : (
                    <span style={{ opacity: 0.65 }}>
                      {running ? "Running" : item.step.isError ? "Failed" : "Done"}
                    </span>
                  )}
                </div>
                {showOutput ? (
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
