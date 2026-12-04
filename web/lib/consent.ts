// The visitor's consent choice for Google Tag Manager. Analytics is on until they opt out through
// "Privacy choices"; ads are always off unless turned on. The version lets a change to the categories reset it.
export const consentStorageKey = "consent";
export const consentVersion = 1;

export type ConsentChoice = { analytics: boolean; ads: boolean };

type Signal = "granted" | "denied";
export type ConsentState = {
  analytics_storage: Signal;
  ad_storage: Signal;
  ad_user_data: Signal;
  ad_personalization: Signal;
};

/** Counts the visit; there are no ads, so it never grants them. Also what applies when nothing is stored. */
export const allowChoice: ConsentChoice = { analytics: true, ads: false };

export function readConsent(): ConsentChoice | null {
  try {
    const stored = JSON.parse(localStorage.getItem(consentStorageKey) ?? "null");
    if (stored?.v !== consentVersion) return null;
    return { analytics: stored.analytics === true, ads: stored.ads === true };
  } catch {
    return null;
  }
}

export function saveConsent(choice: ConsentChoice) {
  try {
    localStorage.setItem(
      consentStorageKey,
      JSON.stringify({ v: consentVersion, analytics: choice.analytics, ads: choice.ads })
    );
  } catch {
    // Not persisted; the choice still applies to this page.
  }
}

/**
 * The consent mode signals for a choice, or for no choice (allowChoice). gtmBootScript repeats this rule;
 * change both together.
 */
export function toConsentState(choice: ConsentChoice | null): ConsentState {
  const { analytics, ads } = choice ?? allowChoice;
  const signal = (granted: boolean): Signal => (granted ? "granted" : "denied");
  return {
    analytics_storage: signal(analytics),
    ad_storage: signal(ads),
    ad_user_data: signal(ads),
    ad_personalization: signal(ads),
  };
}
