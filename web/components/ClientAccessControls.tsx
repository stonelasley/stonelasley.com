"use client";

import { useState, useTransition } from "react";
import { invite, revoke } from "@/app/clients/actions";
import { submitClassName } from "@/components/FormField";

interface ClientAccessControlsProps {
  clientId: string;
  name: string;
  canRevoke: boolean;
}

/** Creates a Client's invite link, and ends their access after a second click. */
export function ClientAccessControls({ clientId, name, canRevoke }: ClientAccessControlsProps) {
  const [pending, startTransition] = useTransition();
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const create = () =>
    startTransition(async () => {
      setLink(await invite(clientId));
      setCopied(false);
    });

  const end = () =>
    startTransition(async () => {
      await revoke(clientId);
      setLink(null);
      setConfirming(false);
    });

  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={create} disabled={pending} className={submitClassName}>
          Create invite link<span className="sr-only"> for {name}</span>
        </button>
        {canRevoke &&
          (confirming ? (
            <>
              <button
                type="button"
                onClick={end}
                disabled={pending}
                className="text-small font-semibold underline"
              >
                Yes, end {name}&apos;s access
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="text-small underline"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="text-small underline"
            >
              Revoke access<span className="sr-only"> for {name}</span>
            </button>
          ))}
      </div>
      {link && (
        <div role="status" className="border-border bg-card space-y-2 rounded-md border p-4">
          <p className="text-small">
            Send {name} this link. It works once, for 7 days, and won&apos;t be shown again.
          </p>
          <div className="flex gap-2">
            <input
              readOnly
              value={link}
              aria-label={`Invite link for ${name}`}
              onFocus={(event) => event.target.select()}
              className="border-border bg-background text-small min-w-0 flex-1 rounded-md border px-3 py-2 font-mono"
            />
            <button type="button" onClick={copy} className={submitClassName}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
