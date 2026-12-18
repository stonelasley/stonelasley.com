// The Access cookie: an HttpOnly session value the API signed when a Client exchanged their code. The API
// checks the grant behind it on every read, so revoking a code locks the cookie out at once.
export const accessCookie = "sl_access";
export const accessCookieMaxAge = 60 * 60 * 24 * 365;

declare global {
  interface Window {
    /** An emailed link's Access Code, moved here out of the URL by accessLinkScript. */
    __accessLinkCode?: string;
  }
}

/**
 * Runs inline in <head>, before the GTM boot script and every bundle: on /access#code=…, it moves the code into
 * window.__accessLinkCode and drops the fragment, so no analytics script ever reads it from location. A window
 * property rather than sessionStorage: it lives only as long as this page and is never written anywhere.
 * AccessCodeFromLink reads it, falling back to the fragment if this didn't run.
 */
export const accessLinkScript = `(function(){try{if(location.pathname!=="/access")return;var c=new URLSearchParams(location.hash.slice(1)).get("code");if(c){window.__accessLinkCode=c;history.replaceState(history.state,"",location.pathname+location.search)}}catch(_){}})()`;
