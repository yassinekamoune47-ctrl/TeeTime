import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { tournamentApi, type TournamentSearchParams } from '@/api/endpoints/tournament.api';
import { useAuthStore } from '@/features/auth/store';
import { getApiErrorMessage } from '@/lib/apiError';
import type { RegistrationFilters } from '@/features/tournaments/types';

export const APEX_PAGE_SIZE = 50;

export function useTournamentIdentity() {
  return useAuthStore(s => `${s.user?.role ?? 'VISITOR'}:${s.user?.id ?? 'anonymous'}`);
}

export function useTournamentSearch(params: TournamentSearchParams, admin = false) {
  const identity = useTournamentIdentity();
  return useQuery({
    queryKey: ['tournaments', admin ? 'manage' : 'public', identity, params],
    queryFn: () => admin ? tournamentApi.search(params) : tournamentApi.publicSearch(params),
    refetchInterval: admin ? false : 30_000,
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
    refetchInterval: 15_000,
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

export const useRegisterTournament = () => useApexMutation(tournamentApi.register);
export const useCancelRegistration = () => useApexMutation(tournamentApi.cancelRegistration);
export const useAddParticipant = () => useApexMutation(tournamentApi.addParticipant);
export const useUpdateEventHandicap = () => useApexMutation(tournamentApi.updateEventHandicap);
export const useUpdateApexPlayer = () => useApexMutation(tournamentApi.updatePlayer);
export const useCreateApexGuest = () => useApexMutation(tournamentApi.createGuest);
export const useUpdateApexGuest = () => useApexMutation(tournamentApi.updateGuest);
export const useArchiveApexGuest = () => useApexMutation(tournamentApi.archiveGuest);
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
