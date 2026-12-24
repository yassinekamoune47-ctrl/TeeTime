import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, X } from 'lucide-react';
import { useAuthStore } from '@/features/auth/store';
import { navigationForRole, publicNavigation } from '@/routes/navigation';
import { canAccessPage } from '@/routes/page-access';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useLogout } from '@/features/auth/hooks/useLogout';
import ManagerClubMenu from './ManagerClubMenu';

export default function Header() {
  const { t } = useTranslation(['landing', 'app']);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const { pathname } = useLocation();
  const isAuthenticated = useAuthStore(state => state.isAuthenticated);
  const { mutate: logout, isPending: isLoggingOut } = useLogout();

  useAuth();
  const role = useAuthStore(state => state.user?.role);
  const isManager = isAuthenticated && role === 'MANAGER';
  const navItems = role === 'ADMIN' ? navigationForRole(role) : publicNavigation;

  const scrollHomeToTop = () => {
    if (pathname !== '/') return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, left: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeDesktopMenu = () => desktop.matches && setMenuOpen(false);
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false);
    desktop.addEventListener('change', closeDesktopMenu);
    window.addEventListener('keydown', closeOnEscape);
    return () => { desktop.removeEventListener('change', closeDesktopMenu); window.removeEventListener('keydown', closeOnEscape); };
  }, []);

  return (
    <header className="teepal-navbar fixed top-0 right-0 left-0 z-50 h-20 w-full border-b border-[#101C2C]/10 bg-white shadow-[0_4px_18px_rgb(16_28_44_/_0.08)]">
      <style>{`
        @supports (animation-timeline: scroll()) {
          @media (prefers-reduced-motion: no-preference) {
            .teepal-navbar {
              animation: teepal-navbar-scroll linear both;
              animation-timeline: scroll(root);
              animation-range: 0px 120px;
            }
          }
        }
        @keyframes teepal-navbar-scroll {
          to { box-shadow: 0 8px 24px rgb(7 26 19 / 0.32); }
        }
      `}</style>
      <nav className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8" aria-label={t('nav.primary')}>
        {/* Logo */}
        <Link to="/" onClick={scrollHomeToTop} aria-label="Teepal — Accueil" className="flex shrink-0 items-center self-center">
          <img src="/teepal-logo.png" alt="Teepal" className="h-12 w-auto max-w-[56vw] shrink-0 object-contain transition-transform duration-300 ease-in-out hover:scale-105 motion-reduce:transition-none sm:h-14" />
        </Link>

        {/* Desktop nav links */}
        <ul className="hidden items-center gap-4 lg:flex xl:gap-8">
          {role !== 'ADMIN' && <li><NavLink to="/" onClick={scrollHomeToTop} className={({ isActive }) => `relative inline-block py-2 text-[13px] font-semibold tracking-wide transition-colors ${isActive && pathname === '/' ? 'text-brand-ink' : 'text-brand-green hover:text-brand-ink'}`}>Accueil</NavLink></li>}
          {navItems.map((item) => (
            <li key={item.key}>
              {item.children ? <div className="group relative">
                <button type="button" aria-haspopup="true" aria-expanded={openDropdown === item.key} onClick={() => setOpenDropdown(openDropdown === item.key ? null : item.key)} onBlur={event => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget as Node | null)) setOpenDropdown(null); }} className={`inline-flex items-center gap-1 py-2 text-[13px] font-semibold tracking-wide transition-colors hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-ring ${item.children.some(child => pathname === child.to || pathname.startsWith(`${child.to}/`)) ? 'text-brand-ink' : 'text-brand-green'}`}>
                  {t(item.key, { ns: 'app' })}<ChevronDown size={14} className={`transition-transform motion-reduce:transition-none ${openDropdown === item.key ? 'rotate-180' : ''}`}/>
                </button>
                <div className={`absolute right-0 top-full z-50 mt-2 min-w-60 rounded-xl border border-[#101C2C]/10 bg-white p-2 shadow-overlay transition duration-150 motion-reduce:transition-none ${openDropdown === item.key ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-1 opacity-0 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100'}`}>
                  {item.children.filter(child => !child.page || canAccessPage(child.page, role)).map(child => <NavLink key={child.to} to={child.to} onClick={() => setOpenDropdown(null)} className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-primary/10 hover:text-brand-ink ${isActive ? 'bg-primary/10 text-brand-ink' : 'text-brand-green'}`}><child.icon size={16}/>{t(child.key, { ns: 'app' })}</NavLink>)}
                </div>
              </div> :
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `relative inline-block py-2 text-[13px] font-semibold tracking-wide transition-colors duration-300 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:rounded-full after:bg-gold-highlight after:transition-transform after:duration-300 motion-reduce:transition-none motion-reduce:after:transition-none ${
                    isActive ? 'text-brand-ink after:scale-x-100' : 'text-brand-green after:scale-x-0 hover:text-brand-ink hover:after:scale-x-100'
                  }`
                }
              >
                {t(item.key, { ns: 'app' })}
              </NavLink>}
            </li>
          ))}
          {isManager && <li><ManagerClubMenu /></li>}
        </ul>



        {/* Authenticated user - Logout */}
        {isAuthenticated && (
          <div className="hidden shrink-0 items-center gap-4 lg:flex">
            <button
              onClick={() => logout()}
              disabled={isLoggingOut}
              className="text-[13px] font-semibold tracking-wide text-[#006B50] transition-colors duration-300 hover:text-[#101C2C] disabled:opacity-50 motion-reduce:transition-none"
            >
              <LogOut size={16} className="mr-1 inline" />
              {isLoggingOut ? t('auth.loggingOut') : t('auth.logout')}
            </button>
          </div>
        )}

        {/* Unauthenticated user - Login / Register */}
        {!isAuthenticated && (
          <div className="hidden shrink-0 items-center gap-4 lg:flex">
            <Link
            to="/login"
            className="text-[13px] font-semibold tracking-wide text-[#006B50] transition-colors duration-300 hover:text-[#101C2C] motion-reduce:transition-none"
          >
  {t('auth.login')}
          </Link>
          <Link
            to="/register"
            className="rounded-lg rounded-lg bg-[#006B50] px-3.25 py-2 text-[13px] font-semibold text-white shadow-sm transition-all duration-300 hover:shadow-md motion-reduce:transition-none"
          >
            {t('auth.register')}
                    </Link>
        </div>
        )}

        {/* Mobile hamburger button */}
        <button
          onClick={() => setMenuOpen(!menuOpen)}
          className="rounded-lg border border-[#006B50]/30 p-2.5 text-[#006B50] transition-colors duration-300 hover:bg-[#008F6B]/8 motion-reduce:transition-none lg:hidden"
          aria-label={t(menuOpen ? 'menuClose' : 'menuOpen')}
          aria-expanded={menuOpen}
          aria-controls="public-mobile-navigation"
        >
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </nav>

      {/* Mobile backdrop */}
      <div
        onClick={() => setMenuOpen(false)}
        className={`fixed inset-0 bg-[#101C2C]/70 transition-opacity duration-300 motion-reduce:transition-none lg:hidden ${
          menuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Mobile slide-in panel */}
      <div
        id="public-mobile-navigation"
        inert={!menuOpen}
        className={`fixed inset-y-0 right-0 z-50 flex h-dvh w-full max-w-sm flex-col overflow-y-auto border-l border-[#008F6B]/25 bg-white shadow-overlay transition-[translate,opacity,visibility] duration-300 ease-in-out motion-reduce:transition-none lg:hidden ${
          menuOpen ? 'translate-x-0 opacity-100' : 'invisible translate-x-full opacity-0'
        }`}
      >
        <div className="flex items-center justify-between px-6 py-5">
          <Link to="/" aria-label="Teepal — Accueil" onClick={() => { scrollHomeToTop(); setMenuOpen(false); }}>
            <img src="/teepal-logo.png" alt="TEEPAL" className="h-12 w-auto max-w-[62vw] object-contain" />
          </Link>
          <button onClick={() => setMenuOpen(false)} className="rounded-lg border border-[#006B50]/30 p-2.5 text-[#006B50] transition-colors duration-300 hover:bg-[#008F6B]/8 motion-reduce:transition-none" aria-label={t('menuClose')}>
            <X size={24} />
          </button>
        </div>

        <ul className="flex flex-col gap-6 px-6 py-8">
          {role !== 'ADMIN' && <li><NavLink to="/" onClick={() => { scrollHomeToTop(); setMenuOpen(false); }} className={({ isActive }) => `block rounded-lg px-3 py-2 text-base font-semibold transition-colors ${isActive && pathname === '/' ? 'text-brand-ink' : 'text-brand-green hover:bg-primary/10 hover:text-brand-ink'}`}>Accueil</NavLink></li>}
          {navItems.map((item) => (
            <li key={item.key}>
              {item.children ? <details className="group rounded-lg" open={openDropdown === item.key} onToggle={event => setOpenDropdown(event.currentTarget.open ? item.key : null)}>
                <summary className={`flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-base font-semibold transition-colors hover:bg-primary/10 hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-ring ${item.children.some(child => pathname === child.to || pathname.startsWith(`${child.to}/`)) ? 'text-brand-ink' : 'text-brand-green'}`}>{t(item.key, { ns: 'app' })}<ChevronDown size={16}/></summary>
                <div className="ml-3 mt-2 flex flex-col gap-1 border-l border-[#101C2C]/10 pl-3">
                  {item.children.filter(child => !child.page || canAccessPage(child.page, role)).map(child => <NavLink key={child.to} to={child.to} onClick={() => setMenuOpen(false)} className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm transition-colors ${isActive ? 'bg-primary/10 font-semibold text-brand-ink' : 'text-brand-green hover:bg-primary/10 hover:text-brand-ink'}`}><child.icon size={16}/>{t(child.key, { ns: 'app' })}</NavLink>)}
                </div>
              </details> :
              <NavLink
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  isActive
                    ? "block rounded-lg border-l-2 border-primary bg-primary/10 px-3 py-2 text-base font-semibold tracking-wide text-brand-ink"
                    : "block rounded-lg border-l-2 border-transparent px-3 py-2 text-base font-semibold tracking-wide text-brand-green transition-colors duration-300 hover:bg-primary/10 hover:text-brand-ink motion-reduce:transition-none"
                }
              >
                {t(item.key, { ns: 'app' })}
              </NavLink>}
            </li>
          ))}
          {isManager && <li><ManagerClubMenu mobile onNavigate={() => setMenuOpen(false)} /></li>}
        </ul>

        <div className="mt-auto flex flex-col gap-3 border-t border-[#101C2C]/10 px-6 py-6">
          {isAuthenticated ? (
            <button
              onClick={() => logout(undefined, { onSuccess: () => setMenuOpen(false) })}
              disabled={isLoggingOut}
              className="rounded-lg border border-[#006B50]/30 px-4 py-3 font-semibold text-[#006B50] focus-visible:outline-2 focus-visible:outline-[#101C2C] disabled:opacity-50"
            >
              {isLoggingOut ? t('auth.loggingOut') : t('auth.logout')}
            </button>
          ) : (<>
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="text-center text-base font-semibold tracking-wide text-[#006B50] transition-colors duration-300 hover:text-[#101C2C] motion-reduce:transition-none"
              >
                {t('auth.login')}
              </Link>
              <Link
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg rounded-lg bg-[#006B50] px-4 py-3 text-center text-base font-semibold text-white transition-colors duration-300 motion-reduce:transition-none"
              >
                {t('auth.register')}
              </Link>
          </>)}
        </div>
      </div>
    </header>
  );
}
