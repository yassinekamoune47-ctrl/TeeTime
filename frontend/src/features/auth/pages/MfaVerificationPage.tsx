import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { ShieldCheck, ArrowLeft } from "lucide-react";
import {
    InputOTP,
    InputOTPGroup,
    InputOTPSlot,
} from "@/components/ui/input-otp.tsx"
import { useMfaVerification } from "@/features/auth/hooks/useMfaVerification.ts";
import { useAuthStore } from "@/features/auth/store.ts";
import { Button } from "@/components/ui/button";
import { authApi } from "@/api/endpoints/auth.api";
import { useMutation } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { homeForRole } from "@/routes/navigation";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/lib/apiError";

export default function MfaVerificationPage() {
    const { t } = useTranslation('auth');
    const mfaPending = useAuthStore((s) => s.mfaPending);
    const setMfaPending = useAuthStore((s) => s.setMfaPending);
    const loginStore = useAuthStore((s) => s.login);
    const [code, setCode] = useState('');
    const mfaVerificationMutation = useMfaVerification();
    const confirmMutation = useMutation({ mutationFn: authApi.confirmMfa });
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const setupFromState = location.state?.setup as { secret: string; otpauthUrl: string } | undefined;
    const setupRequested = searchParams.get('mfa') === 'setup';
    const pendingSetup = useQuery({
        queryKey: ['mfa', 'pending-setup'],
        queryFn: async () => (await authApi.pendingMfa()).data.data,
        enabled: setupRequested && !setupFromState,
    });
    const setup = setupFromState ?? pendingSetup.data;
    const googleChallenge = searchParams.get('google') === 'mfa';
    const loginChallenge = searchParams.get('mfa') === 'required';
    const challengePending = mfaPending || googleChallenge || loginChallenge || setupRequested;

    useEffect(() => {
        if (googleChallenge || loginChallenge || setupRequested) setMfaPending(true);
    }, [googleChallenge, loginChallenge, setupRequested, setMfaPending]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (code.length === 6) {
            if (setup) {
                confirmMutation.mutate(code, {
                    onSuccess: (response) => {
                        if (response.data.success) {
                            loginStore(response.data.data);
                            setMfaPending(false);
                            toast.success(t('notification.mfaEnabled', 'Two-factor authentication enabled.'));
                            navigate(homeForRole(useAuthStore.getState().user?.role), { replace: true });
                        }
                    },
                    onError: (error) => toast.error(getApiErrorMessage(error, t('notification.mfaVerificationError'))),
                });
            } else {
                mfaVerificationMutation.mutate({ code });
            }
        }
    };

    // Users who did not come from the login flow never see this page
    if (!challengePending) return <Navigate to="/login" replace />;

    return (
        <div className="relative flex min-h-[calc(100svh-5rem)] items-center justify-center overflow-hidden bg-background px-4 py-10 sm:px-6">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(201,168,76,0.12),transparent_42%),radial-gradient(circle_at_80%_80%,rgba(45,106,79,0.14),transparent_46%)]" />
            <div className="relative w-full max-w-md">
                <div className="page-panel relative overflow-hidden p-6 sm:p-8">
                    <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/35 via-primary to-primary/35" />

                    {/* Back to login */}
                    <Link
                        to="/login"
                        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-brand-green underline-offset-4 hover:underline motion-safe:transition-colors"
                    >
                        <ArrowLeft size={14} />
                        {t('mfa.backToLogin')}
                    </Link>

                    {/* Shield icon */}
                    <div className="mb-3 text-center">
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-action-muted ring-1 ring-action/20">
                            <ShieldCheck size={28} className="text-action-ink" />
                        </div>
                    </div>

                    {/* Title */}
                    <div className="mb-6 text-center">
                        <h1 className="page-title text-brand-green">
                            {t('mfa.title')}
                        </h1>
                        <p className="mt-2 page-description">{setup ? t('mfa.setupSubtitle') : t('mfa.subtitle')}</p>
                    </div>

                    {setup && <div className="mb-5 rounded-xl border border-border bg-muted/40 p-3 text-center">
                        <p className="mb-2 text-xs text-muted-foreground">{t('mfa.manualKey')}</p>
                        <code className="select-all break-all text-sm font-semibold tracking-wider text-foreground">{setup.secret}</code>
                    </div>}
                    {setupRequested && pendingSetup.isPending && <p role="status" className="mb-4 text-center text-sm text-muted-foreground">{t('mfa.loadingSetup')}</p>}
                    {setupRequested && pendingSetup.isError && <p role="alert" className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{t('mfa.setupExpired')}</p>}

                    {/* OTP Form */}
                    <form onSubmit={handleSubmit} className="flex flex-col items-center gap-6">
                        <InputOTP
                            maxLength={6}
                            aria-label={t('mfa.codeLabel')}
                            onChange={(value) => setCode(value)}
                            value={code}
                        >
                            <InputOTPGroup>
                                <InputOTPSlot index={0} />
                                <InputOTPSlot index={1} />
                                <InputOTPSlot index={2} />
                                <InputOTPSlot index={3} />
                                <InputOTPSlot index={4} />
                                <InputOTPSlot index={5} />
                            </InputOTPGroup>
                        </InputOTP>

                        <Button
                            type="submit"
                            size="lg"
                            className="w-full"
                            disabled={code.length !== 6 || (setupRequested && !setup) || mfaVerificationMutation.isPending || confirmMutation.isPending}
                        >
                            {(mfaVerificationMutation.isPending || confirmMutation.isPending)
                                ? t('mfa.verifying')
                                : t('mfa.verify')}
                        </Button>
                    </form>

                    {/* Resend hint */}
                    <p className="mt-4 text-center text-xs text-muted-foreground">
                        {t('mfa.resendHint')}
                    </p>
                </div>
            </div>
        </div>
    );
}
