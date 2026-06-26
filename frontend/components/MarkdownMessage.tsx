import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import type { MouseEvent, ReactNode } from "react";
import { openExternalUrl } from "../lib/openExternalUrl";

function MarkdownLink({
  href,
  children,
}: {
  href?: string;
  children?: ReactNode;
}) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (href) {
      openExternalUrl(href);
    }
  };

  return (
    <a
      href={href}
      onClick={handleClick}
      style={{ color: "#8ec8ff", textDecoration: "underline", cursor: "pointer" }}
    >
      {children}
    </a>
  );
}

const markdownComponents: Components = {
  p: ({ children }) => <p style={{ margin: "0.35em 0" }}>{children}</p>,
  ul: ({ children }) => (
    <ul style={{ margin: "0.35em 0", paddingLeft: "1.2em" }}>{children}</ul>
  ),
  ol: ({ children }) => (
    <ol style={{ margin: "0.35em 0", paddingLeft: "1.2em" }}>{children}</ol>
  ),
  li: ({ children }) => <li style={{ margin: "0.15em 0" }}>{children}</li>,
  strong: ({ children }) => <strong style={{ fontWeight: 600 }}>{children}</strong>,
  em: ({ children }) => <em>{children}</em>,
  h1: ({ children }) => <h1 style={{ margin: "0.5em 0 0.25em", fontSize: "1.1em" }}>{children}</h1>,
  h2: ({ children }) => <h2 style={{ margin: "0.5em 0 0.25em", fontSize: "1.05em" }}>{children}</h2>,
  h3: ({ children }) => <h3 style={{ margin: "0.45em 0 0.2em", fontSize: "1em" }}>{children}</h3>,
  code: ({ className, children }) => {
    const isBlock = Boolean(className);
    if (isBlock) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code
        style={{
          background: "rgba(255, 255, 255, 0.08)",
          borderRadius: "4px",
          padding: "0.1em 0.35em",
          fontFamily: "monospace",
          fontSize: "0.92em",
        }}
      >
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre
      style={{
        margin: "0.45em 0",
        padding: "0.6em",
        borderRadius: "6px",
        background: "rgba(255, 255, 255, 0.06)",
        overflowX: "auto",
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        fontFamily: "monospace",
        fontSize: "0.9em",
      }}
    >
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote
      style={{
        margin: "0.45em 0",
        paddingLeft: "0.75em",
        borderLeft: "3px solid rgba(255, 255, 255, 0.25)",
        opacity: 0.95,
      }}
    >
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => <MarkdownLink href={href}>{children}</MarkdownLink>,
};

interface MarkdownMessageProps {
  content: string;
}

export function MarkdownMessage({ content }: MarkdownMessageProps) {
  return (
    <div style={{ lineHeight: 1.45, wordBreak: "break-word", overflowWrap: "anywhere", maxWidth: "100%", minWidth: 0 }}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
