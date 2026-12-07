/** Worker route that logs the person in through Access, then returns them to `next`. */
export function signInHref(loc: { pathname: string; search: string }): string {
  return '/signin?next=' + encodeURIComponent(loc.pathname + loc.search);
}
