import { useRef } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { tournamentApi, type TournamentSearchParams } from '@/api/endpoints/tournament.api';
import { competitionApi, type ScoringConfiguration } from '@/features/tournaments/competition.api';
import { useAuthStore } from '@/features/auth/store';
import { getApiErrorMessage } from '@/lib/apiError';
import type { ApexGuest, RegistrationFilters } from '@/features/tournaments/types';

export const APEX_PAGE_SIZE = 50;

export function useTournamentIdentity() {
  return useAuthStore(s => `${s.user?.role ?? 'VISITOR'}:${s.user?.id ?? 'anonymous'}`);
}

export function useTournamentSearch(params: TournamentSearchParams) {
  const identity = useTournamentIdentity();
  return useQuery({
    queryKey: ['tournaments', 'manage', identity, params],
    queryFn: () => tournamentApi.search(params),
  });
}

export function usePublicTournamentSearch(params: TournamentSearchParams) {
  const identity = useTournamentIdentity();
  return useQuery({
    queryKey: ['tournaments', 'public', identity, params],
    queryFn: ({ signal }) => tournamentApi.publicSearch(params, signal),
    retry: false,
    refetchInterval: 30_000,
  });
}

export function useTournamentDetail(id: string | undefined, enabled = true) {
  const identity = useTournamentIdentity();
  const { i18n } = useTranslation();
  return useQuery({
    queryKey: ['tournaments', 'detail', identity, id, i18n.language],
    queryFn: () => tournamentApi.detail(id!),
    enabled: !!id && enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: (failureCount, error) => {
      if (isAxiosError(error) && error.response?.status === 404) return false;
      return failureCount < 2;
    },
    refetchInterval: query => query.state.status === 'error'
      && isAxiosError(query.state.error)
      && query.state.error.response?.status === 404 ? false : 15_000,
  });
}

export function usePublicParticipants(id: string, enabled: boolean, page: number) {
  const identity = useTournamentIdentity();
  const role = useAuthStore(s => s.user?.role);
  return useQuery({
    queryKey: ['tournaments', 'participants', identity, id, page],
    queryFn: () => tournamentApi.participants(id, { page, size: APEX_PAGE_SIZE }),
    enabled: enabled && (role === 'PLAYER' || role === 'ADMIN'),
  });
}

export function useTournamentLeaderboard(id: string, administrative = false, round?: number) {
  const identity = useTournamentIdentity();
  return useQuery({
    queryKey: ['tournaments', 'leaderboard', identity, id, administrative, round],
    staleTime: 1000,
    queryFn: async ({ signal }) => {
      try {
        return await (administrative ? tournamentApi.adminLeaderboard(id, signal, round) : tournamentApi.leaderboard(id, signal));
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) return null;
        throw error;
      }
    },
    retry: false,
    refetchIntervalInBackground: !administrative,
    refetchInterval: query => {
      const board = query.state.data;
      if (administrative && (query.state.status === 'error' || board === null)) return false;
      if (query.state.status === 'error' && board === undefined) return 3000;
      return board === null ? 30_000 : board?.pollIntervalMs ?? false;
    },
  });
}

export function useCompetitionScorecards(id: string, round?: number) {
  const identity = useTournamentIdentity();
  const client = useQueryClient();
  const configurationKey = ['d9-scoring', id, identity, 'configuration'];
  const cardsPrefix = ['d9-scoring', id, identity, 'cards'];
  const cardsKey = [...cardsPrefix, round];
  const configuration = useQuery({
    queryKey: configurationKey,
    queryFn: async ({ signal }) => {
      try {
        return await competitionApi.scoringConfiguration(id, signal);
      } catch (error) {
        // An unconfigured tournament is a valid, editable state, including during refetches.
        if (isAxiosError(error) && error.response?.status === 404) return null;
        throw error;
      }
    },
    retry: false,
    refetchInterval: query => query.state.status === 'success' && query.state.data?.state === 'LIVE' ? 15_000 : false,
  });
  const cards = useQuery({
    queryKey: cardsKey,
    queryFn: ({ signal }) => competitionApi.scorecards(id, signal, round),
    enabled: !!configuration.data,
    retry: false,
    staleTime: 5000,
    refetchInterval: query => query.state.status !== 'error' && configuration.data?.state === 'LIVE' ? 15_000 : false,
  });
  const generate = useMutation({
    mutationFn: () => competitionApi.generateScorecards(id),
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: cardsPrefix });
      for (const [key] of client.getQueriesData({ queryKey: cardsPrefix })) {
        const selected = key[cardsPrefix.length];
        client.setQueryData(key, selected == null ? result.scorecards : result.scorecards.filter(card => 'round' in card && card.round === selected));
      }
    },
    onError: async error => {
      if (isAxiosError(error) && [404, 409].includes(error.response?.status ?? 0)) {
        await client.invalidateQueries({ queryKey: configurationKey });
      }
    },
  });

  // Keep the mutation tied to its original round even if the observer has moved.
  const refreshCards = () => client.invalidateQueries({ queryKey: cardsKey, exact: true });
  const configurationSaved = async (saved: ScoringConfiguration) => {
    await client.cancelQueries({ queryKey: configurationKey, exact: true });
    client.setQueryData(configurationKey, saved);
  };
  return { configuration, cards, generate, refreshCards, configurationSaved };
}

