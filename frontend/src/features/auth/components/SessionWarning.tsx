import { Clock3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useSessionInactivity } from '../hooks/useSessionInactivity';

export function SessionWarning() {
  const { t } = useTranslation('auth');
  const { seconds, extending, extensionError, continueSession } = useSessionInactivity();
  if (seconds === null) return null;

  return <aside aria-label={t('session.warningTitle')} className="fixed inset-x-4 bottom-24 z-[60] md:left-auto md:right-6 md:bottom-6 md:w-96">
    <Card className="gap-3 border-warning/40 bg-card px-4 py-4 shadow-overlay">
      <div className="flex items-start gap-3">
        <Clock3 className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold text-foreground" role="alert">{t('session.warningTitle')}</p>
          <p className="text-sm text-muted-foreground" aria-hidden>{t('session.countdown', { count: seconds })}</p>
        </div>
      </div>
      {extensionError && <p role="alert" className="text-sm text-destructive">{t('session.extensionError')}</p>}
      <Button type="button" onClick={continueSession} aria-busy={extending} disabled={extending || seconds === 0}>
        {t(extending ? 'session.extending' : 'session.continue')}
      </Button>
    </Card>
  </aside>;
}
