import type {ApiResponse, AuthUserDTO, LoginDTO, SignUpDTO} from '@/features/auth/types';
import { api } from "../apiConfig";
import type {mfaRequest} from "@/api/types.ts";
import type { SessionTiming } from '@/features/auth/sessionTiming';

export const authApi = {
    sessionStatus: (signal: AbortSignal) =>
        api.get<ApiResponse<SessionTiming>>('/auth/session', { signal, timeout: 5000 }),

    recordActivity: (signal: AbortSignal) =>
        api.post<ApiResponse<SessionTiming>>('/auth/session/activity', {}, { signal, timeout: 5000 }),

    login: (data: LoginDTO) =>
        api.post<ApiResponse<AuthUserDTO>>('/login', data),

    signup: (data: SignUpDTO) =>
        api.post<ApiResponse<AuthUserDTO>>('/auth/sign-up', data),

    subscribeToLeCercle: (email: string) =>
        api.post<ApiResponse<null>>('/le-cercle/subscribe', { email }),

    me: (signal?: AbortSignal) =>
        api.get<ApiResponse<AuthUserDTO>>('/auth/me', {
            signal,
            timeout: 15_000,
            validateStatus: status => (status >= 200 && status < 300) || status === 401,
        }),

    requestPasswordCode: (email: string) =>
        api.post<ApiResponse<null>>('/auth/password/request', { email }),

    verifyPasswordCode: ({ email, code }: { email: string; code: string }) =>
        api.post<ApiResponse<{ token: string }>>('/auth/password/verify', { email, code }),

    resetPassword: ({ email, token, password, confirmation }: { email: string; token: string; password: string; confirmation: string }) =>
        api.post<ApiResponse<null>>('/auth/password/reset', { email, token, password, password_confirmation: confirmation }),

    logout: () =>
        api.post('/auth/logout'),

    activateMfa: () =>
        api.post<ApiResponse<{ secret: string; otpauthUrl: string }>>('/mfa/setup'),

    pendingMfa: () =>
        api.get<ApiResponse<{ secret: string; otpauthUrl: string }>>('/mfa/setup'),

    confirmMfa: (code: string) =>
        api.post<ApiResponse<AuthUserDTO>>('/mfa/confirm', { code }),

    disableMfa: (code: string) =>
        api.post<ApiResponse<AuthUserDTO>>('/mfa/disable', { code }),

    mfaVerification: (code: mfaRequest) => {
        return api.post<ApiResponse<AuthUserDTO>>('/mfa/verify', code);
    },

    finalizeGoogleProfile: (data: Omit<SignUpDTO, 'email' | 'password' | 'leCercle'>) =>
        api.post<ApiResponse<AuthUserDTO>>('/auth/google/profile', data),
};
