import { useMutation } from '@tanstack/react-query';
import { authApi } from '@/api/endpoints/auth.api';

export function usePasswordRecovery() {
  const request = useMutation({ mutationFn: authApi.requestPasswordCode, gcTime: 0 });
  const verify = useMutation({ mutationFn: authApi.verifyPasswordCode, gcTime: 0 });
  const reset = useMutation({ mutationFn: authApi.resetPassword, gcTime: 0 });

  return { request, verify, reset };
}
