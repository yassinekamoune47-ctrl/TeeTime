import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sessionSettingsApi } from '@/api/endpoints/session-settings.api';

export function useSessionSettings() {
  const client = useQueryClient();
  const key = ['admin', 'session-settings'];
  const settings = useQuery({ queryKey: key, queryFn: sessionSettingsApi.get });
  const save = useMutation({
    mutationFn: sessionSettingsApi.update,
    onSuccess: data => client.setQueryData(key, data),
  });
  return { settings, save };
}
