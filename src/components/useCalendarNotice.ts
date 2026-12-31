import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { httpApiClient } from '../services/httpApi/backend';
import { HttpApiError } from '../services/httpApi/httpApiClient';
import { watchWrites, writesPaused } from '../services/httpApi/serviceAvailability';

const path = '/api/v1/calendar-subscriptions/transition';
export const CalendarNoticeContext = createContext<ReturnType<typeof useCalendarNotice> | null>(null);

// Mounted under the account + session key, never cached across users.
export function useCalendarNotice() {
  const [pending, setPending] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const sequence = useRef(0);
  const check = useCallback(async () => {
    const expectedActor = httpApiClient.getExpectedActor();
    if (!expectedActor || document.hidden || writing.current || writesPaused()) return;
    const ticket = ++sequence.current;
    try {
      const {data} = await httpApiClient.request<{data: string[]}>(path, {expectedActor, signal: AbortSignal.timeout(12000)});
      if (ticket !== sequence.current) return;
      if (!Array.isArray(data) || !data.every(item => typeof item === 'string')) throw Error();
      setPending(data);
      setFailed(false);
    } catch (error) {
      if (ticket !== sequence.current) return;
      if (error instanceof HttpApiError && [401,403].includes(error.status)) setPending([]);
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void check();
    const stopWatching = watchWrites(check);
    const timer = window.setInterval(check, 60000);
    window.addEventListener('projet:calendar-changed', check);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      sequence.current++;
      stopWatching();
      window.clearInterval(timer);
      window.removeEventListener('projet:calendar-changed', check);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [check]);

  async function confirm() {
    const expectedActor = httpApiClient.getExpectedActor();
    if (!expectedActor || !pending.length || failed || writing.current || writesPaused()) return;
    writing.current = true;
    setBusy(true);
    const ticket = ++sequence.current;
    try {
      const {data} = await httpApiClient.request<{data: string[]}>(path, {
        expectedActor, method: 'POST', body: {confirmed: pending}, signal: AbortSignal.timeout(12000),
      });
      if (ticket === sequence.current && Array.isArray(data)) setPending(data);
    } catch {
      if (ticket === sequence.current) setFailed(true);
    } finally {
      writing.current = false;
      setBusy(false);
      if (ticket === sequence.current) void check();
    }
  }
  return {pending: pending.length > 0, failed, busy, check, confirm};
}
