import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import LoginForm from '../components/LoginForm';

export default function LoginPage() {
  const { t } = useTranslation('auth');
  const [searchParams] = useSearchParams();

  return (
    <div className="min-h-screen bg-background">
      <main className="flex min-h-[calc(100svh-5rem)] items-center justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-md">

        {/* Card */}
        <div className="page-panel p-5 sm:p-8">
            
        <div className="mb-2 text-center">
          <Link to="/">
            <img src="/teetime-logo.png" alt="TeeTime Executive" className="mx-auto h-12 w-auto rounded-lg" />
          </Link>
        </div>
        <div className="mb-6 text-center">
            <h1 className="page-title text-brand-green">
              {t('login.title')}
            </h1>
            <p className="mt-1 page-description">{t('login.subtitle')}</p>
        </div>

          {searchParams.get('reason') === 'session-expired' && (
            <p role="status" className="mb-5 rounded-lg border border-warning/30 bg-warning-surface p-3 text-sm text-warning">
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
