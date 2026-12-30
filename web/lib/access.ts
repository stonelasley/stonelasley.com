// The Access cookie: an HttpOnly session value the API signed when a Client exchanged their code. The API
// checks the grant or login behind it on every read, so revoking access locks the cookie out at once.
export const accessCookie = "sl_access";
export const accessCookieMaxAge = 60 * 60 * 24 * 365;

/** The Access cookie's options. A login's session says how long it lasts; an Access Code's lasts a year. */
export function accessCookieOptions(secure: boolean, maxAge = accessCookieMaxAge) {
  return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge } as const;
}

declare global {
  interface Window {
    /** An emailed link's Access Code, moved here out of the URL by accessLinkScript. */
    __accessLinkCode?: string;
    /** An invite or reset link's token, from /access/setup#invite=…, moved here the same way. */
    __accessInvite?: string;
  }
}

/**
 * Runs inline in <head>, before the GTM boot script and every bundle: on /access#code=…, it moves the code into
 * window.__accessLinkCode (and /access/setup#invite=…'s token into window.__accessInvite) and drops the fragment, so no analytics script ever reads it from location. A window
 * property rather than sessionStorage: it lives only as long as this page and is never written anywhere.
 * AccessCodeFromLink and SetupForm read it, falling back to the fragment if this didn't run.
 */
export const accessLinkScript = `(function(){try{var p=location.pathname,s=p==="/access/setup";if(!s&&p!=="/access")return;var c=new URLSearchParams(location.hash.slice(1)).get(s?"invite":"code");if(c){window[s?"__accessInvite":"__accessLinkCode"]=c;history.replaceState(history.state,"",location.pathname+location.search)}}catch(_){}})()`;
