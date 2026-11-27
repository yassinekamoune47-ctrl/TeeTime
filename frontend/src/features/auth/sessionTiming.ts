export interface SessionTiming {
  expiresAt: number;
  serverTime: number;
}

export const WARNING_MS = 60_000;
export const expiredSessionPath = '/login?reason=session-expired';

export function localDeadline(timing: SessionTiming, receivedAt: number): number {
  return receivedAt + Math.max(0, timing.expiresAt - timing.serverTime);
}

export function sessionPhase(deadline: number, now: number): 'active' | 'warning' | 'expired' {
  if (deadline <= now) return 'expired';
  return deadline - now <= WARNING_MS ? 'warning' : 'active';
}

export function createExpiryGate(onWaiting: () => void, onRedirect: () => void) {
  const writes = new Set<object>();
  let expiring = false;
  let redirected = false;

  function redirectWhenReady() {
    if (!expiring || redirected || writes.size > 0) return;
    redirected = true;
    onRedirect();
  }

  return {
    track(request: object) {
      if (expiring) return false;
      writes.add(request);
      return true;
    },
    finish(request?: object) {
      if (request) writes.delete(request);
      redirectWhenReady();
    },
    expire() {
      if (expiring) return;
      expiring = true;
      if (writes.size > 0) onWaiting();
      redirectWhenReady();
    },
  };
}
