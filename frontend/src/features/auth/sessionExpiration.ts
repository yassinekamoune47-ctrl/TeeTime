import { toast } from 'sonner';
import i18n from '@/i18n/config';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from './store';
import { createExpiryGate, expiredSessionPath } from './sessionTiming';

export const { track: trackSessionWrite, finish: finishSessionWrite, expire: expireSession } = createExpiryGate(
  () => toast.warning(i18n.t('session.finishingAction', { ns: 'auth' }), { duration: Infinity }),
  () => {
    queryClient.clear();
    useAuthStore.getState().logout();
    window.location.replace(expiredSessionPath);
  },
);
