"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { indexHref, readIndexQuery } from "@/lib/index-query";

interface BackToIndexLinkProps {
  area: string;
  className?: string;
  children: ReactNode;
}

// sessionStorage only changes through the index page, never while a Post is open, so there is nothing to watch.
const subscribe = () => () => {};

/**
 * The link from a Post back to its area's index. For Watches it returns to the filters the visitor last had.
 * The server can't see sessionStorage, so it renders the plain index and this catches up on hydration.
 */
export function BackToIndexLink({ area, className, children }: BackToIndexLinkProps) {
  const query = useSyncExternalStore(
    subscribe,
    () => (area === "watches" ? readIndexQuery() : ""),
    () => ""
  );

  return (
    <Link href={indexHref(`/${area}`, query)} className={className}>
      {children}
    </Link>
  );
}
