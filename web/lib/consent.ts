// The visitor's consent choice for Google Tag Manager. Nothing is stored until they choose; until then
// everything stays denied. The version lets a change to the categories ask again.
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

/** "Allow" counts the visit; there are no ads, so it never grants them. */
export const allowChoice: ConsentChoice = { analytics: true, ads: false };
export const declineChoice: ConsentChoice = { analytics: false, ads: false };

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

/** The consent mode signals for a choice. gtmBootScript repeats this rule; change both together. */
export function toConsentState(choice: ConsentChoice | null): ConsentState {
  const signal = (granted: boolean | undefined): Signal => (granted ? "granted" : "denied");
  return {
    analytics_storage: signal(choice?.analytics),
    ad_storage: signal(choice?.ads),
    ad_user_data: signal(choice?.ads),
    ad_personalization: signal(choice?.ads),
  };
}
