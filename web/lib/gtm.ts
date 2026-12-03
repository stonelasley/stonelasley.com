import { consentStorageKey, consentVersion } from "./consent";
import { themeStorageKey } from "./theme";

// Google Tag Manager, loaded by an inline <head> script so the consent default is set before gtm.js.
// The container itself is built in the GTM web UI; docs/gtm.md lists what it expects.

export type GtmConfig = { id: string; auth?: string; preview?: string };

/**
 * Which container (and Environment) to load, or null for none. An Environment loads wherever its
 * parameters are set (Vercel Preview, a local .env.local); the bare Live container loads only in
 * production, so a stray ID can never send local traffic to Live.
 */
export function resolveGtm(env: Record<string, string | undefined>): GtmConfig | null {
  const id = env.NEXT_PUBLIC_GTM_ID;
  const auth = env.NEXT_PUBLIC_GTM_AUTH;
  const preview = env.NEXT_PUBLIC_GTM_PREVIEW;
  if (!id) return null;
  if (auth && preview) return { id, auth, preview };
  if (auth || preview) return null;
  return env.VERCEL_ENV === "production" ? { id } : null;
}

function query({ id, auth, preview }: GtmConfig) {
  const environment =
    auth && preview
      ? `&gtm_auth=${encodeURIComponent(auth)}&gtm_preview=${encodeURIComponent(preview)}&gtm_cookies_win=x`
      : "";
  return `?id=${encodeURIComponent(id)}${environment}`;
}

export const gtmScriptUrl = (config: GtmConfig) =>
  `https://www.googletagmanager.com/gtm.js${query(config)}`;

export const gtmNoscriptUrl = (config: GtmConfig) =>
  `https://www.googletagmanager.com/ns.html${query(config)}`;

/**
 * Runs inline in <head>: consent default (all denied), the stored choice if any, the theme as a user
 * property, then gtm.js. Dependency-free because it runs before any bundle loads, so it repeats
 * toConsentState's rule from lib/consent.ts; change both together. Each storage read has its own try,
 * so blocked storage still loads GTM with everything denied.
 */
export function gtmBootScript(config: GtmConfig): string {
  return `(function(){
window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}
gtag("consent","default",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",wait_for_update:500});
try{var c=JSON.parse(localStorage.getItem(${JSON.stringify(consentStorageKey)})||"null");if(c&&c.v===${consentVersion}){var s=function(g){return g===true?"granted":"denied"};gtag("consent","update",{analytics_storage:s(c.analytics),ad_storage:s(c.ads),ad_user_data:s(c.ads),ad_personalization:s(c.ads)})}}catch(_){}
var t="system";try{var v=localStorage.getItem(${JSON.stringify(themeStorageKey)});if(v==="light"||v==="dark")t=v}catch(_){}
dataLayer.push({user_theme:t});
dataLayer.push({"gtm.start":Date.now(),event:"gtm.js"});
var j=document.createElement("script");j.async=true;j.src=${JSON.stringify(gtmScriptUrl(config))};
var f=document.getElementsByTagName("script")[0];if(f&&f.parentNode){f.parentNode.insertBefore(j,f)}else{document.head.appendChild(j)}
})()`;
}

/** The container for this build. The layout is static, so this is read once, at build time. */
export const gtm = resolveGtm(process.env);
