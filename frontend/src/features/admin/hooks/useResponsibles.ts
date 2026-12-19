import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { responsibleApi } from '@/api/endpoints/responsible.api.ts';
import { getApiErrorMessage } from '@/lib/apiError.ts';
import type {
  CreateResponsibleRequest,
  ResponsibleFilters,
  ResponsibleStatus,
  UpdateResponsibleRequest,
} from '@/features/admin/types/responsible.types.ts';

const LIST_KEY = ['responsibles'] as const;

function invalidateResponsibleData(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: LIST_KEY }),
    queryClient.invalidateQueries({ queryKey: ['getAllManagers'] }),
    queryClient.invalidateQueries({ queryKey: ['searchClubs'] }),
  ]);
}

function useResponsibleMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<unknown>,
  successMessage: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await invalidateResponsibleData(queryClient);
      toast.success(successMessage);
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });
}

export function useResponsibles(filters: ResponsibleFilters) {
  return useQuery({
    queryKey: [...LIST_KEY, filters],
    queryFn: async () => {
      const response = await responsibleApi.list({
        ...(filters.search ? { search: filters.search } : {}),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.clubId ? { clubId: Number(filters.clubId) } : {}),
        perPage: filters.perPage ?? 20,
        page: filters.page ?? 1,
      });
      return response.data.data;
    },
    retry: false,
  });
}

export function useCreateResponsible() {
  return useResponsibleMutation<CreateResponsibleRequest>(
    (payload) => responsibleApi.create(payload),
    'Responsable créé et affecté à son club.',
  );
}

export function useUpdateResponsible(id: string) {
  return useResponsibleMutation<UpdateResponsibleRequest>(
    (payload) => responsibleApi.update(id, payload),
    'Informations du responsable mises à jour.',
  );
}

export function useChangeResponsibleStatus(id: string) {
  return useResponsibleMutation<ResponsibleStatus>(
    (status) => responsibleApi.setStatus(id, status),
    'Statut du responsable mis à jour.',
  );
}

export function useResetResponsiblePassword(id: string) {
  return useResponsibleMutation<string>(
    (temporaryPassword) => responsibleApi.resetPassword(id, temporaryPassword),
    'Mot de passe temporaire réinitialisé.',
  );
}

export function useReassignResponsible(id: string) {
  return useResponsibleMutation<string>(
    (clubId) => responsibleApi.reassign(id, clubId),
    'Affectation du responsable mise à jour.',
  );
}
