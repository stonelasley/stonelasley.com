// The Access cookie: an HttpOnly session value the API signed when a Client signed in. The API
// checks the login behind it on every read, so revoking access locks the cookie out at once.
export const accessCookie = "sl_access";

/** The Access cookie's options. The session says how long it lasts. */
export function accessCookieOptions(secure: boolean, maxAge: number) {
  return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge } as const;
}

declare global {
  interface Window {
    /** An invite or reset link's token, moved here out of the URL by accessLinkScript. */
    __accessInvite?: string;
  }
}

/**
 * Runs inline in <head>, before the GTM boot script and every bundle: on /access/setup#invite=…, it moves the token
 * into window.__accessInvite and drops the fragment, so no analytics script ever reads it from location. A window
 * property rather than sessionStorage: it lives only as long as this page and is never written anywhere.
 * SetupForm reads it, falling back to the fragment if this didn't run.
 */
export const accessLinkScript = `(function(){try{if(location.pathname!=="/access/setup")return;var t=new URLSearchParams(location.hash.slice(1)).get("invite");if(t){window.__accessInvite=t;history.replaceState(history.state,"",location.pathname+location.search)}}catch(_){}})()`;
