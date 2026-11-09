const KEY = 'tractivity:leaving';

/** Remember that the next trip to the sign in page is wanted (a sign out, or "Masuk lagi"). */
export function markLeaving(): void {
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    // storage blocked: the worst case is one extra explanation on the sign in page
  }
}

/** True once for a wanted trip to the sign in page, then forgotten. */
export function consumeLeaving(): boolean {
  try {
    const set = sessionStorage.getItem(KEY) === '1';
    sessionStorage.removeItem(KEY);
    return set;
  } catch {
    return false;
  }
}
