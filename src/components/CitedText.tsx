"use client";

import React from "react";

interface CitedTextProps {
  text: string;
  onCitationClick: (citationId: string) => void;
}

export function CitedText({ text, onCitationClick }: CitedTextProps) {
  const parts = text.split(/(\[S\d+\])/g);
  return (
    <>
      {parts.map((part, idx) => {
        const match = part.match(/^\[(S\d+)\]$/);
        if (match) {
          const cid = match[1];
          return (
            <button
              key={`${cid}-${idx}`}
              type="button"
              onClick={() => onCitationClick(cid)}
              className="mx-0.5 inline-flex items-center rounded-[3px] border border-rule-strong bg-well px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink transition hover:border-brand hover:bg-brand-soft hover:text-brand"
              title={`Inspect evidence source ${cid}`}
            >
              [{cid}]
            </button>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
}
