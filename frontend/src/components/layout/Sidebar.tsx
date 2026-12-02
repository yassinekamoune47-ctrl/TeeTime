import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router-dom';
import { LogOut, type LucideIcon } from 'lucide-react';
import {useLogout} from "@/features/auth/hooks/useLogout.ts";

export interface NavItem {
  key: string;
  to: string;
  icon: LucideIcon;
}

interface SidebarProps {
  items: NavItem[];
  premium?: boolean;
  apex?: boolean;
}

export default function Sidebar({ items, premium = false, apex = false }: SidebarProps) {
  const { t } = useTranslation('app');

  const logoutMutation = useLogout();

  const handleLogout = () => {
    logoutMutation.mutate();
  };

  return (
    <aside className={premium
      ? 'fixed inset-y-0 left-0 z-40 hidden w-20 flex-col overflow-hidden border-r border-white/10 bg-[#123426] text-white shadow-[18px_0_50px_rgba(13,45,31,0.10)] transition-[width] duration-300 md:flex xl:w-72'
      : 'group fixed inset-y-0 left-0 z-40 hidden w-16 flex-col border-r border-border bg-secondary transition-all duration-300 hover:w-64 md:flex'}>
      {/* Logo */}
      <div className={premium ? 'flex h-20 items-center border-b border-white/10 px-5 xl:px-6' : 'flex h-16 items-center justify-center overflow-hidden border-b border-secondary-hover'}>
        <Link to="/" aria-label="TeeTime Executive — Accueil">
          <img src="/teetime-logo.png" alt="TeeTime Executive" className={premium ? 'h-10 w-auto rounded-xl shadow-lg shadow-black/20' : 'h-8 w-auto rounded-sm transition-all duration-300 group-hover:h-10'} />
        </Link>
        {premium && <div className="ml-3 hidden min-w-0 xl:block"><p className="title-hover truncate font-serif text-lg font-semibold">{apex ? 'APEX' : 'TeeTime'}</p><p className="text-[9px] font-semibold uppercase tracking-[0.28em] text-primary">{apex ? 'Network' : 'Executive'}</p></div>}
      </div>

      {/* Nav items */}
      <nav className={premium ? 'flex flex-1 flex-col gap-2 overflow-y-auto px-3 py-6 xl:px-4' : 'flex flex-1 flex-col gap-1 overflow-y-auto p-2'}>
        {items.map((item) => (
          <NavLink
            key={item.key}
            to={item.to}
            title={t(item.key)}
            aria-label={t(item.key)}
            className={({ isActive }) => premium
              ? `group/nav relative flex min-h-12 items-center justify-center rounded-xl px-3 text-sm font-medium transition-all duration-200 xl:justify-start xl:gap-3 ${isActive ? 'bg-white text-[#173e2d] shadow-lg shadow-black/10' : 'text-white/65 hover:bg-white/8 hover:text-white'}`
              : `flex items-center justify-center gap-0 rounded-md px-3 py-2.5 text-sm font-medium transition-all duration-300 group-hover:justify-start group-hover:gap-3 ${
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-secondary-foreground/70 hover:bg-secondary-hover hover:text-primary'
              }`
            }
          >
            <item.icon size={premium ? 20 : 18} className="shrink-0" />
            <span className={premium ? 'hidden min-w-0 break-words xl:block' : 'max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-300 group-hover:max-w-50 group-hover:opacity-100'}>
              {t(item.key)}
            </span>
          </NavLink>
        ))}
      </nav>

      {/* Logout */}
      <div className={premium ? 'border-t border-white/10 p-3 xl:p-4' : 'border-t border-secondary-hover p-2 group-hover:p-4'}>
        <button
          onClick={handleLogout}
          disabled={logoutMutation.isPending}
          aria-busy={logoutMutation.isPending}
          title={t('nav.logout')}
          className={premium ? 'flex min-h-12 w-full items-center justify-center rounded-xl px-3 text-sm font-medium text-white/60 transition-colors hover:bg-red-400/10 hover:text-red-200 xl:justify-start xl:gap-3' : 'flex w-full items-center justify-center gap-0 rounded-md px-3 py-2.5 text-sm font-medium text-secondary-foreground/70 transition-all duration-300 hover:bg-secondary-hover hover:text-primary group-hover:justify-start group-hover:gap-3'}
        >
          <LogOut size={18} className="shrink-0" />
          <span className={premium ? 'hidden whitespace-nowrap xl:block' : 'max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-300 group-hover:max-w-50 group-hover:opacity-100'}>
            {logoutMutation.isPending ? 'Déconnexion…' : t('nav.logout')}
          </span>
        </button>
      </div>
    </aside>
  );
}
