"use client";

import { useActionState, useEffect, useRef } from "react";
import { setUp, type SetupState } from "@/app/access/setup/actions";
import { FormField, submitClassName } from "@/components/FormField";
import { PasswordField } from "@/components/PasswordField";
import { Turnstile } from "@/components/Turnstile";
import type { SetupProblem } from "@/lib/api";

declare global {
  interface Window {
    turnstile?: { reset(): void };
  }
}

function explain({ error, minLength }: SetupProblem): string {
  switch (error) {
    case "link":
      return "This link was already used or has expired. Ask Stone for a new one.";
    case "email":
      return "That doesn't look like an email address.";
    case "emailTaken":
      return "Another login already uses that email.";
    case "passwordTooShort":
      return `Your password needs at least ${minLength} characters.`;
    case "passwordTooLong":
      return "That password is too long.";
    case "unchecked":
      return "The security check above the button hasn't finished. Wait for it to say Success, then try again.";
    case "refused":
      return "The security check didn't accept this browser. Your link still works: open it again, or tell Stone.";
    case "tooMany":
      return "Too many tries. Wait a minute, then try again.";
  }
}

/** Sets up a login from an invite or reset link, /access/setup#invite=…, whose token never reaches a URL we request. */
export function SetupForm() {
  const token = useRef("");
  const [state, action, pending] = useActionState<SetupState, FormData>(
    (previous, form) => {
      form.set("token", token.current);
      return setUp(previous, form);
    },
    { problem: null, email: "" }
  );

  useEffect(() => {
    // The head script (accessLinkScript) has usually moved it out of the URL already.
    const found =
      window.__accessInvite ?? new URLSearchParams(window.location.hash.slice(1)).get("invite");
    if (!found) return;
    delete window.__accessInvite;
    token.current = found;
    history.replaceState(history.state, "", window.location.pathname + window.location.search);
  }, []);

  // A Turnstile token works once, so another try needs a new one.
  useEffect(() => {
    if (state.problem) window.turnstile?.reset();
  }, [state]);

  return (
    <form action={action} className="space-y-4">
      {state.problem && (
        <p role="alert" className="border-destructive text-destructive rounded-md border p-4">
          {explain(state.problem)}
        </p>
      )}
      <FormField
        id="email"
        name="email"
        label="Email"
        type="email"
        autoComplete="username"
        defaultValue={state.email}
        required
      />
      <PasswordField
        id="password"
        name="password"
        label="Choose a password"
        hint="At least 8 characters. A few words you'll remember works well."
        autoComplete="new-password"
        minLength={8}
        maxLength={128}
        required
      />
      <Turnstile />
      <button type="submit" disabled={pending} className={submitClassName}>
        {pending ? "Setting up…" : "Set up and open"}
      </button>
    </form>
  );
}
