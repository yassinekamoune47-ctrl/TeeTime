import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import LoginForm from '../components/LoginForm';
import { getEnv } from '@/hooks/getEnv';

export default function LoginPage() {
  const { t } = useTranslation('auth');
  const [searchParams] = useSearchParams();
  const apiBase = getEnv().dev.server?.replace(/\/$/, '') ?? '';
  const googleUrl = `${apiBase}/auth/google`;
  const googleReason = searchParams.get('google');

  return (
    <div className="relative min-h-[calc(100svh-5rem)] overflow-hidden bg-background">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(201,168,76,0.12),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(45,106,79,0.14),transparent_46%)]" />
      <main className="relative flex min-h-[calc(100svh-5rem)] items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <div className="page-panel relative overflow-hidden p-6 sm:p-8">
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/35 via-primary to-primary/35" />
            <div className="mb-3 text-center">
              <Link to="/" className="inline-block">
                <img src="/teepal-logo.png" alt="TEEPAL" className="mx-auto h-12 w-auto max-w-[75vw] object-contain" />
              </Link>
            </div>
            <div className="mb-6 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-brand-ink">Teepal Club</p>
              <h1 className="page-title mt-1 text-brand-green">
                {t('login.title')}
              </h1>
              <p className="mt-1.5 page-description">{t('login.subtitle')}</p>
            </div>

            {searchParams.get('reason') === 'session-expired' && (
              <p role="status" className="mb-5 rounded-xl border border-warning/30 bg-warning-surface p-3 text-sm text-warning">
                {t('session.expired')}
              </p>
            )}
            {searchParams.get('reason') === 'mfa-expired' && <p role="status" className="mb-5 rounded-xl border border-warning/30 bg-warning-surface p-3 text-sm text-warning">{t('mfa.expired')}</p>}
            {googleReason && <p role="alert" className="mb-5 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {googleReason === 'suspended' ? t('google.suspended')
                : googleReason === 'unverified' ? t('google.unverified')
                  : googleReason === 'mfa-reset' ? t('google.mfaReset')
                    : googleReason === 'session' ? t('google.session')
                    : t('google.error')}
            </p>}
            <a href={googleUrl} className="mb-5 flex min-h-11 w-full items-center justify-center gap-3 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              <span aria-hidden="true" className="grid size-5 place-items-center rounded-full border border-border font-semibold text-brand-green">G</span>
              {t('login.continueWithGoogle')}
            </a>
            <LoginForm />
          </div>
        </div>
      </main>
    </div>
  );
}
