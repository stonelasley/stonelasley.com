"use client";

import { useEffect, useRef } from "react";
import { trackPostRead, trackPostView, trackReadProgress, type PostRef } from "@/lib/analytics";

const thresholds = [25, 50, 75, 100] as const;

/**
 * post_view on mount, then read depth: four invisible sentinels at 25/50/75/100% of the Post body
 * (the wrapper in PostView is `relative`). Each fires once, lower ones first; reaching the end is
 * post_read.
 * PostView keys this by slug, so client-side navigation to another Post starts over.
 */
export function PostAnalytics({ post }: { post: PostRef }) {
  const sentinels = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    trackPostView(post);
    const fired = new Set<number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const percent = Number((entry.target as HTMLElement).dataset.readPercent) as
          | 25
          | 50
          | 75
          | 100;
        observer.unobserve(entry.target);
        // A jump (End, an #anchor, scroll restoration) skips sentinels the observer never saw, so
        // reaching one also counts every lower threshold, in order.
        for (const threshold of thresholds) {
          if (threshold > percent) break;
          if (fired.has(threshold)) continue;
          fired.add(threshold);
          trackReadProgress(post, threshold);
          if (threshold === 100) trackPostRead(post);
        }
      }
    });
    sentinels.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per Post; the key remounts it for the next one
  }, []);

  return thresholds.map((percent, index) => (
    <div
      key={percent}
      ref={(el) => {
        sentinels.current[index] = el;
      }}
      aria-hidden="true"
      data-read-percent={percent}
      className="pointer-events-none absolute left-0 h-px w-px"
      style={{ top: `calc(${percent}% - 1px)` }}
    />
  ));
}
