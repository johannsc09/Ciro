"use client";

import React from "react";

/**
 * Renderiza texto com formatação limpa (negrito, itálico, código inline e listas),
 * removendo símbolos crus como #, ##, ### e --- para manter a leitura limpa e direta.
 */
function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ink-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="break-all rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--accent)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return (
        <em key={idx} className="italic text-[var(--ink-secondary)]">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export function CleanMessageText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let orderedItems: string[] = [];

  const flushLists = (keyPrefix: string) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul
          key={`${keyPrefix}-ul`}
          className="my-1.5 list-disc space-y-1 pl-4 text-[var(--ink-primary)] marker:text-[var(--accent)]"
        >
          {listItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      listItems = [];
    }
    if (orderedItems.length > 0) {
      blocks.push(
        <ol
          key={`${keyPrefix}-ol`}
          className="my-1.5 list-decimal space-y-1 pl-5 text-[var(--ink-primary)] marker:text-[var(--accent)]"
        >
          {orderedItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      orderedItems = [];
    }
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();

    if (!line || /^-{3,}$/.test(line) || /^\*{3,}$/.test(line)) {
      flushLists(`b-${index}`);
      return;
    }

    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushLists(`h-${index}`);
      blocks.push(
        <p
          key={`h-${index}`}
          className="mt-2 mb-1 font-semibold text-[var(--ink-primary)]"
        >
          {renderInline(headingMatch[1])}
        </p>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (orderedItems.length > 0) flushLists(`bo-${index}`);
      listItems.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (listItems.length > 0) flushLists(`ob-${index}`);
      orderedItems.push(orderedMatch[1]);
      return;
    }

    flushLists(`p-${index}`);
    blocks.push(
      <p key={`p-${index}`} className="leading-relaxed">
        {renderInline(line)}
      </p>
    );
  });

  flushLists("end");

  return (
    <div className="min-w-0 space-y-1.5 break-words [overflow-wrap:anywhere]">
      {blocks}
    </div>
  );
}
