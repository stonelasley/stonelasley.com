import Script from "next/script";

/** Cloudflare Turnstile's widget, which adds `cf-turnstile-response` to its form. Nothing without a site key. */
export function Turnstile({ callback }: { callback?: string }) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!siteKey) return null;
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js"
        strategy="afterInteractive"
      />
      <div className="cf-turnstile" data-sitekey={siteKey} data-callback={callback} />
    </>
  );
}
