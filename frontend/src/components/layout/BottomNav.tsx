import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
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

  // First 3 items show in the bar, rest go in the "More" sheet
  const mainItems = items.slice(0, 3);
  const moreItems = items.slice(3);

  const handleLogout = () => {
    if (!logout.isPending) logout.mutate(undefined, { onSuccess: () => setMoreOpen(false) });
  };

  return (
    <>
      {/* Bottom bar — fixed at bottom, mobile only */}
      <nav className={premium ? 'fixed inset-x-3 bottom-3 z-40 flex h-16 items-center justify-around rounded-2xl border border-white/10 bg-[#123426]/95 px-1 shadow-2xl backdrop-blur-xl md:hidden' : 'fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-border bg-secondary md:hidden'}>
        {mainItems.map((item) => (
          <NavLink
            key={item.key}
            to={item.to}
            className={({ isActive }) =>
              `flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                isActive ? 'text-primary' : 'text-secondary-foreground/70'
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
          className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-xs font-medium text-secondary-foreground/70 transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
          aria-expanded={moreOpen}
        >
          <MoreHorizontal size={20} />
          <span>{t('nav.more')}</span>
        </button>
      </nav>

      {/* More sheet — bottom drawer with remaining items */}
      <Drawer open={moreOpen} onOpenChange={setMoreOpen}>
        <DrawerContent className="max-h-[85dvh] bg-secondary">
          <div className="overflow-y-auto p-4 pb-8 sm:p-5">
            <DrawerTitle className="mb-4 text-sm font-semibold text-secondary-foreground">{t('nav.more')}</DrawerTitle>
            <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
              {moreItems.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    `flex min-w-0 flex-col items-center gap-2 rounded-lg p-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                      isActive ? 'bg-primary/10 text-primary' : 'text-secondary-foreground/90 hover:bg-white/10'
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
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border border-white/25 p-3 text-sm font-medium text-secondary-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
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
