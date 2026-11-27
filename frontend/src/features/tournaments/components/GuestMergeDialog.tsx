import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { ApexPagination, RegistrationBadge, RequestState } from '@/features/tournaments/components/RegistrationTools';
import { useApexPlayers, useDebouncedSearch, useGuestMergePreview, useMergeGuest, useSingleSubmit } from '@/features/tournaments/hooks';
import type { ApexGuest } from '@/features/tournaments/types';

export default function GuestMergeDialog({ guest, onClose, returnFocus }: {
  guest: ApexGuest;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
}) {
  const { t } = useTranslation('tournaments');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const { control, resetField, handleSubmit } = useForm<{ playerId: string }>({ defaultValues: { playerId: '' } });
  const playerId = useWatch({ control, name: 'playerId' });
  const q = useDebouncedSearch(search);
  const players = useApexPlayers(q, true, page);
  const preview = useGuestMergePreview();
  const merge = useMergeGuest();
  const submit = useSingleSubmit();
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const successHeading = useRef<HTMLHeadingElement>(null);
  const plan = preview.data;
  const result = merge.data;
  const pending = preview.isPending || merge.isPending;
  const searching = players.isFetching || q !== search.trim();

  useEffect(() => {
    if (result) successHeading.current?.focus();
    else if (plan) reviewHeading.current?.focus();
  }, [plan, result]);

  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent finalFocus={returnFocus} showCloseButton={!pending} className="bg-surface sm:max-w-xl" aria-busy={pending}>
      <DialogHeader className="pr-8">
        <DialogTitle>{t('guestMerge.title')}</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {t('guestMerge.description', { name: `${guest.firstName} ${guest.lastName}` })}
        </DialogDescription>
      </DialogHeader>
      {result ? <div className="space-y-4">
        <div role="status" className="space-y-1 rounded-xl border border-border bg-muted p-4">
          <h2 ref={successHeading} tabIndex={-1} className="font-semibold">{t('guestMerge.success')}</h2>
          <p>{t('guestMerge.transferred', { count: result.registrationCount })}</p>
          <p>{t('guestMerge.history')}</p>
        </div>
        <div className="flex justify-end"><Button onClick={onClose}>{t('guestMerge.close')}</Button></div>
      </div> : plan ? <div className="space-y-4">
        <div className="space-y-1">
          <h2 ref={reviewHeading} tabIndex={-1} className="font-semibold">{t('guestMerge.review')}</h2>
          <p className="wrap-anywhere">{t('guestMerge.destination', { name: plan.player.name })}</p>
          <p className="wrap-anywhere text-muted-foreground">{plan.player.email}</p>
        </div>
        {plan.registrations.length ? <ul className="divide-y divide-border rounded-xl border border-border" aria-label={t('guestMerge.registrations')}>
          {plan.registrations.map(item => <li key={`${item.type}:${item.id}`} className="flex flex-wrap items-start justify-between gap-2 p-3">
            <div className="min-w-0 wrap-anywhere">
              <p className="font-medium">{item.tournamentName}</p>
              <p className="text-xs text-muted-foreground">{t('guestMerge.reference', { reference: item.reference ?? `#${item.id}` })}</p>
            </div>
            <RegistrationBadge status={item.status} />
          </li>)}
        </ul> : <p className="rounded-xl border border-dashed border-border bg-muted p-3">{t('guestMerge.empty')}</p>}
        {!!plan.conflicts.length && <div role="alert" className="space-y-2 rounded-xl border border-destructive/30 bg-danger-surface p-3">
          <p className="font-medium">{t('guestMerge.conflict')}</p>
          <ul className="list-disc space-y-1 pl-5">
            {plan.conflicts.map(item => <li key={item.tournamentId} className="wrap-anywhere">{item.tournamentName}</li>)}
          </ul>
        </div>}
        <p className="text-muted-foreground">{t('guestMerge.history')}</p>
        <RequestState error={merge.error} />
        {merge.isError && <p>{t('guestMerge.refresh')}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={pending} onClick={() => { preview.reset(); merge.reset(); }}>{t('guestMerge.back')}</Button>
          <Button disabled={pending || !!plan.conflicts.length || merge.isError} onClick={() => void submit(() =>
            merge.mutateAsync({ guestId: guest.id, playerId: plan.player.id, token: plan.token }))}>
            {t(pending ? 'registration.saving' : 'guestMerge.confirm')}
          </Button>
        </div>
      </div> : <form className="space-y-4" onSubmit={handleSubmit(values => {
        if (!searching && players.data?.some(player => player.id === values.playerId)) {
          return submit(() => preview.mutateAsync({ guestId: guest.id, playerId: values.playerId }));
        }
      })}>
        <div className="space-y-2">
          <Label htmlFor="guest-merge-search">{t('guestMerge.search')}</Label>
          <Input id="guest-merge-search" type="search" autoFocus maxLength={100} value={search} disabled={pending} onChange={event => {
            setSearch(event.target.value);
            setPage(0);
            resetField('playerId');
            preview.reset();
          }} />
        </div>
        <RequestState loading={searching} error={players.error} retry={players.refetch} empty={!players.data?.length} />
        <div className="space-y-2">
          <Label htmlFor="guest-merge-player">{t('guestMerge.player')}</Label>
          <Controller control={control} name="playerId" render={({ field }) => <NativeSelect {...field}
            id="guest-merge-player" disabled={pending || searching || players.isError || !players.data?.length}
            onChange={event => { field.onChange(event); preview.reset(); }}>
            <option value="">{t('registration.selectPerson')}</option>
            {players.data?.map(player => <option key={player.id} value={player.id}>
              {player.firstName} {player.lastName} · {player.email}
            </option>)}
          </NativeSelect>} />
        </div>
        <ApexPagination page={page} count={players.data?.length ?? 0} busy={searching || pending} onChange={value => {
          setPage(value);
          resetField('playerId');
          preview.reset();
        }} />
        <RequestState loading={preview.isPending} error={preview.error} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>{t('guestMerge.close')}</Button>
          <Button type="submit" disabled={pending || searching || players.isError || !playerId}>{t('guestMerge.preview')}</Button>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}
