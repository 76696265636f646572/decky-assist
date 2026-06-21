import { FaChevronDown, FaChevronRight } from "react-icons/fa";
import type { CSSProperties } from "react";

const reasoningHeader: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  fontSize: "0.82em",
  opacity: 0.75,
  userSelect: "none",
  marginBottom: "6px",
};

const reasoningBody: CSSProperties = {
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

interface ReasoningBlockProps {
  reasoning: string;
  expanded: boolean;
  isStreaming: boolean;
  showReasoning: boolean;
  onToggle: () => void;
}

export function ReasoningBlock({
  reasoning,
  expanded,
  isStreaming,
  showReasoning,
  onToggle,
}: ReasoningBlockProps) {
  if (!showReasoning || !reasoning.trim()) {
    return null;
  }

  return (
    <div>
      <button
        type="button"
        onClick={!isStreaming ? onToggle : undefined}
        style={{
          ...reasoningHeader,
          border: "none",
          background: "transparent",
          color: "inherit",
          padding: 0,
          cursor: isStreaming ? "default" : "pointer",
        }}
        aria-expanded={expanded}
        disabled={isStreaming}
      >
        {expanded ? <FaChevronDown size={10} /> : <FaChevronRight size={10} />}
        <span>Thinking</span>
      </button>
      {expanded ? <div style={reasoningBody}>{reasoning}</div> : null}
    </div>
  );
}
