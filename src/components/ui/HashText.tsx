// A long identifier (SHA-256 hash, IPFS CID, Flow address or transaction id, public key...) that
// never pushes the page wider than the screen. Monospace; shortened in the middle on small screens
// (tap the value to see it whole), whole and wrapped on wider ones; the full value is in the tooltip
// and a button copies it.
import React, { useEffect, useRef, useState } from 'react';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';

type Breakpoint = 'sm' | 'md' | 'lg' | 'xl' | 'never';

/** Literal class names, so Tailwind keeps them: [short form, full form]. */
const SHOW_CLASSES: Record<Breakpoint, [string, string]> = {
  sm: ['sm:hidden', 'hidden sm:inline'],
  md: ['md:hidden', 'hidden md:inline'],
  lg: ['lg:hidden', 'hidden lg:inline'],
  xl: ['xl:hidden', 'hidden xl:inline'],
  never: ['', 'hidden'],
};

export interface HashTextProps {
  value: string | null | undefined;
  /** Shown instead when there is no value. */
  fallback?: React.ReactNode;
  /** Characters kept at the start and end of the shortened form. */
  head?: number;
  tail?: number;
  /** Screen width from which the whole value is shown ('never': always shortened until tapped). */
  fullFrom?: Breakpoint;
  /** Makes the value a link (opens in a new tab unless `internal`). */
  href?: string;
  internal?: boolean;
  /** Show the copy button (default true). */
  copyable?: boolean;
  /** What the value is, for the copy button's label ("Copy transaction id"). */
  label?: string;
  className?: string;
  /** Classes of the value itself (colour, size). */
  textClassName?: string;
}

/** `abcdef12…7890ab`; the whole value when it is short enough. */
export function middleEllipsis(value: string, head = 8, tail = 6): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/** Copies text, falling back to a hidden textarea where the Clipboard API is missing (http, old browsers). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** A small copy button with "copied" feedback. */
export const CopyButton: React.FC<{ value: string; label?: string; className?: string }> = ({
  value,
  label = 'value',
  className = '',
}) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyText(value);
    setState(ok ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 1600);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      title={state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : `Copy ${label}`}
      aria-label={`Copy ${label}`}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-700 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${className}`}
    >
      {state === 'copied' ? (
        <CheckIcon className="h-4 w-4 text-green-400" aria-hidden="true" />
      ) : (
        <ClipboardDocumentIcon className={`h-4 w-4 ${state === 'failed' ? 'text-red-400' : ''}`} aria-hidden="true" />
      )}
      <span className="sr-only" aria-live="polite">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : ''}
      </span>
    </button>
  );
};

export const HashText: React.FC<HashTextProps> = ({
  value,
  fallback = 'N/A',
  head = 8,
  tail = 6,
  fullFrom = 'sm',
  href,
  internal = false,
  copyable = true,
  label = 'value',
  className = '',
  textClassName = 'text-cyan-300',
}) => {
  const [expanded, setExpanded] = useState(false);
  if (!value) return <span className={`text-gray-500 ${className}`}>{fallback}</span>;

  const short = middleEllipsis(value, head, tail);
  const shortened = short !== value;
  const [shortClass, fullClass] = SHOW_CLASSES[fullFrom];

  const text =
    !shortened || expanded ? (
      <span className="break-all">{value}</span>
    ) : (
      <>
        <span className={shortClass}>{short}</span>
        <span className={`${fullClass} break-all`}>{value}</span>
      </>
    );

  const valueClasses = `min-w-0 font-mono ${textClassName}`;
  const body = href ? (
    <a
      href={href}
      {...(internal ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
      className={`${valueClasses} hover:underline`}
      title={value}
    >
      {text}
    </a>
  ) : shortened ? (
    <button
      type="button"
      onClick={() => setExpanded((v) => !v)}
      className={`${valueClasses} cursor-pointer text-left`}
      title={expanded ? value : `${value} (tap to show in full)`}
      aria-label={`${label}: ${value}`}
      aria-expanded={expanded}
    >
      {text}
    </button>
  ) : (
    <span className={valueClasses} title={value}>
      {text}
    </span>
  );

  return (
    <span className={`inline-flex min-w-0 max-w-full items-start gap-1 align-middle ${className}`}>
      {body}
      {copyable && <CopyButton value={value} label={label} className="-my-0.5" />}
    </span>
  );
};

export default HashText;
