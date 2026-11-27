import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import type { AddParticipantInput } from '@/features/tournaments/types';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import GuestForm from '@/features/tournaments/components/GuestForm';
import { ApexPagination, RequestState } from '@/features/tournaments/components/RegistrationTools';
import { useAddParticipant, useApexGuests, useApexPlayers, useDebouncedSearch, useSingleSubmit } from '@/features/tournaments/hooks';
import { handicapSchema } from '@/features/tournaments/utils';

export default function AddParticipantDialog({ tournamentId, paid = false, late = false, invite, onClose }: {
  tournamentId: string; paid?: boolean; late?: boolean;
  invite?: (data: AddParticipantInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation('tournaments');
  const [mode, setMode] = useState<'existingPlayer' | 'existingGuest' | 'newGuest'>('existingPlayer');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [review, setReview] = useState<{ data: AddParticipantInput; name: string } | null>(null);
  const confirmation = useForm<{ reason: string }>({ defaultValues: { reason: '' } });
  const q = useDebouncedSearch(search);
  const players = useApexPlayers(q, mode === 'existingPlayer', page);
  const guests = useApexGuests(q, mode === 'existingGuest', page);
  const query = mode === 'existingPlayer' ? players : guests;
  const people = mode === 'existingGuest' ? (guests.data ?? []).filter(guest => guest.active) : (players.data ?? []);
  const mutation = useAddParticipant();
  const invitation = useMutation({ mutationFn: (data: AddParticipantInput) => invite?.(data) ?? Promise.resolve() });
  const pending = mutation.isPending || invitation.isPending;
  const submit = useSingleSubmit();
  const { register, control, handleSubmit, reset, setError, formState: { errors } } = useForm<{ personId: string; handicapEvent: string }>({ defaultValues: { personId: '', handicapEvent: '' } });
  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent className="max-h-[85vh] overflow-y-auto bg-surface sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{t(review ? 'lateAddition.confirm' : 'registration.add')}</DialogTitle>
        <DialogDescription>{t(late ? 'lateAddition.description' : paid ? 'payments.offline' : 'registration.free')}</DialogDescription>
      </DialogHeader>
      <div hidden={review !== null} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(['existingPlayer', 'existingGuest', 'newGuest'] as const).map(value => <Button key={value} disabled={mutation.isPending} variant={mode === value ? 'default' : 'outline'} aria-pressed={mode === value} onClick={() => { setMode(value); reset(); setSearch(''); setPage(0); mutation.reset(); }}>{t(`registration.${value}`)}</Button>)}
      </div>
      {mode === 'newGuest' ? <GuestForm pending={pending} submitLabel={t('lateAddition.review')} onSave={async guest => {
        setReview({ data: { guest }, name: `${guest.firstName} ${guest.lastName}` });
      }} /> : <form className="space-y-4" onSubmit={handleSubmit(values => {
        const person = people.find(item => item.id === values.personId);
        if (!person) { setError('personId', { message: t('registration.selectionRequired') }); return; }
        const override = values.handicapEvent.trim();
        if ((override && !handicapSchema.safeParse(override).success) || (!override && person.currentHandicap == null)) {
          setError('handicapEvent', { message: t('registration.handicapError') }); return;
        }
        setReview({
          data: {
            ...(mode === 'existingPlayer' ? { userId: person.id } : { guestId: person.id }),
            ...(override ? { handicapEvent: Number(override) } : {}),
          },
          name: `${person.firstName} ${person.lastName}`,
        });
      })}>
        <Label htmlFor="participant-search">{t('registration.search')}</Label>
        <Input id="participant-search" value={search} onChange={event => { setSearch(event.target.value); setPage(0); reset(); }} />
        <RequestState loading={query.isPending} error={query.error} retry={query.refetch} empty={people.length === 0} />
        <ApexPagination page={page} onChange={value => { setPage(value); reset(); }} count={query.data?.length ?? 0} busy={query.isFetching || pending || q !== search.trim()} />
        <div className="space-y-2">
          <Label htmlFor="participant-person">{t('registration.selectPerson')}</Label>
          <Controller control={control} name="personId" render={({ field }) => <Select value={field.value} onValueChange={field.onChange}
            items={people.map(person => ({ value: person.id, label: `${person.firstName} ${person.lastName} · ${person.email || '—'} · HCP ${person.currentHandicap ?? '—'}` }))}>
            <SelectTrigger id="participant-person" className="w-full" disabled={query.isFetching || pending} aria-invalid={!!errors.personId}><SelectValue placeholder={t('registration.selectPerson')} /></SelectTrigger>
            <SelectContent>{people.map(person => <SelectItem key={person.id} value={person.id}>{person.firstName} {person.lastName} · {person.email || '—'} · HCP {person.currentHandicap ?? '—'}</SelectItem>)}</SelectContent>
          </Select>} />
          {errors.personId && <p role="alert" className="text-xs text-destructive">{errors.personId.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="participant-override">{t('registration.override')}</Label>
          <Input id="participant-override" type="number" min="0" max="18" step="0.1" {...register('handicapEvent')} aria-invalid={!!errors.handicapEvent} />
          <p className="text-xs text-muted-foreground">{t('registration.overrideHint')}</p>
          {errors.handicapEvent && <p role="alert" className="text-xs text-destructive">{errors.handicapEvent.message}</p>}
        </div>
        <Button type="submit" disabled={pending || query.isFetching || query.isError}>{t('lateAddition.review')}</Button>
      </form>}
      </div>
      {review && <form className="space-y-4" aria-busy={pending} onSubmit={confirmation.handleSubmit(({ reason }) => submit(async () => {
        const data = { ...review.data, ...(reason.trim() ? { reason: reason.trim() } : {}) };
        if (invite) {
          await invitation.mutateAsync(data);
          toast.success(t('lateAddition.success'));
        } else {
          await mutation.mutateAsync({ id: tournamentId, data });
        }
        onClose();
      }))}>
        <p className="break-words text-sm">{t('lateAddition.participant', { name: review.name })}</p>
        {late && <div className="space-y-2">
          <Label htmlFor="late-registration-reason">{t('lateAddition.reason')}</Label>
          <Textarea id="late-registration-reason" required maxLength={1000} disabled={pending}
            autoFocus aria-invalid={!!confirmation.formState.errors.reason} aria-describedby="late-registration-error"
            {...confirmation.register('reason', { validate: value => !!value.trim() || t('lateAddition.reasonRequired') })} />
          <p id="late-registration-error" role="alert" className="text-sm text-destructive">{confirmation.formState.errors.reason?.message}</p>
        </div>}
        <RequestState error={mutation.error ?? invitation.error} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={pending} onClick={() => {
            setReview(null);
            mutation.reset();
            invitation.reset();
          }}>{t('lateAddition.back')}</Button>
          <Button type="submit" disabled={pending} autoFocus={!late}>{t(pending ? 'registration.saving' : 'lateAddition.confirm')}</Button>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}
