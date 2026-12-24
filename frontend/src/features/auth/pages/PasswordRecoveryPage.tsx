import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { usePasswordRecovery } from '@/features/auth/hooks/usePasswordRecovery';
import { useAuthStore } from '@/features/auth/store';
import { getApiErrorMessage, getValidationFieldError } from '@/lib/apiError';
import { queryClient } from '@/lib/queryClient';

type Step = 'email' | 'code' | 'password' | 'success';
type Fields = { email: string; code: string; password: string; confirmation: string };
const emailSchema = z.string().trim().max(255).pipe(z.email());
const codeSchema = z.string().regex(/^[0-9]{6}$/);
const passwordSchema = z.string().refine(value =>
  [...value].length >= 8 && new TextEncoder().encode(value).length <= 72,
);
const linkClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-sm text-brand-green underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring';

export default function PasswordRecoveryPage() {
  const { t } = useTranslation('auth');
  const { state } = useLocation();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(typeof state?.email === 'string' ? state.email : '');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const { request, verify, reset } = usePasswordRecovery();
  const { register, handleSubmit, reset: resetFields, formState } = useForm<Fields>({
    defaultValues: { email, code: '', password: '', confirmation: '' },
  });
  const pending = formState.isSubmitting;

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  function startOver() {
    setToken('');
    setError('');
    setResendMessage('');
    resetFields({ email, code: '', password: '', confirmation: '' });
    setStep('email');
  }

  async function resendCode() {
    setError('');
    setResendMessage('');
    try {
      await request.mutateAsync(email);
      resetFields({ email, code: '', password: '', confirmation: '' });
      setResendMessage(t('recovery.code.resent'));
    } catch (cause) {
      setError(getApiErrorMessage(cause, t('recovery.error')));
    } finally {
      request.reset();
    }
  }

  const submit = handleSubmit(async fields => {
    setError('');
    try {
      if (step === 'email') {
        const address = fields.email.trim();
        await request.mutateAsync(address);
        setEmail(address);
        setStep('code');
      } else if (step === 'code') {
        const response = await verify.mutateAsync({ email, code: fields.code });
        setToken(response.data.data.token);
        setStep('password');
      } else if (step === 'password') {
        await reset.mutateAsync({ email, token, password: fields.password, confirmation: fields.confirmation });
        if (useAuthStore.getState().user?.email.toLowerCase() === email.toLowerCase()) {
          useAuthStore.getState().logout();
          queryClient.clear();
        }
        setToken('');
        setStep('success');
      }
      resetFields({ email: fields.email.trim(), code: '', password: '', confirmation: '' });
    } catch (cause) {
      const rejected = isAxiosError(cause) && cause.response?.status === 422;
      const invalidPassword = getValidationFieldError(cause, 'password');
      setError(rejected && step === 'code' ? t('recovery.codeRejected')
        : rejected && step === 'password' ? invalidPassword ?? t('recovery.verificationExpired')
        : getApiErrorMessage(cause, t('recovery.error')));
    } finally {
      request.reset();
      verify.reset();
      reset.reset();
    }
  });

  return (
    <div className="relative min-h-[calc(100svh-5rem)] overflow-hidden bg-background">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(201,168,76,0.12),transparent_42%),radial-gradient(circle_at_80%_80%,rgba(45,106,79,0.14),transparent_46%)]" />
      <main className="relative mx-auto flex min-h-[calc(100svh-5rem)] w-full max-w-lg items-center px-4 py-10 sm:px-6">
        <Card className="relative w-full overflow-hidden py-6 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/35 via-primary to-primary/35" />
        <CardHeader className="gap-3">
          {step === 'success' && <CheckCircle2 aria-hidden className="size-8 text-brand-green" />}
          <h1 ref={heading} tabIndex={-1} className="page-title text-brand-green">
            {t(`recovery.${step}.title`)}
          </h1>
          <p id="recovery-description" className="page-description">
            {t(`recovery.${step}.description`, { email })}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {step !== 'success' && (
            <form onSubmit={submit} className="space-y-4" noValidate aria-describedby="recovery-description" aria-busy={pending}>
              <fieldset key={step} disabled={pending || request.isPending} className="min-w-0 space-y-4">
                {step === 'email' && (
                  <div className="space-y-2">
                    <label htmlFor="recovery-email" className="block font-medium">{t('login.email')}</label>
                    <Input id="recovery-email" type="email" autoComplete="email" required maxLength={255} className="min-h-11"
                      aria-invalid={!!formState.errors.email} aria-describedby={formState.errors.email ? 'recovery-email-error' : undefined}
                      {...register('email', { validate: value => emailSchema.safeParse(value).success || t('recovery.invalidEmail') })} />
                    {formState.errors.email && <p id="recovery-email-error" role="alert" className="text-destructive">{formState.errors.email.message}</p>}
                  </div>
                )}
                {step === 'code' && (
                  <div className="space-y-2">
                    <label htmlFor="recovery-code" className="block font-medium">{t('recovery.code.label')}</label>
                    <Input id="recovery-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required className="min-h-11"
                      aria-invalid={!!formState.errors.code || !!error} aria-describedby={formState.errors.code ? 'recovery-code-error' : error ? 'recovery-error' : undefined}
                      {...register('code', { validate: value => codeSchema.safeParse(value).success || t('recovery.invalidCode') })} />
                    {formState.errors.code && <p id="recovery-code-error" role="alert" className="text-destructive">{formState.errors.code.message}</p>}
                  </div>
                )}
                {step === 'password' && (
                  <>
                    <div className="space-y-2">
                      <label htmlFor="recovery-password" className="block font-medium">{t('recovery.password.label')}</label>
                      <Input id="recovery-password" type="password" autoComplete="new-password" required className="min-h-11"
                        aria-invalid={!!formState.errors.password}
                        aria-describedby={formState.errors.password ? 'recovery-password-error' : 'recovery-description'}
                        {...register('password', { validate: value => passwordSchema.safeParse(value).success || t('recovery.invalidPassword') })} />
                      {formState.errors.password && <p id="recovery-password-error" role="alert" className="text-destructive">{formState.errors.password.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="recovery-confirmation" className="block font-medium">{t('recovery.password.confirmation')}</label>
                      <Input id="recovery-confirmation" type="password" autoComplete="new-password" required className="min-h-11"
                        aria-invalid={!!formState.errors.confirmation}
                        aria-describedby={formState.errors.confirmation ? 'recovery-confirmation-error' : undefined}
                        {...register('confirmation', { validate: (value, fields) => value === fields.password || t('recovery.mismatch') })} />
                      {formState.errors.confirmation && <p id="recovery-confirmation-error" role="alert" className="text-destructive">{formState.errors.confirmation.message}</p>}
                    </div>
                  </>
                )}
              </fieldset>
              {error && <p id="recovery-error" role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-destructive">{error}</p>}
              <Button type="submit" size="lg" disabled={pending || request.isPending} className="min-h-11 w-full whitespace-normal" aria-busy={pending}>
                {t(`recovery.${step}.${pending ? 'pending' : 'submit'}`)}
              </Button>
              {step === 'code' && <>
                {resendMessage && <p role="status" className="text-center text-sm text-brand-green">{resendMessage}</p>}
                <Button type="button" variant="outline" size="lg" disabled={request.isPending || pending} onClick={() => void resendCode()} className="min-h-11 w-full whitespace-normal" aria-busy={request.isPending}>
                  {t(request.isPending ? 'recovery.code.resending' : 'recovery.code.resend')}
                </Button>
              </>}
              {step === 'password' && (
                <Button type="button" variant="outline" size="lg" disabled={pending} onClick={startOver} className="min-h-11 w-full whitespace-normal">
                  {t('recovery.restart')}
                </Button>
              )}
            </form>
          )}
          {step === 'success' ? (
            <Button nativeButton={false} render={<Link to="/login" />} size="lg" className="min-h-11 w-full">
              {t('login.button')}
            </Button>
          ) : (
            <Link to="/login" className={linkClass}>
              <ArrowLeft className="size-4 shrink-0" aria-hidden />{t('recovery.back')}
            </Link>
          )}
        </CardContent>
        </Card>
      </main>
    </div>
  );
}
