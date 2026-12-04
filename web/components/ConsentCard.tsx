"use client";

import { useEffect, useRef, useState } from "react";
import { updateConsent } from "@/lib/analytics";
import {
  allowChoice,
  declineChoice,
  readConsent,
  saveConsent,
  type ConsentChoice,
} from "@/lib/consent";

/** Dispatched on window by the footer's "Privacy choices" button to reopen the card. */
export const openConsentEvent = "consent:open";

const button =
  "border-border hover:bg-accent text-small h-9 rounded-md border px-3 font-medium transition-colors";

/**
 * The consent prompt: a small card in the corner that asks once. Until a visitor chooses, the boot
 * script's default keeps everything denied. Not modal: it never traps focus or covers the page.
 */
export function ConsentCard() {
  // Hidden on the server and first paint; the stored choice decides after mount, so returning
  // visitors never see it flash.
  const [open, setOpen] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [details, setDetails] = useState(false);
  const [draft, setDraft] = useState<ConsentChoice>(declineChoice);
  const returnFocus = useRef<Element | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    if (readConsent() === null) setOpen(true);
    const onOpen = () => {
      returnFocus.current = document.activeElement;
      setDraft(readConsent() ?? declineChoice);
      setDetails(true);
      setReopened(true);
      setOpen(true);
    };
    window.addEventListener(openConsentEvent, onOpen);
    return () => window.removeEventListener(openConsentEvent, onOpen);
  }, []);

  const close = () => {
    setOpen(false);
    setDetails(false);
    if (reopened && returnFocus.current instanceof HTMLElement) returnFocus.current.focus();
    setReopened(false);
  };

  const choose = (choice: ConsentChoice) => {
    saveConsent(choice);
    updateConsent(choice);
    close();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Privacy choices"
      onKeyDown={(event) => {
        // A first visit needs an answer; Escape only backs out of a reopened card.
        if (event.key === "Escape" && reopened) close();
      }}
      className="border-border bg-background fixed right-4 bottom-4 z-50 w-[calc(100%-2rem)] max-w-xs rounded-md border p-4 shadow-lg print:hidden"
    >
      <p className="text-small mb-3">Okay to count your visit in Google Analytics?</p>

      {details ? (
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
          <button type="button" className={button} onClick={() => choose(draft)}>
            Save
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={button} onClick={() => choose(allowChoice)}>
            Allow
          </button>
          <button type="button" className={button} onClick={() => choose(declineChoice)}>
            Decline
          </button>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground text-small underline"
            onClick={() => {
              setDraft(declineChoice);
              setDetails(true);
            }}
          >
            Details
          </button>
        </div>
      )}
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
