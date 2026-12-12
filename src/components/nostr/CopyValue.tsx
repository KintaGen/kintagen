import React, { useState } from 'react';
import clsx from 'clsx';
import { ClipboardDocumentIcon, CheckIcon } from '@heroicons/react/24/outline';

/** `abcdef…uvwxyz` for long identifiers (npubs, pubkeys, CIDs, hashes). */
export const middleEllipsis = (value: string, head = 10, tail = 6): string =>
  value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;

interface CopyValueProps {
  value: string;
  /** Text shown instead of the shortened value (the full value is still copied). */
  display?: string;
  head?: number;
  tail?: number;
  label?: string;
  className?: string;
  /** Tailwind text colour for the value. */
  tone?: string;
}

/** A long identifier shown as `start…end` with a copy button. Never overflows its container. */
const CopyValue: React.FC<CopyValueProps> = ({ value, display, head = 10, tail = 6, label, className, tone = 'text-gray-300' }) => {
  const [copied, setCopied] = useState(false);
  const copy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard unavailable (insecure context) */ }
  };
  return (
    <span className={clsx('inline-flex max-w-full min-w-0 items-center gap-1.5', className)}>
      {label && <span className="flex-shrink-0 text-gray-500">{label}</span>}
      <span className={clsx('min-w-0 truncate font-mono', tone)} title={value}>{display ?? middleEllipsis(value, head, tail)}</span>
      <button
        type="button"
        onClick={copy}
        className="flex-shrink-0 rounded p-0.5 text-gray-500 hover:bg-gray-700 hover:text-white"
        title={copied ? 'Copied' : `Copy ${label ? label.replace(/:$/, '') : 'value'}`}
        aria-label={copied ? 'Copied' : 'Copy to clipboard'}
      >
        {copied ? <CheckIcon className="h-3.5 w-3.5 text-green-400" /> : <ClipboardDocumentIcon className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
};

export default CopyValue;
