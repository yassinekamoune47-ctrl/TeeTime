import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuthStore } from '@/features/auth/store';
import { navigationForRole } from '@/routes/navigation';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useLogout } from '@/features/auth/hooks/useLogout';

export default function Header() {
  const { t } = useTranslation(['landing', 'app']);
  const [menuOpen, setMenuOpen] = useState(false);
  const isAuthenticated = useAuthStore(state => state.isAuthenticated);
  const { mutate: logout, isPending: isLoggingOut } = useLogout();

  useAuth();
  const role = useAuthStore(state => state.user?.role);
  const navItems = navigationForRole(role);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeDesktopMenu = () => desktop.matches && setMenuOpen(false);
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false);
    desktop.addEventListener('change', closeDesktopMenu);
    window.addEventListener('keydown', closeOnEscape);
    return () => { desktop.removeEventListener('change', closeDesktopMenu); window.removeEventListener('keydown', closeOnEscape); };
  }, []);

  return (
    <header className="teetime-navbar fixed top-0 right-0 left-0 z-50 h-20 w-full border-b border-gold-highlight/30 bg-forest shadow-panel">
      <style>{`
        @supports (animation-timeline: scroll()) {
          @media (prefers-reduced-motion: no-preference) {
            .teetime-navbar {
              animation: teetime-navbar-scroll linear both;
              animation-timeline: scroll(root);
              animation-range: 0px 120px;
            }
          }
        }
        @keyframes teetime-navbar-scroll {
          to { box-shadow: 0 8px 24px rgb(7 26 19 / 0.32); }
        }
      `}</style>
      <nav className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6" aria-label={t('nav.primary')}>
        {/* Logo */}
        <Link to="/">
          <img src="/teetime-logo.png" alt="TeeTime Executive" className="h-10 w-auto rounded-lg ring-1 ring-gold-highlight/60 transition-shadow duration-300 hover:ring-gold-highlight motion-reduce:transition-none" />
        </Link>

        {/* Desktop nav links */}
        <ul className="hidden items-center gap-4 lg:flex xl:gap-8">
          {navItems.map((item) => (
            <li key={item.key}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `relative inline-block py-2 text-[13px] font-semibold tracking-wide transition-colors duration-300 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:rounded-full after:bg-gold-highlight after:transition-transform after:duration-300 motion-reduce:transition-none motion-reduce:after:transition-none ${
                    isActive ? 'text-gold-highlight after:scale-x-100' : 'text-on-forest after:scale-x-0 hover:text-gold-highlight hover:after:scale-x-100'
                  }`
                }
              >
                {t(item.key, { ns: 'app' })}
              </NavLink>
            </li>
          ))}
        </ul>



        {/* Authenticated user - Logout */}
        {isAuthenticated && (
          <div className="hidden shrink-0 items-center gap-4 lg:flex">
            <button
              onClick={() => logout()}
              disabled={isLoggingOut}
              className="text-[13px] font-semibold tracking-wide text-gold-highlight transition-colors duration-300 hover:text-white disabled:opacity-50 motion-reduce:transition-none"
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
            className="text-[13px] font-semibold tracking-wide text-gold-highlight transition-colors duration-300 hover:text-white motion-reduce:transition-none"
          >
  {t('auth.login')}
          </Link>
          <Link
            to="/register"
            className="rounded-lg gold-action px-3.25 py-2 text-[13px] font-semibold shadow-sm transition-all duration-300 hover:shadow-md motion-reduce:transition-none"
          >
            {t('auth.register')}
                    </Link>
        </div>
        )}

        {/* Mobile hamburger button */}
        <button
          onClick={() => setMenuOpen(!menuOpen)}
          className="rounded-lg border border-gold-highlight/45 p-2.5 text-gold-highlight transition-colors duration-300 hover:bg-white/10 motion-reduce:transition-none lg:hidden"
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
        className={`fixed inset-0 bg-forest/70 transition-opacity duration-300 motion-reduce:transition-none lg:hidden ${
          menuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Mobile slide-in panel */}
      <div
        id="public-mobile-navigation"
        inert={!menuOpen}
        className={`fixed inset-y-0 right-0 z-50 flex h-dvh w-full max-w-sm flex-col overflow-y-auto border-l border-gold-highlight/55 bg-forest shadow-overlay transition-[translate,opacity,visibility] duration-300 ease-in-out motion-reduce:transition-none lg:hidden ${
          menuOpen ? 'translate-x-0 opacity-100' : 'invisible translate-x-full opacity-0'
        }`}
      >
        <div className="flex items-center justify-between px-6 py-5">
          <img src="/teetime-logo.png" alt="TeeTime Executive" className="h-10 w-auto rounded-lg" />
          <button onClick={() => setMenuOpen(false)} className="rounded-lg border border-gold-highlight/45 p-2.5 text-gold-highlight transition-colors duration-300 hover:bg-white/10 motion-reduce:transition-none" aria-label={t('menuClose')}>
            <X size={24} />
          </button>
        </div>

        <ul className="flex flex-col gap-6 px-6 py-8">
          {navItems.map((item) => (
            <li key={item.key}>
              <NavLink
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  isActive
                    ? "block rounded-lg border-l-2 border-gold-highlight bg-white/10 px-3 py-2 text-base font-semibold tracking-wide text-gold-highlight"
                    : "block rounded-lg border-l-2 border-transparent px-3 py-2 text-base font-semibold tracking-wide text-on-forest transition-colors duration-300 hover:bg-white/10 hover:text-gold-highlight motion-reduce:transition-none"
                }
              >
                {t(item.key, { ns: 'app' })}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="mt-auto flex flex-col gap-3 border-t border-gold-highlight/40 px-6 py-6">
          {isAuthenticated ? (
            <button
              onClick={() => logout(undefined, { onSuccess: () => setMenuOpen(false) })}
              disabled={isLoggingOut}
              className="rounded-lg border border-white/25 px-4 py-3 font-semibold text-gold-highlight focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
            >
              {isLoggingOut ? t('auth.loggingOut') : t('auth.logout')}
            </button>
          ) : (<>
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="text-center text-base font-semibold tracking-wide text-gold-highlight transition-colors duration-300 hover:text-white motion-reduce:transition-none"
              >
                {t('auth.login')}
              </Link>
              <Link
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg gold-action px-4 py-3 text-center text-base font-semibold transition-colors duration-300 motion-reduce:transition-none"
              >
                {t('auth.register')}
              </Link>
          </>)}
        </div>
      </div>
    </header>
  );
}
