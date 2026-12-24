import {
  Banknote, Building, Building2, Calendar, CalendarClock, CircleDollarSign, ClipboardList, Crown, GraduationCap, LayoutDashboard,
  ScrollText, Settings, ShoppingBag, ShoppingCart, Trophy, User, UserCog, Users, type LucideIcon,
} from 'lucide-react';
import { featureFlags, type Feature } from './feature-flags.ts';
import { canAccessPage, type RestrictedPage } from './page-access.ts';

interface NavigationItem {
  key: string;
  to: string;
  icon: LucideIcon;
  feature?: Feature;
  page?: RestrictedPage;
  roles?: readonly string[];
  children?: NavigationItem[];
}

const publicItems: NavigationItem[] = [
  { key: 'nav.tournaments', to: '/tournaments', icon: Trophy },
  { key: 'nav.reservations', to: '/reservations', icon: Calendar, feature: 'reservations' },
  { key: 'nav.memberships', to: '/memberships', icon: Crown, feature: 'memberships' },
  { key: 'nav.shop', to: '/shop', icon: ShoppingBag, feature: 'shop' },
];

const workspaceItems: NavigationItem[] = [
  { key: 'nav.scoring', to: '/scoring', icon: ClipboardList, page: 'scoring' },
  { key: 'nav.tournaments', to: '/manage-tournaments', icon: Trophy, page: 'tournamentsAdmin' },
  { key: 'nav.registrations', to: '/my-registrations', icon: ClipboardList, page: 'registrations' },
  { key: 'nav.users', to: '/users', icon: UserCog, page: 'users' },
  { key: 'nav.responsibles', to: '/admin/responsibles', icon: UserCog, page: 'responsibles' },
  { key: 'nav.members', to: '/admin/club-members', icon: Users, page: 'adminMembers' },
  { key: 'nav.clubSubscriptions', to: '/admin/club-subscriptions', icon: Crown, page: 'clubSubscriptions', roles: ['ADMIN'] },
  { key: 'nav.membershipCatalog', to: '/manager/membership-catalog', icon: Crown, page: 'membershipCatalog', roles: ['MANAGER'] },
  { key: 'nav.shopManagement', to: '/manage-shop', icon: ShoppingCart, feature: 'shop', page: 'users' },
  { key: 'nav.audit', to: '/audit', icon: ScrollText, page: 'audit' },
  { key: 'nav.settings', to: '/admin/settings', icon: Settings, page: 'users' },
  { key: 'nav.profile', to: '/profile', icon: User, page: 'profile' },
  { key: 'nav.dashboard', to: '/manager/dashboard', icon: LayoutDashboard, page: 'managerDashboard' },
  { key: 'nav.dashboard', to: '/admin/dashboard', icon: LayoutDashboard, page: 'adminDashboard' },
  { key: 'nav.members', to: '/manager/members', icon: UserCog, page: 'members' },
  { key: 'nav.clubSubscriptions', to: '/manager/club-subscriptions', icon: Crown, page: 'clubSubscriptions', roles: ['MANAGER'] },
  { key: 'nav.payments', to: '/manager/payments', icon: Banknote, page: 'managerPayments' },
  { key: 'nav.tournaments', to: '/manager/tournaments', icon: Trophy, page: 'managerTournaments' },
  { key: 'nav.reservations', to: '/my-reservations', icon: Calendar, feature: 'reservations', page: 'registrations' },
  { key: 'nav.clubs', to: '/my-clubs', icon: Building2, feature: 'clubs', page: 'registrations' },
  { key: 'nav.orders', to: '/orders', icon: ShoppingCart, feature: 'shop', page: 'registrations' },
  { key: 'nav.myCampus', to: '/my-campus', icon: GraduationCap, feature: 'campus', page: 'registrations' },
  { key: 'nav.clubsManagement', to: '/clubs', icon: Building, feature: 'clubs', page: 'users' },
  { key: 'nav.adminPlanning', to: '/admin/planning', icon: CalendarClock, feature: 'planning', page: 'users' },
  { key: 'nav.competitions', to: '/admin/competitions', icon: Trophy, feature: 'competitions', page: 'users' },
  { key: 'nav.membershipsManagement', to: '/manage-memberships', icon: Crown, feature: 'memberships', page: 'users' },
  { key: 'nav.testData', to: '/admin/test-data', icon: ClipboardList, feature: 'testData', page: 'users' },
];

function isEnabled(item: NavigationItem) {
  return !item.feature || featureFlags[item.feature];
}

