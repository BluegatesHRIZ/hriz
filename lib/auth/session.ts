/**
 * Ending a session in the browser.
 *
 * Both ways out load the sign-in page from scratch instead of routing to it.
 * That drops everything the last person had loaded, and nothing left over from
 * their session can interfere with the requests the sign-in page makes.
 */

const TOKEN_KEY = "auth_token";
const LOGIN_PATH = "/login";
const EXPIRED_PARAM = "expired";

/** Pages that work without being signed in. The home page redirects by itself. */
const PUBLIC_PATHS = ["/", LOGIN_PATH, "/unauthorized"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.includes(pathname);
}

export function goToLogin(expired = false): void {
  window.location.replace(expired ? `${LOGIN_PATH}?${EXPIRED_PARAM}=1` : LOGIN_PATH);
}

/** Whether the sign-in page was opened because the last session expired. */
export function cameFromExpiredSession(): boolean {
  return new URLSearchParams(window.location.search).has(EXPIRED_PARAM);
}

/**
 * The server refused `token`: forget it and go to the sign-in page.
 *
 * Does nothing when a newer token is stored, so a slow reply to an old request
 * cannot sign out someone who has just signed in.
 */
export function endExpiredSession(token: string | null | undefined): void {
  if (typeof window === "undefined" || !token) return;
  if (localStorage.getItem(TOKEN_KEY) !== token) return;
  localStorage.removeItem(TOKEN_KEY);
  if (window.location.pathname === LOGIN_PATH) {
    window.dispatchEvent(new Event("auth-storage-change"));
    return;
  }
  goToLogin(true);
}
