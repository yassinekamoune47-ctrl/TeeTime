import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import { useSessionSettings } from '../hooks/useSessionSettings';
import { getApiErrorMessage } from '@/lib/apiError';

export default function SessionSettingsPage() {
  const { t } = useTranslation('auth');
  const { settings, save } = useSessionSettings();
  const { register, handleSubmit, reset, formState } = useForm<{ idleMinutes: number }>();
  const data = settings.data;
  const error = formState.errors.idleMinutes;
  const pending = formState.isSubmitting;

  return <section className="mx-auto w-full max-w-3xl space-y-5">
    <WorkspacePageHeader title={t('session.settings.title')} description={t('session.settings.description')} />
    <RequestState loading={settings.isPending} error={settings.error} retry={settings.refetch} />
    {data && <Card>
      <CardContent className="space-y-4 p-5 sm:p-6">
        <form noValidate aria-busy={pending} onSubmit={handleSubmit(async ({ idleMinutes }) => {
          try {
            const saved = await save.mutateAsync(idleMinutes);
            reset({ idleMinutes: saved.idleMinutes });
          } catch {
            // The mutation's error is displayed below the field.
          }
        })} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="idle-minutes" className="block font-medium">{t('session.settings.minutes')}</label>
            <Input id="idle-minutes" type="number" inputMode="numeric" min={1} max={data.maximumMinutes} step={1}
              defaultValue={data.idleMinutes} disabled={pending} className="sm:max-w-40"
              aria-invalid={!!error} aria-describedby={error ? 'idle-minutes-error' : 'idle-minutes-hint'}
              {...register('idleMinutes', {
                valueAsNumber: true,
                onChange: () => save.reset(),
                validate: value => Number.isInteger(value) && value >= 1 && value <= data.maximumMinutes
                  || t('session.settings.invalid', { max: data.maximumMinutes }),
              })} />
            {error && <p id="idle-minutes-error" role="alert" className="text-sm text-destructive">{error.message}</p>}
            <p id="idle-minutes-hint" className="page-description">{t('session.settings.hint', { count: data.defaultMinutes })}</p>
          </div>
          {save.isError && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(save.error, t('session.settings.error'))}</p>}
          {save.isSuccess && <p role="status" className="text-sm text-success">{t('session.settings.saved')}</p>}
          <Button type="submit" disabled={pending} className="w-full sm:w-auto">
            {t(pending ? 'session.settings.saving' : 'session.settings.save')}
          </Button>
        </form>
      </CardContent>
    </Card>}
  </section>;
}