export function useMyRegistrations() {
  const identity = useTournamentIdentity();
  const role = useAuthStore(s => s.user?.role);
  return useQuery({
    queryKey: ['tournaments', 'mine', identity],
    queryFn: async ({ signal }) => {
      const registrations = [];
      for (let page = 0; ; page++) {
        const batch = await tournamentApi.myRegistrations({ page, size: APEX_PAGE_SIZE }, signal);
        registrations.push(...batch);
        if (batch.length < APEX_PAGE_SIZE) return registrations;
      }
    },
    enabled: role === 'PLAYER',
  });
}

export function useAdminRegistrations(id: string, filters: RegistrationFilters, page: number) {
  const identity = useTournamentIdentity();
  const role = useAuthStore(s => s.user?.role);
  return useQuery({
    queryKey: ['tournaments', 'admin-participants', identity, id, filters, page],
    queryFn: () => tournamentApi.adminRegistrations(id, { ...filters, page, size: APEX_PAGE_SIZE }),
    enabled: role === 'ADMIN',
  });
}

export function useApexPlayers(q: string, enabled: boolean, page: number) {
  const identity = useTournamentIdentity();
  const role = useAuthStore(s => s.user?.role);
  return useQuery({
    queryKey: ['apex', 'players', identity, q, page],
    queryFn: () => tournamentApi.players(q, { page, size: APEX_PAGE_SIZE }),
    enabled: enabled && role === 'ADMIN',
  });
}

export function useApexGuests(q: string, enabled: boolean, page: number) {
  const identity = useTournamentIdentity();
  const role = useAuthStore(s => s.user?.role);
  return useQuery({
    queryKey: ['apex', 'guests', identity, q, page],
    queryFn: () => tournamentApi.guests(q, { page, size: APEX_PAGE_SIZE }),
    enabled: enabled && role === 'ADMIN',
  });
}

export function useApexDashboard() {
  const identity = useTournamentIdentity();
  const role = useAuthStore(s => s.user?.role);
  return useQuery({
    queryKey: ['apex', 'dashboard', identity],
    queryFn: tournamentApi.apexDashboard,
    enabled: role === 'ADMIN',
  });
}

export function useInvalidateTournaments() {
  const client = useQueryClient();
  return () => Promise.all([
    client.invalidateQueries({ queryKey: ['tournaments'] }),
    client.invalidateQueries({ queryKey: ['apex'] }),
  ]);
}

function useApexMutation<T, V>(mutationFn: (variables: V) => Promise<T>, successKey = 'registration.saved') {
  const invalidate = useInvalidateTournaments();
  const { t } = useTranslation('tournaments');
  return useMutation({
    mutationFn,
    onSuccess: () => { toast.success(t(successKey)); },
    onError: error => { toast.error(getApiErrorMessage(error, t('registration.error'))); },
    // Even rejected requests can mean capacity, status or eligibility changed.
    onSettled: () => invalidate(),
  });
}

export const useRegisterTournament = () => useApexMutation(tournamentApi.register, 'payments.registrationSaved');
export const useUpdateRegistrationPayment = () => useApexMutation(tournamentApi.updatePayment, 'payments.saved');
export const useCancelRegistration = () => useApexMutation(tournamentApi.cancelRegistration);
export const useAddParticipant = () => useApexMutation(tournamentApi.addParticipant);
export const useUpdateEventHandicap = () => useApexMutation(tournamentApi.updateEventHandicap);
export const useUpdateApexPlayer = () => useApexMutation(tournamentApi.updatePlayer);
export const useCreateApexGuest = () => useApexMutation(tournamentApi.createGuest);
export const useUpdateApexGuest = () => useApexMutation(tournamentApi.updateGuest);
export const useArchiveApexGuest = () => useApexMutation(tournamentApi.archiveGuest);

export function useGuestMergePreview() {
  return useMutation({ mutationFn: tournamentApi.guestMergePreview });
}

export function useMergeGuest() {
  const client = useQueryClient();
  const invalidate = useInvalidateTournaments();
  return useMutation({
    mutationFn: tournamentApi.mergeGuest,
    onSuccess: ({ guest }) => {
      client.setQueriesData<ApexGuest[]>({ queryKey: ['apex', 'guests'] }, guests =>
        guests?.map(item => item.id === guest.id ? guest : item));
      void invalidate();
      for (const key of ['competition-admin', 'competition-admin-detail', 'competition-mine', 'audit', 'audit-search', 'test-data']) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}
export const useCreateTournament = () => useApexMutation(tournamentApi.create);
export const useUpdateTournament = () => useApexMutation(tournamentApi.update);
export const useDeleteTournament = () => useApexMutation(tournamentApi.delete, 'registration.tournamentDeleted');

export function useParticipantsCsv(id: string, filters: RegistrationFilters) {
  return useMutation({
    mutationFn: () => tournamentApi.participantsCsv(id, filters),
    onSuccess: blob => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `participants-${id}.csv`;
      link.click();
      // Leave time for the browser to start the download.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
}

export { useDebouncedSearch } from '@/hooks/useDebouncedSearch';

/** Synchronous guard: React's pending state alone cannot block same-tick clicks. */
export function useSingleSubmit() {
  const locked = useRef(false);
  return async (action: () => Promise<unknown>) => {
    if (locked.current) return;
    locked.current = true;
    try { await action(); } catch { /* Mutation state/toast exposes the error. */ }
    finally { locked.current = false; }
  };
}
