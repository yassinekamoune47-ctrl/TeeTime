import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, type LucideIcon } from 'lucide-react';
import {useLogout} from "@/features/auth/hooks/useLogout.ts";

export interface NavItem {
  key: string;
  to: string;
  icon: LucideIcon;
  children?: NavItem[];
}

interface SidebarProps {
  items: NavItem[];
  premium?: boolean;
  club?: { name: string; logoURL: string } | null;
}

export default function Sidebar({ items, premium = false, club }: SidebarProps) {
  const { t } = useTranslation('app');
  const { pathname } = useLocation();

  const logoutMutation = useLogout();

  const handleLogout = () => {
    logoutMutation.mutate();
  };

  return (
    <aside className={premium
      ? 'fixed inset-y-0 left-0 z-40 hidden w-20 flex-col overflow-hidden border-r border-white/10 bg-forest text-on-forest shadow-panel transition-[width] duration-300 md:flex xl:w-72'
      : 'group fixed inset-y-0 left-0 z-40 hidden w-16 flex-col border-r border-border bg-secondary transition-all duration-300 hover:w-64 md:flex'}>
      {/* Logo */}
      <div className={premium ? 'flex h-20 items-center border-b border-gold-highlight/15 px-5 xl:px-6' : 'flex h-16 items-center justify-center overflow-hidden border-b border-secondary-hover'}>
        <Link to="/" aria-label="Teepal — Accueil" className="shrink-0">
          <img src={club?.logoURL || '/teepal-icon.png'} alt={club?.name || 'TEEPAL'} className={premium ? 'h-10 w-10 rounded-lg object-cover ring-1 ring-white/15' : 'h-8 w-auto object-contain transition-all duration-300 group-hover:h-10'} />
        </Link>
        {premium && <div className="ml-3.5 hidden min-w-0 xl:block"><p className="title-hover truncate font-serif text-lg font-semibold tracking-tight text-on-forest">{club?.name || 'Teepal'}</p><p className="text-[9px] font-semibold uppercase tracking-[0.3em] text-gold-highlight">{club ? 'Espace responsable' : 'International'}</p></div>}
      </div>

      {/* Nav items */}
      <nav aria-label={t('nav.primary', 'Navigation principale')} className={premium ? 'flex flex-1 flex-col gap-1.5 overflow-y-auto px-3 py-5 xl:px-4' : 'flex flex-1 flex-col gap-1 overflow-y-auto p-2'}>
        {items.map((item) => item.children ? (
          <details key={item.key} className="group/admin-nav" open={item.children.some(child => pathname === child.to || pathname.startsWith(`${child.to}/`)) || undefined}>
            <summary title={t(item.key)} aria-label={t(item.key)} className={premium
              ? 'flex min-h-11 cursor-pointer list-none items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium text-on-forest-muted marker:hidden transition-colors hover:bg-white/8 hover:text-on-forest focus-visible:outline-2 focus-visible:outline-primary xl:justify-start xl:gap-3 [&::-webkit-details-marker]:hidden'
              : 'flex cursor-pointer list-none items-center justify-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-secondary-foreground/70 marker:hidden hover:bg-secondary-hover hover:text-primary group-hover:justify-start group-hover:gap-3 [&::-webkit-details-marker]:hidden'}>
              <item.icon size={premium ? 19 : 18} className="shrink-0" />
              <span className={premium ? 'hidden min-w-0 flex-1 break-words xl:block' : 'max-w-0 flex-1 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-300 group-hover:max-w-50 group-hover:opacity-100'}>{t(item.key)}</span>
              <ChevronDown size={14} aria-hidden="true" className="hidden shrink-0 transition-transform group-open/admin-nav:rotate-180 xl:block" />
            </summary>
            <div className="mt-1 flex flex-col gap-1 border-l border-gold-highlight/20 pl-2 xl:ml-4 xl:pl-3">
              {item.children.map(child => <NavLink key={child.to} to={child.to} title={t(child.key)} aria-label={t(child.key)} className={({ isActive }) => `group/admin-child flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 text-xs font-medium transition-colors xl:justify-start ${isActive ? 'bg-forest-elevated text-gold-highlight' : 'text-on-forest-muted hover:bg-white/8 hover:text-on-forest'}`}>
                <child.icon size={16} className="shrink-0" />
                <span className="hidden min-w-0 break-words xl:block">{t(child.key)}</span>
              </NavLink>)}
            </div>
          </details>
        ) : (
          <NavLink
            key={item.key}
            to={item.to}
            title={t(item.key)}
            aria-label={t(item.key)}
            className={({ isActive }) => premium
              ? `group/nav relative flex min-h-11 items-center justify-center rounded-xl px-3 text-sm font-medium motion-safe:transition-all motion-safe:duration-200 focus-visible:outline-2 focus-visible:outline-primary xl:justify-start xl:gap-3 ${isActive ? 'bg-forest-elevated text-gold-highlight ring-1 ring-gold-highlight/35 shadow-sm' : 'text-on-forest-muted hover:bg-white/8 hover:text-on-forest'}`
              : `flex items-center justify-center gap-0 rounded-md px-3 py-2.5 text-sm font-medium transition-all duration-300 group-hover:justify-start group-hover:gap-3 ${
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-secondary-foreground/70 hover:bg-secondary-hover hover:text-primary'
              }`
            }
          >
            <item.icon size={premium ? 19 : 18} className="shrink-0" />
            <span className={premium ? 'hidden min-w-0 break-words xl:block' : 'max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-300 group-hover:max-w-50 group-hover:opacity-100'}>
              {t(item.key)}
            </span>
          </NavLink>
        ))}
      </nav>

      {/* Logout */}
      <div className={premium ? 'border-t border-gold-highlight/15 p-3 xl:p-4' : 'border-t border-secondary-hover p-2 group-hover:p-4'}>
        <button
          onClick={handleLogout}
          disabled={logoutMutation.isPending}
          aria-busy={logoutMutation.isPending}
          title={t('nav.logout')}
          className={premium ? 'flex min-h-12 w-full items-center justify-center rounded-xl px-3 text-sm font-medium text-on-forest-muted motion-safe:transition-colors hover:bg-red-400/10 hover:text-red-200 xl:justify-start xl:gap-3' : 'flex w-full items-center justify-center gap-0 rounded-md px-3 py-2.5 text-sm font-medium text-secondary-foreground/70 transition-all duration-300 hover:bg-secondary-hover hover:text-primary group-hover:justify-start group-hover:gap-3'}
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
