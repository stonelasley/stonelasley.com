"use client";

import { useEffect, useRef, useState } from "react";
import { updateConsent } from "@/lib/analytics";
import { allowChoice, readConsent, saveConsent, type ConsentChoice } from "@/lib/consent";

/** Dispatched on window by the footer's "Privacy choices" button to open the card. */
export const openConsentEvent = "consent:open";

const button =
  "border-border hover:bg-accent text-small h-9 rounded-md border px-3 font-medium transition-colors";

/**
 * Privacy choices: a small card in the corner, opened only from the footer. Analytics is on by default
 * (the boot script's consent default), so there's no first-visit prompt; this is where a visitor opts
 * out. Not modal: it never traps focus or covers the page.
 */
export function ConsentCard() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ConsentChoice>(allowChoice);
  const returnFocus = useRef<Element | null>(null);

  useEffect(() => {
    const onOpen = () => {
      returnFocus.current = document.activeElement;
      setDraft(readConsent() ?? allowChoice);
      setOpen(true);
    };
    window.addEventListener(openConsentEvent, onOpen);
    return () => window.removeEventListener(openConsentEvent, onOpen);
  }, []);

  const close = () => {
    setOpen(false);
    if (returnFocus.current instanceof HTMLElement) returnFocus.current.focus();
  };

  const save = () => {
    saveConsent(draft);
    updateConsent(draft);
    close();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Privacy choices"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
      className="border-border bg-background fixed right-4 bottom-4 z-50 w-[calc(100%-2rem)] max-w-xs rounded-md border p-4 shadow-lg print:hidden"
    >
      <p className="text-small mb-3">Google Analytics counts visits here.</p>
      <div className="space-y-3">
        <Toggle
          label="Analytics"
          hint="Counts which pages get read."
          checked={draft.analytics}
          onChange={(analytics) => setDraft({ ...draft, analytics })}
        />
        <Toggle
          label="Ads"
          hint="There are no ads here; this stays off unless you turn it on."
          checked={draft.ads}
          onChange={(ads) => setDraft({ ...draft, ads })}
        />
        <button type="button" className={button} onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <span className="text-small font-medium">{label}</span>
        <p className="text-muted-foreground text-small">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-foreground" : "bg-muted border-border border"}`}
      >
        <span
          className={`bg-background absolute top-0.5 left-0.5 h-4 w-4 rounded-full shadow transition-transform ${checked ? "translate-x-4" : ""}`}
        />
      </button>
    </div>
  );
}
