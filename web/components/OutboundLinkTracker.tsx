"use client";

import { useEffect } from "react";
import { trackOutboundClick } from "@/lib/analytics";
import { outboundLink } from "@/lib/outbound";

/** One document-level listener for outbound_click, so no link component needs to know about it. */
export function OutboundLinkTracker() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const link = outboundLink(anchor, location.hostname);
      if (link) trackOutboundClick(link);
    };
    // Capture phase, so it runs before any handler that navigates away.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
