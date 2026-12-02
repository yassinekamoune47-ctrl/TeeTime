import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { User, Shield, Settings, Sparkles } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAuthStore } from '@/features/auth/store';
import ProfileTab from '../components/ProfileTab';
import SecurityTab from '../components/SecurityTab';
import SettingsTab from '../components/SettingsTab';

type TabId = 'profile' | 'security' | 'settings';

export default function ProfilePage() {
  const { t } = useTranslation('app');
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const user = useAuthStore((state) => state.user);
  const isApex = user?.role === 'ADMIN';
  const [activeTab, setActiveTab] = useState<TabId>('profile');

  const tabs: { id: TabId; label: string; icon: typeof User }[] = [
    { id: 'profile', label: t('profile.tabs.profile'), icon: User },
    { id: 'security', label: t('profile.tabs.security'), icon: Shield },
    { id: 'settings', label: t('profile.tabs.settings'), icon: Settings },
  ];

//   const roleLabel: Record<string, string> = {
//     PLAYER: 'Player',
//     MANAGER: 'Manager',
//     ADMIN: 'Admin',
//   };

  return (
    <div className="flex flex-col gap-6">
      {user?.role === 'PLAYER' && <Link to="/my-registrations" className="self-start rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-brand-green hover:bg-muted">
        {t('registration.mine', { ns: 'tournaments' })}
      </Link>}
      {isApex && (
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-secondary via-secondary to-secondary/85 p-6 text-white shadow-xl shadow-secondary/10 sm:p-8">
          <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/20 blur-3xl" />
          <div className="relative space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-primary"><Sparkles size={15} /> APEX NETWORK</div>
            <h1 className="font-serif text-3xl font-bold sm:text-4xl">{t('profile.tabs.profile')}</h1>
            <p className="text-sm text-white/70">{user.firstName} {user.lastName}</p>
          </div>
        </section>
      )}

      <div className={`flex ${isDesktop ? 'flex-row' : 'flex-col'} gap-6`}>
        {/* Sidebar / Top buttons */}
        {isDesktop ? (
          <aside className={`flex w-56 shrink-0 flex-col gap-1 border p-3 ${isApex ? 'rounded-2xl border-white/70 bg-white/90 dark:border-border dark:bg-card shadow-lg shadow-secondary/5' : 'rounded-lg border-border bg-surface'}`}>
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  aria-pressed={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? isApex ? 'bg-secondary text-white shadow-md' : 'bg-primary/15 text-brand-ink'
                      : 'text-muted-foreground hover:bg-muted hover:text-brand-green'
                  }`}
                >
                  <Icon size={18} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </aside>
        ) : (
          <div className="flex flex-wrap gap-2 pb-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  aria-pressed={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'border-primary bg-primary/15 text-brand-ink'
                      : 'border-border bg-surface text-muted-foreground'
                  }`}
                >
                  <Icon size={16} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Content */}
        <div className={`min-w-0 flex-1 border p-4 sm:p-6 ${isApex ? 'rounded-2xl border-border bg-card shadow-lg shadow-secondary/5' : 'rounded-lg border-border bg-surface'}`}>
          {activeTab === 'profile' && <ProfileTab />}
          {activeTab === 'security' && <SecurityTab />}
          {activeTab === 'settings' && <SettingsTab />}
        </div>
      </div>
    </div>
  );
}
