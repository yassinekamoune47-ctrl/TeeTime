import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from '@/api/endpoints/dashboard.api';

export function useAdminDashboard() {
  return useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => (await dashboardApi.getAdminDashboard()).data.data,
    staleTime: 60_000,
    retry: false,
  });
}
