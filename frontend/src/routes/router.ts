import type { RouteObject } from 'react-router-dom';
import { createElement } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { guardPage } from '@/routes/RoleGuard';
import { featureFlags, type Feature } from '@/routes/feature-flags';
import PageUnavailable from '@/routes/PageUnavailable';
import * as L from './lazy';
import AppLayout from '@/components/layout/AppLayout';
import ManagerLayout, { ProfileRoleLayout } from '@/components/layout/ManagerLayout';
import ProtectedRoute from '@/routes/ProtectedRoute.tsx';
import PublicLayout from '@/components/layout/RouteTransition';
import { WorkspaceLoading } from '@/components/shared/WorkspaceLoading';
import { WorkspaceError } from '@/components/shared/WorkspaceError';

const unavailable: RouteObject[] = [];

function LegacyPlayersRedirect() {
  const [params] = useSearchParams();
  return createElement(Navigate, { replace: true, to: params.get('tab') === 'guests' ? '/users?tab=guests' : '/users?role=players' });
}

function featureRoute(feature: Feature, route: RouteObject): RouteObject[] {
  if (featureFlags[feature]) return [route];
  unavailable.push({ path: route.path, Component: PageUnavailable });
  return [];
}

const legacyCompetitionRoutes: RouteObject[] = featureFlags.competitions ? [] : [
  { path: 'competitions/*', Component: PageUnavailable },
  { path: 'admin/competitions/*', Component: PageUnavailable },
];

const retiredClubRoutes: RouteObject[] = ['my-club', 'planning', 'requests', 'packages']
  .map(path => ({ path, Component: PageUnavailable }));

const configuredRoutes: RouteObject[] = [
  {
    path: '/',
    Component: PublicLayout,
    HydrateFallback: WorkspaceLoading,
    ErrorBoundary: WorkspaceError,
    children: [
      { index: true, ...L.landing },
      ...featureRoute('reservations', { path: 'reservations', ...L.reservationBrowse }),
      ...featureRoute('reservations', { path: 'reservations/:clubId', ...L.clubProfile }),
      ...featureRoute('reservations', { path: 'sessions/:courseId', ...L.reservations }),
      ...featureRoute('memberships', { path: 'memberships', ...L.memberships }),
      { path: 'tournaments', ...L.tournaments },
      { path: 'tournaments/:tournamentId', ...L.tournamentDetails },
      ...featureRoute('reservations', { path: 'search', ...L.search }),
      ...featureRoute('campus', { path: 'campus', ...L.campus }),
      ...featureRoute('campus', { path: 'campus/:packageId', ...L.campusDetail }),
      ...featureRoute('shop', { path: 'shop', ...L.shop }),
      ...featureRoute('shop', { path: 'shop/:productId', ...L.shopDetail }),
      ...featureRoute('shop', { path: 'cart', ...L.cart }),
      { path: 'login', ...L.login },
      { path: 'auth/callback', ...L.authCallback },
      { path: 'complete-google-profile', ...L.googleProfile },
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
        Component: guardPage('managerDashboard'),
        children: [
          {
            Component: ManagerLayout,
            children: [
              { Component: guardPage('managerDashboard'), children: [{ path: 'manager/dashboard', ...L.managerDashboard }] },
              { Component: guardPage('managerTournaments'), children: [{ path: 'manager/tournaments', ...L.managerTournaments }] },
              { Component: guardPage('members'), children: [{ path: 'manager/members', ...L.clubMembers }] },
              { Component: guardPage('managerPayments'), children: [{ path: 'manager/payments', ...L.clubPayments }] },
              { Component: guardPage('clubSubscriptions'), children: [{ path: 'manager/club-subscriptions', ...L.clubSubscriptions }] },
              { Component: guardPage('membershipCatalog'), children: [{ path: 'manager/membership-catalog', ...L.membershipCatalog }] },
              { Component: guardPage('managerShop'), children: [
                { path: 'manager/shop', ...L.managerShop },
                { path: 'manager/shop/orders', ...L.managerShop },
              ] },
            ],
          },
        ],
      },
      {
        Component: ProfileRoleLayout,
        children: [{ Component: guardPage('profile'), children: [{ path: 'profile', ...L.profile }] }],
      },
      {
        Component: AppLayout,
        children: [
          ...featureRoute('shop', { path: 'checkout', ...L.checkout }),
          ...featureRoute('notifications', { path: 'notifications', ...L.notifications }),
          { Component: guardPage('adminDashboard'), children: [{ path: 'admin/dashboard', ...L.adminDashboard }] },
          { Component: guardPage('responsibles'), children: [{ path: 'admin/responsibles', ...L.responsibles }] },
          { Component: guardPage('adminMembers'), children: [{ path: 'admin/club-members', ...L.clubMembers }] },
          { Component: guardPage('clubSubscriptions'), children: [
            { path: 'admin/club-subscriptions', ...L.clubSubscriptions },
          ] },
          { Component: guardPage('membershipCatalog'), children: [
            { path: 'admin/membership-catalog', ...L.membershipCatalog },
          ] },
          { Component: guardPage('scoring'), children: [{ path: 'scoring', ...L.scorekeeper }] },
          ...featureRoute('reservations', { path: 'my-reservations', ...L.myReservations }),
          ...featureRoute('clubs', { path: 'my-clubs', ...L.myClubs }),
          ...featureRoute('shop', { path: 'orders', ...L.myOrders }),
          ...featureRoute('shop', { path: 'orders/:orderId/pay', ...L.orderPayment }),
          ...featureRoute('memberships', { path: 'memberships/:membershipId/subscribe', ...L.membershipPayment }),
          ...featureRoute('campus', { path: 'my-campus', ...L.myCampus }),
          {
            Component: guardPage('registrations'),
            children: [{ path: 'my-registrations', ...L.myRegistrations }],
          },
          {
            Component: guardPage('tournamentsAdmin'),
            children: [
              { path: 'manage-tournaments', ...L.manageTournaments },
              { path: 'manage-tournaments/registrations', ...L.tournamentParticipants },
              { path: 'manage-tournaments/:id/participants', ...L.tournamentParticipants },
              { path: 'manage-tournaments/programme', ...L.competitionAdmin },
              { path: 'manage-tournaments/:competitionId/programme', ...L.competitionAdmin },
              { path: 'apex-players', Component: LegacyPlayersRedirect },
              ...featureRoute('planning', { path: 'admin/planning', ...L.adminPlanning }),
              ...featureRoute('competitions', { path: 'admin/competitions', ...L.competitionAdmin }),
              ...featureRoute('testData', { path: 'admin/test-data', ...L.testData }),
              { path: 'users', ...L.users },
              { path: 'audit', ...L.audit },
              { path: 'admin/settings', ...L.sessionSettings },
              ...featureRoute('clubs', { path: 'clubs', ...L.clubsManagement }),
              ...featureRoute('shop', { path: 'manage-shop', ...L.shopManagement }),
              ...featureRoute('memberships', { path: 'manage-memberships', ...L.membershipsManagement }),
            ],
          },
        ],
      },
    ],
  },
  { path: '/403', ...L.forbidden, HydrateFallback: WorkspaceLoading, ErrorBoundary: WorkspaceError },
  { path: '*', ...L.notFound, HydrateFallback: WorkspaceLoading, ErrorBoundary: WorkspaceError },
];

// Disabled pages are public fallbacks so they resolve before authentication.
configuredRoutes[0].children?.push(...unavailable, ...legacyCompetitionRoutes, ...retiredClubRoutes);
export const routes = configuredRoutes;
