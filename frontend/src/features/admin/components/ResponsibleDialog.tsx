import { useEffect, type FormEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import {
  useChangeResponsibleStatus,
  useCreateResponsible,
  useReassignResponsible,
  useResetResponsiblePassword,
  useUpdateResponsible,
} from '@/features/admin/hooks/useResponsibles.ts';
import type { Responsible, ResponsibleClub } from '@/features/admin/types/responsible.types.ts';

interface FormValues {
  clubId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  temporaryPassword: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  responsible: Responsible | null;
  clubs: ResponsibleClub[];
  defaultClubId?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ResponsibleDialog({ open, onOpenChange, mode, responsible, clubs, defaultClubId }: Props) {
  const desktop = useMediaQuery('(min-width: 768px)');
  const isEdit = mode === 'edit' && responsible !== null;

  const create = useCreateResponsible();
  const update = useUpdateResponsible(responsible?.id ?? '');
  const reassign = useReassignResponsible(responsible?.id ?? '');
  const changeStatus = useChangeResponsibleStatus(responsible?.id ?? '');
  const resetPassword = useResetResponsiblePassword(responsible?.id ?? '');

  const { register, handleSubmit, reset, control, setValue, setError, clearErrors, formState: { errors } } = useForm<FormValues>({
    defaultValues: { clubId: '', firstName: '', lastName: '', email: '', phone: '', temporaryPassword: '' },
  });
  const selectedClubId = useWatch({ control, name: 'clubId' });

  useEffect(() => {
    if (!open) return;
    reset({
      clubId: isEdit ? (responsible?.club?.id ?? '') : (defaultClubId ?? clubs.find((club) => !club.status || club.status === 'ACTIVE')?.id ?? ''),
      firstName: responsible?.firstName ?? '',
      lastName: responsible?.lastName ?? '',
      email: responsible?.email ?? '',
      phone: responsible?.phoneNumber ?? '',
      temporaryPassword: '',
    });
  }, [open, isEdit, responsible, defaultClubId, clubs, reset]);

  const save = handleSubmit((values) => {
    if (!values.clubId) {
      setError('clubId', { type: 'required', message: 'Sélectionnez un club.' });
      return;
    }
    clearErrors('clubId');
    const payload = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
    };

    if (isEdit && responsible) {
      const clubChanged = Boolean(values.clubId && values.clubId !== responsible.club?.id);
      update.mutate(payload, {
        onSuccess: () => {
          if (clubChanged) {
            reassign.mutate(values.clubId, { onSuccess: () => onOpenChange(false) });
          } else {
            onOpenChange(false);
          }
        },
      });
      return;
    }

    create.mutate({
      clubId: values.clubId,
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
      phone: payload.phone || undefined,
      temporaryPassword: values.temporaryPassword,
      status: 'ACTIVE',
    }, { onSuccess: () => onOpenChange(false) });
  });

  const submitPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('newPassword') as HTMLInputElement | null;
    const value = input?.value ?? '';
    if (value.length < 12) return;
    resetPassword.mutate(value, { onSuccess: () => { event.currentTarget.reset(); } });
  };

  if (!open) return null;

  const title = isEdit ? 'Gérer le responsable' : 'Créer un responsable';
  const description = isEdit
    ? 'Modifiez ses coordonnées, son affectation et son accès à la plateforme.'
    : 'Le compte sera rattaché exclusivement au club choisi.';

  const body = (
    <div className="space-y-5">
      <form onSubmit={save} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="responsible-club">Club affecté</Label>
          <Select value={selectedClubId} onValueChange={(value) => { if (!value) return; setValue('clubId', value, { shouldValidate: true }); clearErrors('clubId'); }}>
            <SelectTrigger id="responsible-club" className="w-full border-border" aria-invalid={Boolean(errors.clubId)}>
              <SelectValue>{(id) => id ? clubs.find((club) => String(club.id) === String(id))?.name ?? 'Club indisponible' : 'Choisir un club'}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {clubs.map((club) => (
                <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.clubId && <p className="text-xs text-destructive">Sélectionnez un club.</p>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="responsible-first-name">Prénom</Label>
            <Input id="responsible-first-name" autoComplete="given-name" maxLength={120} aria-invalid={Boolean(errors.firstName)} {...register('firstName', { required: true })} />
            {errors.firstName && <p className="text-xs text-destructive">Le prénom est requis.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="responsible-last-name">Nom</Label>
            <Input id="responsible-last-name" autoComplete="family-name" maxLength={120} aria-invalid={Boolean(errors.lastName)} {...register('lastName', { required: true })} />
            {errors.lastName && <p className="text-xs text-destructive">Le nom est requis.</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="responsible-email">Adresse e-mail</Label>
          <Input id="responsible-email" type="email" autoComplete="email" maxLength={255} aria-invalid={Boolean(errors.email)} {...register('email', { required: true, pattern: EMAIL_PATTERN })} />
          {errors.email && <p className="text-xs text-destructive">Saisissez une adresse e-mail valide.</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="responsible-phone">Téléphone</Label>
          <Input id="responsible-phone" type="tel" autoComplete="tel" maxLength={50} {...register('phone')} />
        </div>

        {!isEdit && (
          <div className="space-y-1.5">
            <Label htmlFor="responsible-temporary-password">Mot de passe temporaire</Label>
            <Input id="responsible-temporary-password" type="password" autoComplete="new-password" minLength={12} maxLength={255} aria-invalid={Boolean(errors.temporaryPassword)} {...register('temporaryPassword', { required: true, minLength: 12 })} />
            {errors.temporaryPassword
              ? <p className="text-xs text-destructive">12 caractères minimum.</p>
              : <p className="text-xs text-muted-foreground">Communiquez-le au responsable par un canal sûr.</p>}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button type="submit" disabled={create.isPending || update.isPending || reassign.isPending} aria-busy={create.isPending || update.isPending || reassign.isPending}>
            {create.isPending || update.isPending || reassign.isPending ? 'Enregistrement…' : isEdit ? 'Enregistrer' : 'Créer le responsable'}
          </Button>
        </DialogFooter>
      </form>

      {isEdit && responsible && <>
        <Separator />
        <form onSubmit={submitPassword} className="space-y-2">
          <Label htmlFor="responsible-new-password">Nouveau mot de passe temporaire</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="responsible-new-password" name="newPassword" type="password" autoComplete="new-password" placeholder="12 caractères minimum" minLength={12} maxLength={255} />
            <Button type="submit" variant="outline" disabled={resetPassword.isPending}>{resetPassword.isPending ? 'Réinitialisation…' : 'Réinitialiser'}</Button>
          </div>
          <p className="text-xs text-muted-foreground">La réinitialisation déconnecte toutes les sessions du responsable.</p>
        </form>
        <Separator />
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Compte {responsible.status === 'ACTIVE' ? 'actif' : 'inactif'}</p>
            <p className="text-xs text-muted-foreground">Un compte inactif ne peut plus accéder à son espace.</p>
          </div>
          <Button
            type="button"
            variant={responsible.status === 'ACTIVE' ? 'destructive' : 'outline'}
            disabled={changeStatus.isPending}
            aria-busy={changeStatus.isPending}
            onClick={() => changeStatus.mutate(responsible.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}
          >
            {responsible.status === 'ACTIVE' ? 'Désactiver' : 'Réactiver'}
          </Button>
        </div>
      </>}
    </div>
  );

  return desktop ? (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-lg font-bold text-brand-green">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  ) : (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92dvh]">
        <DrawerHeader><DrawerTitle className="font-serif text-lg font-bold text-brand-green">{title}</DrawerTitle></DrawerHeader>
        <div className="overflow-y-auto px-4 pb-6">{body}</div>
      </DrawerContent>
    </Drawer>
  );
}

