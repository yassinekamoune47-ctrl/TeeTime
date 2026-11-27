import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { guestSchema } from '@/features/tournaments/utils';
import { useSingleSubmit } from '@/features/tournaments/hooks';
import type { GuestInput } from '@/features/tournaments/types';

type GuestValues = Omit<GuestInput, 'currentHandicap' | 'gender'> & { currentHandicap: string; gender: '' | GuestInput['gender'] };
type GuestInitial = Omit<GuestInput, 'email' | 'phoneNumber'> & { email?: string | null; phoneNumber?: string | null };

export default function GuestForm({ pending, initial, submitLabel, onSave }: { pending: boolean; initial?: GuestInitial; submitLabel?: string; onSave: (data: GuestInput) => Promise<unknown> }) {
  const { t } = useTranslation('tournaments');
  const id = useId();
  const submit = useSingleSubmit();
  const { register, control, handleSubmit, setError, formState: { errors } } = useForm<GuestValues>({
    defaultValues: initial ? {
      ...initial,
      currentHandicap: String(initial.currentHandicap),
      email: initial.email ?? '',
      phoneNumber: initial.phoneNumber ?? '',
    } : { firstName: '', lastName: '', gender: '', currentHandicap: '', email: '', phoneNumber: '' },
  });
  return <form onSubmit={handleSubmit(values => {
    const parsed = guestSchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof GuestValues;
        setError(field, { message: field === 'currentHandicap' ? t('registration.handicapError') : t(issue.message) });
      }
      return;
    }
    return submit(() => onSave({ ...parsed.data, currentHandicap: Number(parsed.data.currentHandicap), email: parsed.data.email || undefined, phoneNumber: parsed.data.phoneNumber || undefined }));
  })} className="space-y-4">
    <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
      {(['firstName', 'lastName', 'email', 'phoneNumber', 'currentHandicap'] as const).map(field => <div key={field} className="space-y-2">
        <Label htmlFor={`${id}-${field}`}>{t(`registration.${field === 'phoneNumber' ? 'phone' : field}`)}</Label>
        <Input id={`${id}-${field}`} {...register(field)} type={field === 'currentHandicap' ? 'number' : field === 'email' ? 'email' : field === 'phoneNumber' ? 'tel' : 'text'}
          min={field === 'currentHandicap' ? 0 : undefined} max={field === 'currentHandicap' ? 18 : undefined} step={field === 'currentHandicap' ? 0.1 : undefined}
          aria-invalid={!!errors[field]} />
        {errors[field] && <p role="alert" className="text-xs text-destructive">{errors[field]?.message}</p>}
      </div>)}
      <div className="space-y-2">
        <Label htmlFor={`${id}-gender`}>{t('registration.gender')}</Label>
        <Controller control={control} name="gender" render={({ field }) => <Select value={field.value} onValueChange={field.onChange}>
          <SelectTrigger id={`${id}-gender`} className="w-full" aria-invalid={!!errors.gender}><SelectValue>{field.value ? t(`registration.${field.value}`) : t('registration.chooseGender')}</SelectValue></SelectTrigger>
          <SelectContent>{(['MALE', 'FEMALE'] as const).map(gender => <SelectItem key={gender} value={gender}>{t(`registration.${gender}`)}</SelectItem>)}</SelectContent>
        </Select>} />
        {errors.gender && <p role="alert" className="text-xs text-destructive">{errors.gender.message}</p>}
      </div>
    </fieldset>
    <p className="text-xs text-muted-foreground">{t('registration.handicapHint')}</p>
    <Button type="submit" disabled={pending}>{pending ? t('registration.saving') : submitLabel ?? t('registration.save')}</Button>
  </form>;
}
