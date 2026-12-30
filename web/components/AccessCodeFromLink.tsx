"use client";

import { useEffect } from "react";

/** The Turnstile widget's data-callback: the global it calls by name once its challenge is solved. */
export const turnstileCallback = "onAccessTurnstile";

declare global {
  interface Window {
    [turnstileCallback]?: () => void;
  }
}

/**
 * Unlocks from an emailed link, /access#code=…, so nobody types the code. The head script (accessLinkScript) has
 * usually moved the code out of the URL already; if it didn't run, the fragment is read and dropped here. It fills
 * the form's input and submits the form as if typed. With Turnstile it waits for the widget's token: already there,
 * or the callback when the challenge (interactive or not) is solved.
 */
export function AccessCodeFromLink({
  inputId,
  turnstile,
}: {
  inputId: string;
  turnstile: boolean;
}) {
  useEffect(() => {
    const code =
      window.__accessLinkCode ?? new URLSearchParams(window.location.hash.slice(1)).get("code");
    delete window.__accessLinkCode;
    if (!code) return;
    history.replaceState(history.state, "", window.location.pathname + window.location.search);

    const input = document.getElementById(inputId);
    if (!(input instanceof HTMLInputElement) || !input.form) return;
    const form = input.form;
    // The form sits in a closed <details>; open it in case Turnstile needs the reader.
    form.closest("details")?.setAttribute("open", "");
    input.value = code;

    let submitted = false;
    const submit = () => {
      if (submitted) return;
      submitted = true;
      form.requestSubmit();
    };
    const token = form.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]');
    if (!turnstile || token?.value) submit();
    // Left in place on unmount: the code is gone, so a remount (Strict Mode) won't set it again.
    else window[turnstileCallback] = submit;
  }, [inputId, turnstile]);

  return null;
}
