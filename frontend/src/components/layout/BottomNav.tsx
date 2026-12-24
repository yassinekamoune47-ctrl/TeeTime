import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import { MoreHorizontal, LogOut } from 'lucide-react';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useLogout } from '@/features/auth/hooks/useLogout';
import type { NavItem } from './Sidebar';

interface BottomNavProps {
  items: NavItem[];
  premium?: boolean;
}

export default function BottomNav({ items, premium = false }: BottomNavProps) {
  const { t } = useTranslation('app');
  const logout = useLogout();
  const [moreOpen, setMoreOpen] = useState(false);
  const { pathname } = useLocation();

  // First 3 items show in the bar, rest go in the "More" sheet
  const mainItems = items.slice(0, 3);
  const moreItems = items.slice(3);

  const handleLogout = () => {
    if (!logout.isPending) logout.mutate(undefined, { onSuccess: () => setMoreOpen(false) });
  };

  return (
    <>
      {/* Bottom bar — fixed at bottom, mobile only */}
      <nav className={premium ? 'fixed inset-x-3 bottom-3 z-40 flex h-16 items-center justify-around rounded-2xl border border-white/10 bg-forest/95 px-1 shadow-overlay backdrop-blur-xl md:hidden' : 'fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-on-forest/20 bg-forest md:hidden'}>
        {mainItems.map((item) => item.children ? (
          <button key={item.key} type="button" onClick={() => setMoreOpen(true)} aria-label={t(item.key)} aria-haspopup="dialog" aria-expanded={moreOpen} className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${item.children.some(child => pathname === child.to || pathname.startsWith(`${child.to}/`)) ? 'text-gold-highlight' : 'text-on-forest-muted'}`}>
            <item.icon size={20} />
            <span className="w-full truncate text-center">{t(item.key)}</span>
          </button>
        ) : (
          <NavLink
            key={item.key}
            to={item.to}
            className={({ isActive }) =>
              `flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                isActive ? 'text-gold-highlight' : 'text-on-forest-muted'
              }`
            }
          >
            <item.icon size={20} />
            <span className="w-full truncate text-center">{t(item.key)}</span>
          </NavLink>
        ))}

        {/* More button */}
        <button
          onClick={() => setMoreOpen(true)}
          className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-xs font-medium text-on-forest-muted transition-colors hover:text-gold-highlight focus-visible:outline-2 focus-visible:outline-primary"
          aria-expanded={moreOpen}
        >
          <MoreHorizontal size={20} />
          <span>{t('nav.more')}</span>
        </button>
      </nav>

      {/* More sheet — bottom drawer with remaining items */}
      <Drawer open={moreOpen} onOpenChange={setMoreOpen}>
        <DrawerContent className="max-h-[85dvh] bg-forest">
          <div className="overflow-y-auto p-4 pb-8 sm:p-5">
            <DrawerTitle className="mb-4 text-sm font-semibold text-on-forest">{t('nav.more')}</DrawerTitle>
            {mainItems.filter(item => item.children).map(item => <section key={item.key} aria-labelledby={`more-${item.key}`} className="mb-4">
              <h2 id={`more-${item.key}`} className="mb-2 text-xs font-semibold uppercase tracking-wider text-gold-highlight">{t(item.key)}</h2>
              <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
                {item.children?.map(child => <NavLink key={child.to} to={child.to} onClick={() => setMoreOpen(false)} className={({ isActive }) => `flex min-w-0 flex-col items-center gap-2 rounded-lg p-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${isActive ? 'bg-gold-highlight/15 text-gold-highlight' : 'text-on-forest-muted hover:bg-white/10'}`}>
                  <child.icon size={22} />
                  <span className="break-words text-center">{t(child.key)}</span>
                </NavLink>)}
              </div>
            </section>)}
            <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
              {moreItems.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    `flex min-w-0 flex-col items-center gap-2 rounded-lg p-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                      isActive ? 'bg-gold-highlight/15 text-gold-highlight' : 'text-on-forest-muted hover:bg-white/10'
                    }`
                  }
                >
                  <item.icon size={22} />
                  <span className="break-words text-center">{t(item.key)}</span>
                </NavLink>
              ))}
            </div>

            {/* Logout */}
            <button
              onClick={handleLogout}
              disabled={logout.isPending}
              aria-busy={logout.isPending}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border border-white/25 p-3 text-sm font-medium text-on-forest transition-colors hover:text-gold-highlight focus-visible:outline-2 focus-visible:outline-primary"
            >
              <LogOut size={18} />
              <span>{logout.isPending ? 'Déconnexion…' : t('nav.logout')}</span>
            </button>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
