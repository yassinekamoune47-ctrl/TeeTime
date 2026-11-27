import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import type { CompetitionTimeZone } from '@/features/tournaments/competition-rules';
import { tournamentApi } from '@/api/endpoints/tournament.api';
import { useSingleSubmit } from '@/features/tournaments/hooks';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  EMPTY_TOURNAMENT_FORM_VALUES,
  validateTournamentForm,
  type TournamentFormImage,
  type TournamentFormValues,
} from '@/features/manager/lib/tournamentForm';

interface TournamentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: TournamentFormValues, image: TournamentFormImage, timeZone: CompetitionTimeZone) => Promise<void>;
  isSaving?: boolean;
  error?: unknown;
  initialValues?: TournamentFormValues;
  initialImageUrl?: string;
}

function FieldError({ message, id }: { message?: string; id?: string }) {
  if (!message) return null;
  return <p id={id} role="alert" className="text-xs text-destructive">{message}</p>;
}

function TournamentForm({
  initialValues,
  initialImageUrl,
  onSubmit,
  onCancel,
  isSaving,
}: {
  initialValues?: TournamentFormValues;
  initialImageUrl?: string;
  onSubmit: (values: TournamentFormValues, image: TournamentFormImage, timeZone: CompetitionTimeZone) => Promise<void>;
  isSaving?: boolean;
  onCancel: () => void;
}) {
  const { t } = useTranslation('app');
  const { t: tt } = useTranslation('tournaments');
  const submit = useSingleSubmit();
  const { control, register, handleSubmit, setError, setValue, formState: { errors } } = useForm<TournamentFormValues>({
    defaultValues: initialValues ?? EMPTY_TOURNAMENT_FORM_VALUES,
  });
  const clubId = useWatch({ control, name: 'clubId' });
  const courseId = useWatch({ control, name: 'courseId' });
  const timeZone = useQuery({ queryKey: ['tournament-time-zone'], queryFn: tournamentApi.timeZone, staleTime: Infinity });
  const venues = useQuery({ queryKey: ['tournament-venues'], queryFn: tournamentApi.venues });
  const courses = venues.data?.courses.filter(course => String(course.club_id) === clubId) ?? [];
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>(initialImageUrl ?? '');
  useEffect(() => () => { if (imagePreview.startsWith('blob:')) URL.revokeObjectURL(imagePreview); }, [imagePreview]);

  const save = handleSubmit(values => {
    const zone = timeZone.data;
    if (!zone) return;
    const nextErrors = validateTournamentForm(values, !initialValues, zone);
    for (const [field, message] of Object.entries(nextErrors)) setError(field as keyof TournamentFormValues, { message: tt(message) });
    if (Object.keys(nextErrors).length > 0 || isSaving) return;
    return submit(() => onSubmit(values, {
      imageUrl: initialImageUrl,
      imageFile: imageFile ?? undefined,
    }, zone));
  });

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <fieldset disabled={isSaving} className="space-y-4">
        {!initialValues && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" {...register('testData')} />
          {tt('mvpForm.testData')}
        </label>}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tournament-name" className="text-sm text-brand-green">{t('manageTournaments.form.name')}</Label>
          <Input id="tournament-name" {...register('name')} aria-invalid={!!errors.name} placeholder={t('manageTournaments.form.namePlaceholder')} />
          <FieldError message={errors.name?.message} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tournament-description">{t('manageTournaments.form.description')}</Label>
          <textarea id="tournament-description" {...register('description')} placeholder={t('manageTournaments.form.descriptionPlaceholder')} rows={3} className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-primary" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tournament-location">{t('manageTournaments.form.location')}</Label>
            <Input id="tournament-location" {...register('location')} aria-invalid={!!errors.location} placeholder={t('manageTournaments.form.locationPlaceholder')} />
            <FieldError message={errors.location?.message} />
          </div>
        </div>
        <RequestState loading={venues.isPending} error={venues.error} retry={venues.refetch} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="tournament-club">Golf club</Label>
            <NativeSelect id="tournament-club" value={clubId} disabled={!venues.data?.clubs.length} aria-invalid={!!errors.clubId}
              {...register('clubId', { onChange: () => setValue('courseId', '', { shouldDirty: true }) })}>
              <option value="">Choisir un club</option>
              {venues.data?.clubs.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
            </NativeSelect>
            <FieldError message={errors.clubId?.message} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tournament-course">{tt('mvpForm.courseName')}</Label>
            <NativeSelect id="tournament-course" value={courseId} disabled={!courses.length} aria-invalid={!!errors.courseId}
              {...register('courseId')}>
              <option value="">Choisir un parcours</option>
              {courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
            </NativeSelect>
            <FieldError message={errors.courseId?.message} />
          </div>
        </div>
        {venues.data && !venues.data.clubs.length && <p role="status" className="text-sm text-muted-foreground">Aucun club actif disponible.</p>}
        {venues.data && clubId && !courses.length && <p role="status" className="text-sm text-muted-foreground">Aucun parcours actif disponible pour ce club.</p>}
        <p className="text-xs text-muted-foreground">{tt('mvpForm.dateHint')}</p>
        <RequestState loading={timeZone.isPending} error={timeZone.error} retry={timeZone.refetch} />
        {(['date', 'registrationOpensAt', 'registrationClosesAt'] as const).map(field => <div key={field} className="flex flex-col gap-1.5">
          <Label htmlFor={`tournament-${field}`}>{field === 'date' ? t('manageTournaments.form.date') : tt(`mvpForm.${field}`)}</Label>
          <Input id={`tournament-${field}`} type="datetime-local" disabled={!timeZone.data} {...register(field)} aria-invalid={!!errors[field]}
            aria-describedby={errors[field] ? `tournament-${field}-error` : undefined} />
          <FieldError id={`tournament-${field}-error`} message={errors[field]?.message} />
        </div>)}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tournament-fee">{tt('dialog.entryFee')}</Label>
            <Input id="tournament-fee" type="number" min="0" step="0.01" {...register('entryFee')} aria-invalid={!!errors.entryFee} />
            <FieldError message={errors.entryFee?.message} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tournament-capacity">{t('manageTournaments.form.maxParticipants')}</Label>
            <Input id="tournament-capacity" type="number" min="1" step="1" {...register('maxParticipants')} aria-invalid={!!errors.maxParticipants} />
            <FieldError message={errors.maxParticipants?.message} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{tt('mvpForm.capacityHint')}</p>
        <p className="text-sm text-brand-green">{tt('payments.offline')}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tournament-image">{t('manageTournaments.form.image')}</Label>
          <Input id="tournament-image" type="file" accept="image/*" onChange={event => {
            const file = event.target.files?.[0];
            setImageFile(file ?? null);
            setImagePreview(file ? URL.createObjectURL(file) : initialImageUrl ?? '');
          }} />
          {imagePreview && <img src={imagePreview} alt={t('manageTournaments.form.image')} className="mt-2 h-32 w-full rounded object-cover" />}
        </div>
      </fieldset>

      {!initialValues && (
        <p className="rounded-lg border border-border bg-muted/10 p-3 text-xs text-muted-foreground">
          {t('manageTournaments.form.draftNotice')}
        </p>
      )}

      <div className="flex gap-2 pt-2">
        <Button type="button" variant="outline" disabled={isSaving} className="flex-1 border-border" onClick={onCancel}>
          {t('manageTournaments.form.cancel')}
        </Button>
        <Button type="submit" disabled={isSaving || !courses.length || !timeZone.data} aria-busy={isSaving} className="flex-1">
          {t('manageTournaments.form.save')}
        </Button>
      </div>
    </form>
  );
}

export default function TournamentFormDialog({ open, onOpenChange, onSubmit, initialValues, initialImageUrl, isSaving, error }: TournamentFormDialogProps) {
  const { t } = useTranslation('app');
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const title = initialValues ? t('manageTournaments.form.editTitle') : t('manageTournaments.form.createTitle');
  const form = open && (
    <TournamentForm
      key={`${initialValues?.name ?? 'new'}-${open}`}
      initialValues={initialValues}
      initialImageUrl={initialImageUrl}
      onSubmit={onSubmit}
      isSaving={isSaving}
      onCancel={() => onOpenChange(false)}
    />
  );

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md bg-surface max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-bold text-brand-green">{title}</DialogTitle>
          </DialogHeader>
          <RequestState error={error} />
          {form}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[90vh] bg-surface">
        <DrawerHeader>
          <DrawerTitle className="font-serif text-lg font-bold text-brand-green">{title}</DrawerTitle>
        </DrawerHeader>
        <div className="overflow-y-auto px-4 pb-6 max-h-[75vh]"><RequestState error={error} />{form}</div>
      </DrawerContent>
    </Drawer>
  );
}
