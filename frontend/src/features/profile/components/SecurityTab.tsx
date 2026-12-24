import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { useAuthStore } from '@/features/auth/store';
import {useActivateMfa} from "@/features/auth/hooks/useActivateMfa.ts";
import {useChangePassword} from "@/features/profile/hooks/useChangePassword.ts";
import { authApi } from '@/api/endpoints/auth.api';
import { useMutation } from '@tanstack/react-query';

export default function SecurityTab() {
  const { t } = useTranslation('app');
  const { user } = useAuthStore();
  const setUser = useAuthStore((state) => state.setUser);
  const isAdmin = user?.role === 'ADMIN';

  const [password, setPassword] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mfaDisableOpen, setMfaDisableOpen] = useState(false);
  const [mfaDisableCode, setMfaDisableCode] = useState('');

  const changePassword = useChangePassword();
  const activateMfa = useActivateMfa();
  const disableMfa = useMutation({
    mutationFn: authApi.disableMfa,
    onSuccess: (response) => {
      if (response.data.success) {
        setUser(response.data.data);
        setMfaDisableCode('');
        setMfaDisableOpen(false);
        toast.success(t('profile.securityTab.mfaDisabled'));
      }
    },
    onError: () => toast.error(t('profile.securityTab.mfaDisableError')),
  });


  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('Les mots de passe ne correspondent pas.');
      return;
    }

    changePassword.mutate({ password, newPassword });
    setPassword('');
    setIsPasswordVisible(false);
    setNewPassword('');
    setConfirmPassword('');
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Change password */}
      <form onSubmit={handleChangePassword} className="flex flex-col gap-4">
        <h3 className="font-serif text-base font-bold text-brand-green">
          {t('profile.securityTab.changePassword')}
        </h3>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="profile-current-password" className="text-sm text-brand-green">
            {t('profile.securityTab.currentPassword')}
          </Label>
          <div className="relative">
            <Input
              id="profile-current-password"
              type={isAdmin && isPasswordVisible ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={isAdmin ? 'border-border pr-11 [&::-ms-reveal]:hidden' : 'border-border'}
            />
            {isAdmin && (
              <button
                type="button"
                aria-controls="profile-current-password"
                aria-label={t(isPasswordVisible ? 'profile.securityTab.hidePassword' : 'profile.securityTab.showPassword')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setIsPasswordVisible((visible) => !visible)}
                className="absolute inset-y-0 right-0 inline-flex w-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                {isPasswordVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-sm text-brand-green">{t('profile.securityTab.newPassword')}</Label>
          <Input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="border-border"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-sm text-brand-green">
            {t('profile.securityTab.confirmPassword')}
          </Label>
          <Input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="border-border"
          />
        </div>
        <Button type="submit" className="w-fit">
          {t('profile.securityTab.changePasswordBtn')}
        </Button>
      </form>

      <Separator />

      {/* MFA */}
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <span className="title-hover font-serif text-base font-bold text-brand-green">
            {t('profile.securityTab.mfa')}
          </span>
          <span className="text-sm text-muted-foreground">
            {t('profile.securityTab.mfaDesc')}
          </span>
        </div>
        {!user?.isTotpEnabled
        ? (<Button
                onClick={() => activateMfa.mutate()}
                disabled={activateMfa.isPending}
                className="w-fit"
            >
              {activateMfa.isPending
                  ? t('profile.securityTab.mfaActivating')
                  : t('profile.securityTab.mfaActivate')}
            </Button>)
        : (<div className="flex flex-col items-end gap-2">
            <span className="text-sm font-medium text-action-ink">{t('profile.securityTab.mfaEnabled')}</span>
            <Button type="button" variant="outline" className="w-fit" onClick={() => setMfaDisableOpen((open) => !open)}>
              {t('profile.securityTab.mfaDisable')}
            </Button>
            {mfaDisableOpen && <form className="flex flex-wrap items-center justify-end gap-2" onSubmit={(event) => { event.preventDefault(); if (mfaDisableCode.length === 6) disableMfa.mutate(mfaDisableCode); }}>
              <Input aria-label={t('profile.securityTab.mfaCode')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaDisableCode} onChange={(event) => setMfaDisableCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="w-36" />
              <Button type="submit" variant="destructive" disabled={mfaDisableCode.length !== 6 || disableMfa.isPending} aria-busy={disableMfa.isPending}>{disableMfa.isPending ? t('profile.securityTab.mfaDisabling') : t('profile.securityTab.mfaConfirmDisable')}</Button>
            </form>}
          </div>)}

      </div>
    </div>
  );
}
