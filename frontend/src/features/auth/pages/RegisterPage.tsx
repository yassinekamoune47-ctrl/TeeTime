import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import RegisterForm from '../components/RegisterForm';

export default function RegisterPage() {
  const { t } = useTranslation('auth');

  return (
    <div className="min-h-screen bg-background">
      <main className="flex min-h-[calc(100svh-5rem)] items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <div className="page-panel p-5 sm:p-8">
            <div className="mb-2 text-center">
              <Link to="/">
                <img src="/teetime-logo.png" alt="TeeTime Executive" className="mx-auto h-12 w-auto rounded-lg" />
              </Link>
            </div>
            <div className="mb-6 text-center">
              <h1 className="page-title text-brand-green">
                {t('register.title')}
              </h1>
              <p className="mt-1 page-description">{t('register.subtitle')}</p>
            </div>
            <RegisterForm />
          </div>
        </div>
      </main>
    </div>
  );
}
