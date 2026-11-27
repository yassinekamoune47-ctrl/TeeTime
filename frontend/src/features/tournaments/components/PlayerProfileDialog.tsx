import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { getValidationFieldError } from '@/lib/apiError';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import { useSingleSubmit } from '@/features/tournaments/hooks';
import type { ApexPlayer } from '@/features/tournaments/types';

type Profile = Pick<ApexPlayer, 'firstName' | 'lastName' | 'gender'> & { phoneNumber: string };
type FormValues = Omit<Profile, 'gender'> & { gender: Profile['gender'] | '' };

export default function PlayerProfileDialog({ player, pending, error, onSave, onClose }: {
  player: Pick<ApexPlayer, 'firstName' | 'lastName' | 'email' | 'phoneNumber'> & { gender?: FormValues['gender'] | null };
  pending: boolean;
  error: unknown;
  onSave: (data: Partial<Profile>) => Promise<unknown>;
  onClose: () => void;
}) {
  const id = useId();
  const submit = useSingleSubmit();
  const { register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty } } = useForm<FormValues>({
    defaultValues: {
      firstName: player.firstName,
      lastName: player.lastName,
      phoneNumber: player.phoneNumber ?? '',
      gender: player.gender ?? '',
    },
  });
  const fieldError = (field: keyof FormValues) => errors[field]?.message ?? getValidationFieldError(error, field);

  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Modifier le profil du joueur</DialogTitle>
        <DialogDescription className="break-all">{player.email} · Adresse e-mail non modifiable</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={handleSubmit(values => {
        if (dirtyFields.gender && !values.gender) {
          setError('gender', { message: 'Sélectionnez un genre.' }, { shouldFocus: true });
          return;
        }
        if (!isDirty || pending) return;
        return submit(() => onSave({
          ...(dirtyFields.firstName && { firstName: values.firstName }),
          ...(dirtyFields.lastName && { lastName: values.lastName }),
          ...(dirtyFields.phoneNumber && { phoneNumber: values.phoneNumber }),
          ...(dirtyFields.gender && values.gender && { gender: values.gender }),
        }));
      })}>
        <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
          {([['firstName', 'Prénom'], ['lastName', 'Nom'], ['phoneNumber', 'Numéro de téléphone']] as const).map(([field, label]) => {
            const message = fieldError(field);
            return <div key={field} className="space-y-2">
              <Label htmlFor={`${id}-${field}`}>{label}</Label>
              <Input {...register(field)} id={`${id}-${field}`} type={field === 'phoneNumber' ? 'tel' : 'text'}
                maxLength={field === 'phoneNumber' ? 50 : 100} aria-invalid={!!message}
                aria-describedby={message ? `${id}-${field}-error` : undefined} />
              {message && <p id={`${id}-${field}-error`} role="alert" className="text-xs text-destructive">{message}</p>}
            </div>;
          })}
          <div className="space-y-2">
            <Label htmlFor={`${id}-gender`}>Genre</Label>
            <NativeSelect {...register('gender')} id={`${id}-gender`} className="w-full"
              aria-invalid={!!fieldError('gender')} aria-describedby={fieldError('gender') ? `${id}-gender-error` : undefined}>
              <option value="">Sélectionner un genre</option>
              <option value="MALE">Homme</option>
              <option value="FEMALE">Femme</option>
            </NativeSelect>
            {fieldError('gender') && <p id={`${id}-gender-error`} role="alert" className="text-xs text-destructive">{fieldError('gender')}</p>}
          </div>
        </fieldset>
        <RequestState error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={!isDirty || pending} aria-busy={pending}>{pending ? 'Enregistrement…' : 'Enregistrer'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
