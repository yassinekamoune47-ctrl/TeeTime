import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authApi } from '@/api/endpoints/auth.api';
import { useAuthStore } from '@/features/auth/store';
import { homeForRole } from '@/routes/navigation';
import { getApiErrorMessage } from '@/lib/apiError';

export default function GoogleProfilePage() {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  const setMfaPending = useAuthStore((state) => state.setMfaPending);
  const [values, setValues] = useState({ firstName: '', lastName: '', gender: '', countryCallingCode: '+212', phoneNumber: '', frmglLicenseNumber: '', currentHandicap: '' });
  const [error, setError] = useState('');
  const mutation = useMutation({
    mutationFn: () => authApi.finalizeGoogleProfile({ ...values, gender: values.gender || null }),
    onSuccess: (response) => {
      if (response.data.availableMethods?.includes('totp')) {
        setMfaPending(true);
        navigate('/mfa-verification?google=mfa', { replace: true });
      } else if (response.data.success && response.data.data?.id) {
        login(response.data.data);
        navigate(homeForRole(useAuthStore.getState().user?.role), { replace: true });
      } else setError(t('google.profileExpired'));
    },
    onError: (reason) => setError(getApiErrorMessage(reason, t('google.profileError'))),
  });

  const update = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!values.firstName.trim() || !values.lastName.trim() || !values.gender || !values.countryCallingCode.trim() || !values.phoneNumber.trim() || (!values.frmglLicenseNumber.trim() && !values.currentHandicap.trim())) {
      setError(t('google.requiredFields'));
      return;
    }
    mutation.mutate();
  };

  return <main className="relative flex min-h-[calc(100svh-5rem)] items-center justify-center overflow-hidden bg-background px-4 py-10 sm:px-6">
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(201,168,76,0.12),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(45,106,79,0.14),transparent_46%)]" />
    <section className="page-panel relative w-full max-w-lg p-6 sm:p-8">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/35 via-primary to-primary/35" />
      <h1 className="page-title text-brand-green">{t('google.profileTitle')}</h1>
      <p className="mt-2 page-description">{t('google.profileDescription')}</p>
      <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">{t('register.firstName')}<Input autoComplete="given-name" value={values.firstName} onChange={(event) => update('firstName', event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm">{t('register.lastName')}<Input autoComplete="family-name" value={values.lastName} onChange={(event) => update('lastName', event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm">{t('register.gender')}<select className="h-11 rounded-lg border border-input bg-background px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={values.gender} onChange={(event) => update('gender', event.target.value)}><option value="">{t('register.genderPlaceholder')}</option><option value="MALE">{t('register.male')}</option><option value="FEMALE">{t('register.female')}</option></select></label>
        <label className="grid gap-1.5 text-sm">{t('register.countryCallingCode')}<Input autoComplete="tel-country-code" value={values.countryCallingCode} onChange={(event) => update('countryCallingCode', event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm sm:col-span-2">{t('register.phoneNumber')}<Input autoComplete="tel-national" value={values.phoneNumber} onChange={(event) => update('phoneNumber', event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm">{t('register.license')}<Input value={values.frmglLicenseNumber} onChange={(event) => update('frmglLicenseNumber', event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm">{t('register.handicap')}<Input inputMode="decimal" value={values.currentHandicap} onChange={(event) => update('currentHandicap', event.target.value)} /></label>
        {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive sm:col-span-2">{error}</p>}
        <Button type="submit" className="w-full sm:col-span-2" disabled={mutation.isPending} aria-busy={mutation.isPending}>{mutation.isPending ? t('google.pending') : t('google.complete')}</Button>
      </form>
      <Link to="/login" className="mt-5 inline-flex min-h-11 items-center text-sm font-medium text-brand-green underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">{t('mfa.backToLogin')}</Link>
    </section>
  </main>;
}
