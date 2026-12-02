import { useMutation } from '@tanstack/react-query';
import { authApi } from '@/api/endpoints/auth.api';

export function useLeCercleSubscription() {
  return useMutation({ mutationFn: authApi.subscribeToLeCercle });
}
