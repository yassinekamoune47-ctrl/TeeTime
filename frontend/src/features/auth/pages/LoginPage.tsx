import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import LoginForm from '../components/LoginForm';

export default function LoginPage() {
  const { t } = useTranslation('auth');
  const [searchParams] = useSearchParams();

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
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-brand-ink">TeeTime Club</p>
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
            <LoginForm />
          </div>
        </div>
      </main>
    </div>
  );
}