export const publicNavigation = publicItems.filter(isEnabled);

export function navigationForRole(role?: string): NavigationItem[] {
  if (role === 'ADMIN') return ([
    { key: 'nav.tournaments', to: '/manage-tournaments', icon: Trophy, page: 'tournamentsAdmin' },
    { key: 'nav.shopManagement', to: '/manage-shop', icon: ShoppingCart, feature: 'shop', page: 'users' },
    { key: 'nav.administration', to: '/admin/dashboard', icon: Building, children: [
      { key: 'nav.dashboard', to: '/admin/dashboard', icon: LayoutDashboard, page: 'adminDashboard' },
      { key: 'nav.members', to: '/admin/club-members', icon: Users, page: 'adminMembers' },
      { key: 'nav.clubSubscriptions', to: '/admin/club-subscriptions', icon: Crown, page: 'clubSubscriptions' },
      { key: 'nav.responsibles', to: '/admin/responsibles', icon: UserCog, page: 'responsibles' },
      { key: 'nav.users', to: '/users', icon: UserCog, page: 'users' },
    ] },
    { key: 'nav.settings', to: '/admin/settings', icon: Settings, page: 'tournamentsAdmin' },
  ] satisfies NavigationItem[]).filter(item => isEnabled(item) && (!item.page || canAccessPage(item.page, role)));
  if (role === 'MANAGER') {
    const managerItems: NavigationItem[] = [
    { key: 'nav.dashboard', to: '/manager/dashboard', icon: LayoutDashboard, page: 'managerDashboard' },
    { key: 'nav.members', to: '/manager/members', icon: Users, page: 'members' },
    { key: 'nav.clubSubscriptions', to: '/manager/club-subscriptions', icon: Crown, page: 'clubSubscriptions' },
    { key: 'nav.membershipCatalog', to: '/manager/membership-catalog', icon: CircleDollarSign, page: 'membershipCatalog' },
    { key: 'nav.payments', to: '/manager/payments', icon: Banknote, page: 'managerPayments' },
    { key: 'nav.shopManagement', to: '/manager/shop', icon: ShoppingBag, feature: 'shop', page: 'managerShop' },
    { key: 'nav.managerTournaments', to: '/manager/tournaments', icon: Trophy, page: 'managerTournaments' },
    { key: 'nav.profile', to: '/profile', icon: User, page: 'profile' },
    ];
    return managerItems.filter(item => !item.page || canAccessPage(item.page, role));
  }
  const workspace = workspaceItems.filter(item => isEnabled(item) && (!item.roles || item.roles.includes(role ?? '')) && (!item.page || canAccessPage(item.page, role)));
  return [...publicNavigation, ...workspace];
}

export function sidebarNavigationForRole(role?: string): NavigationItem[] {
  if (role !== 'ADMIN') return navigationForRole(role);

  const adminItems: NavigationItem[] = [
    { key: 'nav.tournaments', to: '/manage-tournaments', icon: Trophy, page: 'tournamentsAdmin' },
    { key: 'nav.shopManagement', to: '/manage-shop', icon: ShoppingCart, feature: 'shop', page: 'users' },
    { key: 'nav.administration', to: '/admin/dashboard', icon: Building, children: [
      { key: 'nav.dashboard', to: '/admin/dashboard', icon: LayoutDashboard, page: 'adminDashboard' },
      { key: 'nav.members', to: '/admin/club-members', icon: Users, page: 'adminMembers' },
      { key: 'nav.clubSubscriptions', to: '/admin/club-subscriptions', icon: Crown, page: 'clubSubscriptions' },
      { key: 'nav.responsibles', to: '/admin/responsibles', icon: UserCog, page: 'responsibles' },
      { key: 'nav.users', to: '/users', icon: UserCog, page: 'users' },
    ] },
    { key: 'nav.settings', to: '/admin/settings', icon: Settings, page: 'tournamentsAdmin' },
  ];

  return adminItems
    .filter(item => isEnabled(item) && (!item.page || canAccessPage(item.page, role)))
    .map(item => item.children ? {
      ...item,
      children: item.children.filter(child => isEnabled(child) && (!child.page || canAccessPage(child.page, role))),
    } : item);
}

export function homeForRole(role?: string) {
  if (role === 'ADMIN') return '/admin/dashboard';
  return role === 'MANAGER' ? '/manager/dashboard' : navigationForRole(role)[0]?.to ?? '/tournaments';
}
