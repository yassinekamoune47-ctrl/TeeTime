import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Mail, Lock } from 'lucide-react';
import axios from 'axios';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLogin } from "@/features/auth/hooks/useLogin.ts";
import { getApiErrorMessage, getValidationFieldError } from '@/lib/apiError';
import { featureFlags } from '@/routes/feature-flags';

export default function LoginForm() {
  const { t } = useTranslation('auth');
  const { t: landing } = useTranslation('landing');
  const { state } = useLocation();
  const cercleEmail = featureFlags.leCercle && typeof state?.leCercleEmail === 'string' ? state.leCercleEmail : '';
  const [email, setEmail] = useState(cercleEmail);
  const joinsLeCercle = Boolean(cercleEmail) && email.trim().toLowerCase() === cercleEmail.toLowerCase();
  const [password, setPassword] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});

  const loginMutation = useLogin();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Email address + password only: a username can never sign in.
    const nextErrors: typeof errors = {};
    if (!email.trim()) nextErrors.email = t('login.emailRequired');
    if (!password) nextErrors.password = t('login.passwordRequired');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    loginMutation.mutate(
        { email: email.trim(), password, leCercle: joinsLeCercle || undefined },
        {
          onSuccess: (res) => {
            if (res.success) {
              toast.success(joinsLeCercle ? landing('sections.newsletter.success') : t('notification.loginSuccess'));
            }
          },
          onError: (err) => {
            if (!axios.isAxiosError(err)) {
              setErrors({ form: getApiErrorMessage(err, t('notification.loginError')) });
              return;
            }
            const response = err.response;
            if (response?.status === 422) {
              setErrors({
                email: getValidationFieldError(err, 'email'),
                password: getValidationFieldError(err, 'password'),
                form: t('login.invalidFields'),
              });
              return;
            }

            const status = response?.status;
            const form = status === 401 ? t('login.invalidCredentials')
              : status === 403 ? t('login.accountUnavailable')
              : status === 419 ? t('login.sessionUnavailable')
              : status === 429 ? t('login.rateLimited')
              : getApiErrorMessage(err, t('notification.loginError'));
            setErrors({ form });
          }
        }
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {joinsLeCercle && <p className="text-sm text-muted-foreground">{landing('sections.newsletter.accountNotice')}</p>}
      {/* Email */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-email" className="text-xs font-medium text-foreground">{t('login.email')}</label>
        <div className="relative">
          <Mail size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-green" />
          <Input
            type="email"
            id="login-email"
            autoComplete="username"
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('login.emailPlaceholder')}
            className="pl-10"
            aria-invalid={!!errors.email}
          />
        </div>
        {errors.email && <p id="login-email-error" role="alert" className="text-xs text-destructive">{errors.email}</p>}
      </div>

      {/* Password */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-password" className="text-xs font-medium text-foreground">{t('login.password')}</label>
        <div className="relative">
          <Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-green" />
          <Input
            type={isPasswordVisible ? 'text' : 'password'}
            id="login-password"
            autoComplete="current-password"
            aria-describedby={errors.password ? 'login-password-error' : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('login.passwordPlaceholder')}
            className="pl-10 pr-12 [&::-ms-reveal]:hidden"
            aria-invalid={!!errors.password}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute inset-y-px right-px h-auto w-11 text-muted-foreground"
            aria-label={t(isPasswordVisible ? 'login.hidePassword' : 'login.showPassword')}
            aria-controls="login-password"
            onClick={() => setIsPasswordVisible((visible) => !visible)}
          >
            {isPasswordVisible ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
          </Button>
        </div>
        {errors.password && <p id="login-password-error" role="alert" className="text-xs text-destructive">{errors.password}</p>}
        <Link
          to="/forgot-password"
          state={{ email: email.trim() }}
          className="min-h-11 self-center content-center rounded-sm text-center text-sm font-medium text-brand-green underline underline-offset-4 hover:text-brand-ink motion-safe:transition-colors motion-safe:duration-200 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {t('recovery.link')}
        </Link>
      </div>

      {errors.form && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-center text-sm text-destructive">
          {errors.form}
        </p>
      )}

      {/* Submit */}
      <Button type="submit" size="lg" className="w-full" disabled={loginMutation.isPending} aria-busy={loginMutation.isPending}>
        {t(loginMutation.isPending ? 'login.pending' : 'login.button')}
      </Button>

      <div className="mt-2 text-center text-sm text-muted-foreground">
        {t('login.noAccount')}{' '}
        <Link to="/register" state={cercleEmail ? { leCercleEmail: cercleEmail } : undefined} className="font-medium text-brand-green underline-offset-4 hover:underline">
          {t('login.register')}
        </Link>
      </div>
    </form>
  );
}
