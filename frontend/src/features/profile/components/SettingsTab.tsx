import { useTranslation } from 'react-i18next';
import { Sun, Moon } from 'lucide-react';
import { useThemeStore } from '@/store/theme.store';

export default function SettingsTab() {
  const { t } = useTranslation('app');
  const { theme, toggleTheme } = useThemeStore();

  return (
    <div className="flex flex-col gap-6">
      {/* System */}
      <div className="flex flex-col gap-4">
        <h3 className="font-serif text-base font-bold text-brand-green">
          {t('profile.settingsTab.system')}
        </h3>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-brand-green">{t('profile.settingsTab.language')}</span>
          <span className="text-sm font-medium text-foreground">Français</span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-brand-green">{t('profile.settingsTab.theme')}</span>
          <button
            onClick={toggleTheme}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-brand-green transition-colors hover:bg-muted"
          >
            {theme === 'light' ? <Sun size={16} className="text-primary" /> : <Moon size={16} className="text-primary" />}
            {theme === 'light' ? t('profile.settingsTab.light') : t('profile.settingsTab.dark')}
          </button>
        </div>
      </div>
    </div>
  );
}