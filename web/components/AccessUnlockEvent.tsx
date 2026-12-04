"use client";

import { useEffect } from "react";
import { trackAccessUnlock } from "@/lib/analytics";

/** access_unlock for the /access page's outcome. Takes the result only, never who unlocked. */
export function AccessUnlockEvent({ result }: { result: "success" | "failure" }) {
  useEffect(() => trackAccessUnlock(result), [result]);
  return null;
}
