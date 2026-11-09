/**
 * How many requests to the server are in flight right now, so the thin bar at the top of the screen
 * can show that something is on its way (components/feedback/top-progress.tsx). It knows nothing
 * about the requests: the API client calls begin and the returned function when the request ends.
 */
let pending = 0;
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

export function beginActivity(): () => void {
  pending += 1;
  notify();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    pending = Math.max(0, pending - 1);
    notify();
  };
}

export function subscribeActivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const pendingActivity = (): number => pending;
