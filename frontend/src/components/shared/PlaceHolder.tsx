import { ArrowLeft, CircleAlert, Clock3, ShieldAlert } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export default function PagePlaceholder() {
  const { pathname } = useLocation();
  const { t } = useTranslation('app');
  const path = pathname.replace(/\/+$/, '');
  const status = path === '/403' ? 'forbidden'
    : /^(\/campus(?:\/|$)|\/forgot-password$|\/reset-password$|\/verify-email$)/.test(path) ? 'unavailable'
    : 'missing';
  const Icon = status === 'forbidden' ? ShieldAlert : status === 'missing' ? CircleAlert : Clock3;
  return <main className="grid min-h-[75vh] place-items-center bg-background px-4 py-10 sm:px-6">
    <Card className="w-full max-w-md items-center gap-4 rounded-2xl px-5 py-8 text-center sm:p-9">
      <span className="grid size-14 place-items-center rounded-2xl bg-secondary/10 text-foreground"><Icon size={26} aria-hidden /></span>
      <h1 className="font-serif text-2xl font-semibold text-brand-green sm:text-3xl">{t('routeStatus.' + status + '.title')}</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">{t('routeStatus.' + status + '.description')}</p>
      <Button variant="secondary" className="mt-2" nativeButton={false} render={<Link to="/" />}>
        <ArrowLeft aria-hidden /> {t('routeStatus.home')}
      </Button>
    </Card>
  </main>;
}
