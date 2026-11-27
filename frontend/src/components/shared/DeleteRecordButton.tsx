import { useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { api } from '@/api/apiConfig';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getApiErrorMessage } from '@/lib/apiError';
import { TOURNAMENT_STATUS_KEYS } from '@/lib/constants';
import { ENTRY_LABELS } from '@/features/tournaments/competition-rules';

type TournamentDeletionPlan = {
  items: { type: string; id: number; name?: string; status?: string }[];
  registrationCount: number;
  blockers: string[];
  token: string;
};

export function DeleteRecordButton({ name, endpoint, refresh, onDeleted, onArchive, onSuspend, disabled, preserveHistory = false, tournamentPreview = false, participantPreview = false }: {
  name: string;
  endpoint: string;
  refresh: QueryKey[];
  onDeleted?: () => void;
  onArchive?: () => void;
  onSuspend?: () => Promise<unknown>;
  disabled?: boolean;
  preserveHistory?: boolean;
  tournamentPreview?: boolean;
  participantPreview?: boolean;
}) {
  const { t } = useTranslation('app');
  const { t: tournamentLabel } = useTranslation('tournaments');
  const statusLabel = (type: string, status: string) => {
    if (type === 'tournaments' && Object.hasOwn(TOURNAMENT_STATUS_KEYS, status)) {
      return tournamentLabel(`status.${TOURNAMENT_STATUS_KEYS[status as keyof typeof TOURNAMENT_STATUS_KEYS]}`);
    }
    if ((type === 'registrations' || type === 'competition_entries') && Object.hasOwn(ENTRY_LABELS, status)) {
      return ENTRY_LABELS[status as keyof typeof ENTRY_LABELS];
    }
    if (type === 'users' && (status === 'ACTIVE' || status === 'SUSPENDED')) return t(`users.status.${status}`);
    if (type === 'guests' && (status === 'ACTIVE' || status === 'ARCHIVED')) {
      return tournamentLabel(status === 'ACTIVE' ? 'registration.active' : 'registration.archived');
    }
    return undefined;
  };
  const labels = preserveHistory ? 'cancellation' : 'deletion';
  const [open, setOpen] = useState(false);
  const [confirmedToken, setConfirmedToken] = useState<string | null>(null);
  const client = useQueryClient();
  const needsPreview = tournamentPreview || participantPreview;
  const preview = useQuery({
    queryKey: ['tournament-deletion-preview', endpoint],
    queryFn: () => api.get<{ data: TournamentDeletionPlan | null }>(endpoint + '/deletion-preview').then(response => response.data.data),
    enabled: needsPreview && open,
    retry: false,
    staleTime: 0,
  });
  const plan = needsPreview ? preview.data : null;
  const awaitingPreview = needsPreview && (!preview.isSuccess || preview.isFetching);
  const hasHistory = participantPreview && !!plan?.registrationCount;
  const refreshLists = () => Promise.all(refresh.map(queryKey => client.invalidateQueries({ queryKey })));
  const suspension = useMutation({
    mutationFn: onSuspend,
    onSuccess: async () => {
      await refreshLists();
      setOpen(false);
      toast.success(t('deletion.suspended', { name }));
    },
  });
  const mutation = useMutation({
    mutationFn: () => api.delete(endpoint, { data: plan ? { confirmed: true, token: plan.token } : undefined }),
    onSuccess: async () => {
      setOpen(false);
      onDeleted?.();
      await refreshLists();
      toast.success(t(`${labels}.success`, { name }));
    },
    onError: async error => {
      if (!participantPreview) {
        toast.error(getApiErrorMessage(error, t(`${labels}.error`)));
        return;
      }
      setConfirmedToken(null);
      await preview.refetch();
    },
  });
  const busy = mutation.isPending || suspension.isPending;
  return <>
    <Button type="button" variant="destructive" disabled={disabled} onClick={() => {
      mutation.reset(); suspension.reset(); setConfirmedToken(null); setOpen(true);
    }}>
      {t(`${labels}.action`)}
    </Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent className="max-h-[85vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>{t(`${labels}.title`, { name })}</DialogTitle>
          <DialogDescription>{t(participantPreview ? 'deletion.participantDescription' : `${labels}.description`)}</DialogDescription>
        </DialogHeader>
        {needsPreview && preview.isFetching && <p role="status">{t(participantPreview ? 'deletion.checkingParticipant' : 'deletion.checking')}</p>}
        {needsPreview && preview.error && <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{getApiErrorMessage(preview.error, t('deletion.error'))}</p>
          <Button type="button" variant="outline" disabled={preview.isFetching || busy} onClick={() => void preview.refetch()}>{t('deletion.retry')}</Button>
        </div>}
        {plan && !awaitingPreview && <>
          {participantPreview && plan.blockers.length === 0 && <p className="text-sm text-destructive">{t('deletion.participantWarning')}</p>}
          {participantPreview && plan.blockers.length === 0 && plan.items[0]?.type === 'users' && <p className="text-sm">{t('deletion.playerCleanup')}</p>}
          <p className="text-sm">{t('deletion.registrationCount', { count: plan.registrationCount })}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">{plan.items.map(item => {
            const status = item.status && statusLabel(item.type, item.status);
            return <li className="wrap-anywhere" key={item.type + ':' + item.id}>
              {t('deletion.types.' + item.type)} #{item.id}{item.name && ' / ' + item.name}{status && ' / ' + status}
            </li>;
          })}</ul>
          {plan.blockers.length > 0 ? <div role="alert" className="space-y-2 text-sm text-destructive">
            <ul className="list-disc space-y-1 pl-5">{plan.blockers.map(reason => <li key={reason}>{reason}</li>)}</ul>
          </div> : <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={confirmedToken === plan.token} disabled={busy}
              onChange={event => setConfirmedToken(event.target.checked ? plan.token : null)} />
            {t(participantPreview ? 'deletion.confirmParticipant' : 'deletion.confirmTournament')}
          </label>}
          {hasHistory && !onSuspend && <p className="text-sm text-muted-foreground">{t('deletion.alreadySuspended')}</p>}
        </>}
        {suspension.error && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(suspension.error, t('deletion.suspendError'))}</p>}
        {mutation.error && !hasHistory && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(mutation.error, t(`${labels}.error`))}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t('deletion.cancel')}</Button>
          {onArchive && (!!plan?.blockers.length || mutation.isError) && <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => {
            setOpen(false);
            onArchive();
          }}>Archiver</Button>}
          {hasHistory ? onSuspend && <Button type="button" disabled={busy || awaitingPreview} aria-busy={suspension.isPending}
            onClick={() => suspension.mutate()}>{t(suspension.isPending ? 'deletion.suspending' : 'deletion.suspend')}</Button>
            : <Button type="button" variant="destructive"
              disabled={busy || awaitingPreview || !!plan?.blockers.length || (!!plan && confirmedToken !== plan.token)}
              aria-busy={mutation.isPending}
              onClick={() => mutation.mutate()}>{mutation.isPending && needsPreview ? t('deletion.deletingTournament') : t(`${labels}.action`)}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
