// Apple keyboards have ⌘; everything else uses Ctrl. iPadOS Safari reports "MacIntel", which this covers too.
const apple = /Mac|iPhone|iPad|iPod/i;

type PlatformHints = { userAgentData?: { platform: string }; platform: string; userAgent: string };

/** Whether the shortcut key is ⌘, from the most specific hint the browser gives (userAgentData is Chromium-only). */
export function isApplePlatform(hints: PlatformHints): boolean {
  return apple.test(hints.userAgentData?.platform || hints.platform || hints.userAgent);
}

/**
 * Runs inline in <head>, before first paint, and marks <html> with data-apple so CSS shows ⌘K or Ctrl K from the
 * start: the header is above the fold, so swapping the label after hydration would shift it. It repeats
 * isApplePlatform's rule because it runs before any bundle loads; change both together.
 */
export const platformScript = `(function(){try{var n=navigator;if(${apple}.test(n.userAgentData&&n.userAgentData.platform||n.platform||n.userAgent))document.documentElement.setAttribute("data-apple","")}catch(_){}})()`;
