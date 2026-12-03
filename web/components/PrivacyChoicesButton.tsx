"use client";

import { openConsentEvent } from "./ConsentCard";

/** Reopens the consent card, so a visitor can change their choice. */
export function PrivacyChoicesButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(openConsentEvent))}
      className="text-muted-foreground hover:text-foreground text-small underline transition-colors"
    >
      Privacy choices
    </button>
  );
}
