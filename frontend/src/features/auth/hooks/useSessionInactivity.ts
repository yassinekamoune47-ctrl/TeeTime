import { useEffect, useRef, useState } from 'react';
import { authApi } from '@/api/endpoints/auth.api';
import { useAuthStore } from '@/features/auth/store';
import { expireSession } from '@/features/auth/sessionExpiration';
import { localDeadline, sessionPhase, type SessionTiming } from '@/features/auth/sessionTiming';

const ACTIVITY_INTERVAL = 10_000;
const PASSIVE_REFRESH_INTERVAL = 30_000;
const activityEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export function useSessionInactivity() {
  const userId = useAuthStore(state => state.user?.id);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [extending, setExtending] = useState(false);
  const [extensionError, setExtensionError] = useState(false);
  const extend = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('apex:session-activity');
    let deadline: number | null = null;
    let lastServerTime = 0;
    let lastActivityRequest = 0;
    let lastStatusRequest = 0;
    let trailing: number | undefined;
    let request: Promise<void> | null = null;

    function updateCountdown() {
      if (deadline === null) return;
      const now = Date.now();
      const phase = sessionPhase(deadline, now);
      setSeconds(phase === 'active' ? null : Math.max(0, Math.ceil((deadline - now) / 1000)));
    }

    function applyTiming(timing: SessionTiming) {
      if (timing.serverTime < lastServerTime) return;
      lastServerTime = timing.serverTime;
      deadline = localDeadline(timing, Date.now());
      updateCountdown();
    }

    function sync(active: boolean, explicit = false) {
      if (request) return request;
      if (active) lastActivityRequest = Date.now();
      else lastStatusRequest = Date.now();
      if (explicit) {
        setExtending(true);
        setExtensionError(false);
      }
      const response = active ? authApi.recordActivity(controller.signal) : authApi.sessionStatus(controller.signal);
      request = response.then(({ data }) => {
        if (controller.signal.aborted) return;
        applyTiming(data.data);
        if (active) {
          setExtensionError(false);
          channel?.postMessage({ userId, timing: data.data });
        }
      }).catch(() => {
        if (controller.signal.aborted) return;
        if (deadline !== null && sessionPhase(deadline, Date.now()) === 'expired') expireSession();
        else if (explicit) setExtensionError(true);
      }).finally(() => {
        request = null;
        if (explicit && !controller.signal.aborted) setExtending(false);
      });
      return request;
    }

    function flushActivity() {
      trailing = undefined;
      if (request) {
        trailing = window.setTimeout(flushActivity, 250);
      } else {
        void sync(true);
      }
    }

    function recordActivity(event: Event) {
      if (!event.isTrusted || document.hidden || trailing !== undefined) return;
      const wait = Math.max(0, lastActivityRequest + ACTIVITY_INTERVAL - Date.now());
      trailing = window.setTimeout(flushActivity, wait);
    }

    function tick() {
      updateCountdown();
      const now = Date.now();
      if (deadline !== null && sessionPhase(deadline, now) === 'expired') {
        if (!request && now - lastStatusRequest >= 1000) void sync(false);
      } else if (!document.hidden && now - lastStatusRequest >= PASSIVE_REFRESH_INTERVAL) {
        void sync(false);
      }
    }

    extend.current = () => {
      if (trailing !== undefined) window.clearTimeout(trailing);
      trailing = undefined;
      if (request) {
        void request.then(() => { if (!controller.signal.aborted) void sync(true, true); });
      } else {
        void sync(true, true);
      }
    };
    if (channel) channel.onmessage = ({ data }) => {
      if (data?.userId === userId && Number.isFinite(data?.timing?.serverTime) && Number.isFinite(data?.timing?.expiresAt)) {
        applyTiming(data.timing);
      }
    };
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    for (const event of activityEvents) window.addEventListener(event, recordActivity, { capture: true, passive: true });
    void sync(false);

    return () => {
      controller.abort();
      channel?.close();
      window.clearInterval(timer);
      window.clearTimeout(trailing);
      document.removeEventListener('visibilitychange', tick);
      for (const event of activityEvents) window.removeEventListener(event, recordActivity, true);
      extend.current = null;
      setSeconds(null);
      setExtending(false);
      setExtensionError(false);
    };
  }, [userId]);

  return { seconds, extending, extensionError, continueSession: () => extend.current?.() };
}
