export type OutboundLink = { url: string; domain: string; text: string; location: string };

/**
 * An outbound_click's details, or null when the link stays on the site. Outbound means http(s) to any
 * other hostname, subdomains included; mailto: and tel: aren't counted. Location comes from the
 * nearest data-analytics-location (post_body, social_nav, instagram_feed).
 */
export function outboundLink(anchor: HTMLAnchorElement, siteHost: string): OutboundLink | null {
  let url: URL;
  try {
    url = new URL(anchor.href, location.href);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.hostname === siteHost) return null;

  const text =
    anchor.textContent?.trim() ||
    anchor.getAttribute("aria-label") ||
    anchor.querySelector("img")?.getAttribute("alt") ||
    "";
  const marked = anchor.closest<HTMLElement>("[data-analytics-location]");
  return {
    url: url.href,
    domain: url.hostname,
    text: text.slice(0, 100),
    location: marked?.dataset.analyticsLocation ?? "other",
  };
}
