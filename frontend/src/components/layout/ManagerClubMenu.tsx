  import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Banknote, ChevronDown, Crown, LayoutDashboard, Users } from 'lucide-react';

const links = [
  { label: 'Tableau de bord', to: '/manager/dashboard', icon: LayoutDashboard },
  { label: 'Gestion des adhérents', to: '/manager/members', icon: Users },
  { label: 'Gestion des abonnements', to: '/manager/club-subscriptions', icon: Crown },
  { label: 'Catalogue des abonnements', to: '/manager/membership-catalog', icon: Crown },
  { label: 'Paiements', to: '/manager/payments', icon: Banknote },
];

export default function ManagerClubMenu({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const active = links.some(link => pathname === link.to || pathname.startsWith(`${link.to}/`));
  const close = () => { setOpen(false); onNavigate?.(); };

  if (mobile) return <details className="group rounded-lg" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className={`flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-base font-semibold transition-colors hover:bg-primary/10 hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-ring ${active ? 'text-brand-ink' : 'text-brand-green'}`}>Gestion de mon club<ChevronDown size={16} className="transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary>
    <div className="ml-3 mt-2 flex flex-col gap-1 border-l border-border pl-3">
      {links.map(({ label, to, icon: Icon }) => <NavLink key={to} to={to} onClick={close} className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? 'bg-primary/10 font-semibold text-brand-ink' : 'text-brand-green hover:bg-primary/10 hover:text-brand-ink'}`}><Icon size={16} aria-hidden="true" />{label}</NavLink>)}
    </div>
  </details>;

  return <div className="relative">
    <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)} onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }} className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-[13px] font-semibold tracking-wide transition-colors hover:bg-primary/10 hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-ring ${active ? 'text-brand-ink' : 'text-brand-green'}`}>Gestion de mon club<ChevronDown size={14} className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} /></button>
    <div role="menu" aria-label="Gestion de mon club" className={`absolute right-0 top-full z-50 mt-2 min-w-64 rounded-xl border border-border bg-surface p-2 shadow-overlay transition duration-150 motion-reduce:transition-none ${open ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-1 opacity-0'}`}>
      {links.map(({ label, to, icon: Icon }) => <NavLink role="menuitem" key={to} to={to} onClick={close} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-primary/10 hover:text-brand-ink ${isActive ? 'bg-primary/10 font-semibold text-brand-ink' : 'text-brand-green'}`}><Icon size={17} aria-hidden="true" />{label}</NavLink>)}
    </div>
  </div>;
}
