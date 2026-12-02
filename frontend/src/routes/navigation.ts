import {
  Building, Building2, Calendar, CalendarClock, ClipboardList, Crown, GraduationCap, LayoutDashboard,
  ShoppingBag, ShoppingCart, Trophy, User, UserCog, Users,
} from 'lucide-react';

export const publicNavigation = [
  { key: 'nav.Reservations', to: '/reservations', icon: Calendar },
  { key: 'nav.Memberships', to: '/memberships', icon: Crown },
  { key: 'nav.Tournaments', to: '/tournaments', icon: Trophy },
  { key: 'nav.shop', to: '/shop', icon: ShoppingBag },
];

const workspaceNavigation = {
  PLAYER: [
    { key: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard },
    { key: 'nav.reservations', to: '/my-reservations', icon: Calendar },
    { key: 'nav.registrations', to: '/my-registrations', icon: ClipboardList },
    { key: 'nav.tournaments', to: '/tournaments', icon: Trophy },
    { key: 'nav.clubs', to: '/my-clubs', icon: Building2 },
    { key: 'nav.orders', to: '/orders', icon: ShoppingCart },
    { key: 'nav.myCampus', to: '/my-campus', icon: GraduationCap },
    { key: 'nav.profile', to: '/profile', icon: User },
  ],
  MANAGER: [
    { key: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard },
    { key: 'nav.myClub', to: '/my-club', icon: Building },
    { key: 'nav.planning', to: '/planning', icon: CalendarClock },
    { key: 'nav.requests', to: '/requests', icon: ClipboardList },
    { key: 'nav.members', to: '/members', icon: Users },
    { key: 'nav.packages', to: '/packages', icon: ClipboardList },
    { key: 'nav.profile', to: '/profile', icon: User },
  ],
  ADMIN: [
    { key: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard },
    { key: 'nav.tournamentsAndParticipants', to: '/manage-tournaments', icon: Trophy },
    { key: 'nav.apexPlayers', to: '/apex-players', icon: Users },
    { key: 'nav.users', to: '/users', icon: UserCog },
    { key: 'nav.clubsManagement', to: '/clubs', icon: Building },
    { key: 'nav.adminPlanning', to: '/admin/planning', icon: CalendarClock },
    { key: 'nav.competitions', to: '/admin/competitions', icon: Trophy },
    { key: 'nav.platformDashboard', to: '/admin/platform-dashboard', icon: LayoutDashboard },
    { key: 'nav.shopManagement', to: '/manage-shop', icon: ShoppingCart },
    { key: 'nav.membershipsManagement', to: '/manage-memberships', icon: Crown },
    { key: 'nav.testData', to: '/admin/test-data', icon: ClipboardList },
    { key: 'nav.profile', to: '/profile', icon: User },
  ],
};

export function navigationForRole(role?: string) {
  if (role === 'ADMIN' || role === 'MANAGER' || role === 'PLAYER') return workspaceNavigation[role];
  return [];
}

export function homeForRole(role?: string) {
  return navigationForRole(role)[0]?.to ?? '/';
}
