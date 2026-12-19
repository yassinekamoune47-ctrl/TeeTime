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

  return (
    <div className="flex flex-col gap-6">
      <section className="hero-banner p-6 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold-highlight/25 bg-black/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold-highlight"><Sparkles size={13} /> TEETIME</div>
            <h1 className="hero-title">{t('profile.tabs.profile')}</h1>
            <p className="text-sm text-on-forest-muted">{user?.firstName} {user?.lastName}</p>
          </div>
          {user?.role === 'PLAYER' && (
            <Link to="/my-registrations" className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl gold-action px-4 py-2.5 text-sm font-semibold shadow-sm transition-transform hover:-translate-y-0.5 sm:self-auto">
              {t('registration.mine', { ns: 'tournaments' })}
            </Link>
          )}
        </div>
      </section>

      <div className={`flex ${isDesktop ? 'flex-row' : 'flex-col'} gap-6`}>
        {/* Sidebar / Top buttons */}
        {isDesktop ? (
          <aside className="page-panel flex w-60 shrink-0 flex-col gap-1.5 p-3">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  aria-pressed={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-forest text-gold-highlight shadow-sm ring-1 ring-gold-highlight/30'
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
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'border-primary/60 bg-primary/15 text-brand-ink'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted'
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
        <div className={`page-panel min-w-0 flex-1 p-5 sm:p-7 ${isApex ? '' : ''}`}>
          {activeTab === 'profile' && <ProfileTab />}
          {activeTab === 'security' && <SecurityTab />}
          {activeTab === 'settings' && <SettingsTab />}
        </div>
      </div>
    </div>
  );
}
