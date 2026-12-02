import type { RouteObject } from 'react-router-dom';
import { AdminGuard, ManagerGuard, PlayerGuard } from './RoleGuard';
import * as L from './lazy';
import AppLayout from '@/components/layout/AppLayout';
import ProtectedRoute from '@/routes/ProtectedRoute.tsx';
import RouteTransition from '@/components/layout/RouteTransition';
import { WorkspaceLoading } from '@/components/shared/WorkspaceLoading';
import { WorkspaceError } from '@/components/shared/WorkspaceError';

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: RouteTransition,
    HydrateFallback: WorkspaceLoading,
    ErrorBoundary: WorkspaceError,
    children: [
      { index: true, ...L.landing },
      { path: 'reservations', ...L.reservationBrowse },
      { path: 'reservations/:clubId', ...L.clubProfile },
      { path: 'sessions/:courseId', ...L.reservations },
      { path: 'memberships', ...L.memberships },
      { path: 'tournaments', ...L.tournaments },
      { path: 'search', ...L.search },
      { path: 'campus', ...L.campus },
      { path: 'campus/:packageId', ...L.campusDetail },
      { path: 'shop', ...L.shop },
      { path: 'shop/:productId', ...L.shopDetail },
      { path: 'login', ...L.login },
      { path: 'mfa-verification', ...L.mfaVerification },
      { path: 'register', ...L.register },
      { path: 'forgot-password', ...L.forgotPassword },
      { path: 'reset-password', ...L.resetPassword },
      { path: 'verify-email', ...L.verifyEmail },
    ],
  },
  {
    Component: ProtectedRoute,
    HydrateFallback: WorkspaceLoading,
    ErrorBoundary: WorkspaceError,
    children: [
      {
        Component: AppLayout,
        children: [
          { path: 'dashboard', ...L.dashboard },
          { path: 'notifications', ...L.notifications },
          { path: 'profile', ...L.profile },
          { path: 'my-reservations', ...L.myReservations },
          { path: 'my-clubs', ...L.myClubs },
          { path: 'orders', ...L.myOrders },
          { path: 'orders/:orderId/pay', ...L.orderPayment },
          { path: 'memberships/:membershipId/subscribe', ...L.membershipPayment },
          { path: 'my-campus', ...L.myCampus },
          {
            Component: PlayerGuard,
            children: [{ path: 'my-registrations', ...L.myRegistrations }],
          },
          {
            Component: ManagerGuard,
            children: [
              { path: 'my-club', ...L.myClub },
              { path: 'planning', ...L.planning },
              { path: 'requests', ...L.requests },
              { path: 'members', ...L.members },
              { path: 'packages', ...L.packages },
            ],
          },
          {
            Component: AdminGuard,
            children: [
              { path: 'manage-tournaments', ...L.manageTournaments },
              { path: 'manage-tournaments/registrations', ...L.tournamentParticipants },
              { path: 'manage-tournaments/:id/participants', ...L.tournamentParticipants },
              { path: 'apex-players', ...L.apexPlayers },
              { path: 'admin/platform-dashboard', ...L.platformDashboard },
              { path: 'admin/planning', ...L.adminPlanning },
              { path: 'admin/competitions', ...L.competitionAdmin },
              { path: 'admin/test-data', ...L.testData },
              { path: 'users', ...L.users },
              { path: 'clubs', ...L.clubsManagement },
              { path: 'manage-shop', ...L.shopManagement },
              { path: 'manage-memberships', ...L.membershipsManagement },
            ],
          },
        ],
      },
    ],
  },
  { path: '/403', ...L.forbidden, HydrateFallback: WorkspaceLoading, ErrorBoundary: WorkspaceError },
  { path: '*', ...L.notFound, HydrateFallback: WorkspaceLoading, ErrorBoundary: WorkspaceError },
];
