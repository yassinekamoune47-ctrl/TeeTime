import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLeCercleSubscription } from '@/features/landing/hooks/useLeCercleSubscription';
import { getApiErrorMessage, getValidationFieldError } from '@/lib/apiError';
import SectionHeading from './SectionHeading';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function NewsletterSection() {
  const { t } = useTranslation('landing');
  const [email, setEmail] = useState('');
  const [error, setError] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [continuationEmail, setContinuationEmail] = useState('');
  const subscription = useLeCercleSubscription();
  const pending = subscription.isPending;
  const emailError = getValidationFieldError(subscription.error, 'email');

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const address = email.trim();
    subscription.reset();
    setSubscribed(false);
    setContinuationEmail('');
    if (address.length > 255 || !EMAIL_PATTERN.test(address)) {
      setError(true);
      return;
    }
    setError(false);
    subscription.mutate(address, {
      onSuccess: ({ status }) => {
        if (status === 202) {
          setContinuationEmail(address);
          return;
        }

        setSubscribed(true);
        setEmail('');
      },
    });
  };

  return (
    <section id="newsletter" className="bg-background py-20 md:py-28">
      <div className="mx-auto w-full max-w-7xl px-6 md:px-25">
        <div className="relative overflow-hidden rounded-2xl border border-primary/25 bg-secondary px-6 py-12 md:px-16 md:py-16">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(201,168,76,0.25),transparent_45%),radial-gradient(circle_at_5%_95%,rgba(255,255,255,0.08),transparent_40%)]" />

          <div className="relative grid gap-10 md:grid-cols-[1.15fr_1fr] md:items-center">
            <div>
              <SectionHeading
                tone="dark"
                eyebrow={t('sections.newsletter.eyebrow')}
                title={t('sections.newsletter.title')}
                subtitle={t('sections.newsletter.subtitle')}
              />
            </div>

            <form onSubmit={handleSubmit} noValidate className="flex min-w-0 flex-col gap-3">
              <label htmlFor="newsletter-email" className="sr-only">
                {t('sections.newsletter.placeholder')}
              </label>
              <div className="flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
                <div className="relative min-w-0 flex-1">
                  <Mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-secondary/50" />
                  <Input
                    id="newsletter-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setError(false);
                      setContinuationEmail('');
                      setSubscribed(false);
                      subscription.reset();
                    }}
                    placeholder={t('sections.newsletter.placeholder')}
                    aria-invalid={error || Boolean(emailError)}
                    aria-describedby="newsletter-status"
                    maxLength={255}
                    disabled={subscription.isPending}
                    className="h-12 border-transparent bg-white/95 pl-10 text-secondary placeholder:text-secondary/45 focus-visible:border-primary"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={pending}
                  className="h-12 shrink-0 gap-2 bg-primary px-7 text-primary-foreground hover:bg-primary-hover"
                >
                  {t(pending ? 'sections.newsletter.pending' : 'sections.newsletter.button')}
                </Button>
              </div>

              <div id="newsletter-status" aria-live="polite" className="min-h-5 text-xs">
                {error && (
                  <p className="text-red-300">{t('sections.newsletter.invalid')}</p>
                )}
                {subscription.isError && (
                  <p className="break-words font-semibold text-secondary-foreground">
                    {emailError ?? getApiErrorMessage(subscription.error, t('sections.newsletter.error'))}
                  </p>
                )}
                {continuationEmail && <p className="text-secondary-foreground">{t('sections.newsletter.continue')}</p>}
                {subscribed && (
                  <p className="flex items-center gap-1.5 text-primary">
                    <CheckCircle2 size={14} />
                    {t('sections.newsletter.success')}
                  </p>
                )}
              </div>

              {continuationEmail && (
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                  <Link to="/register" state={{ leCercleEmail: continuationEmail }} className="font-medium text-primary underline underline-offset-4">
                    {t('sections.newsletter.createAccount')}
                  </Link>
                  <Link to="/login" state={{ leCercleEmail: continuationEmail }} className="font-medium text-primary underline underline-offset-4">
                    {t('sections.newsletter.signIn')}
                  </Link>
                </div>
              )}

              <p className="text-[11px] text-white/45">{t('sections.newsletter.privacy')}</p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
