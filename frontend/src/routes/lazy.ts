const lazyLanding = () =>
  import('@/features/landing/pages/LandingPage').then((m) => ({ Component: m.default }));

const lazyPlaceholder = () =>
  import('@/components/shared/PlaceHolder').then((m) => ({ Component: m.default }));

const lazyClubs = () =>
  import('@/features/clubs/pages/SearchPage').then((m) => ({ Component: m.default }));

const lazyClubDetail = () =>
  import('@/features/clubs/pages/ClubDetailsPage').then((m) => ({ Component: m.default }));

const lazyReservations = () =>
  import('@/features/reservations/pages/SessionPage').then((m) => ({ Component: m.default }));

const lazyReservationBrowse = () =>
  import('@/features/reservations/pages/ReservationPage').then((m) => ({ Component: m.default }));

const lazyTournaments = () =>
  import('@/features/tournaments/pages/TournamentsPage').then((m) => ({ Component: m.default }));

const lazyMemberships = () =>
  import('@/features/memberships/pages/MembershipsPage').then((m) => ({ Component: m.default }));

const lazyMembershipPayment = () =>
  import('@/features/memberships/pages/MembershipPaymentPage').then((m) => ({ Component: m.default }));

const lazyLogin = () =>
  import('@/features/auth/pages/LoginPage').then((m) => ({ Component: m.default }));

const lazyMfaVerification = () =>
    import('@/features/auth/pages/MfaVerificationPage').then((m) => ({ Component: m.default }));

const lazyRegister = () =>
  import('@/features/auth/pages/RegisterPage').then((m) => ({ Component: m.default }));

const lazyShop = () =>
  import('@/features/shop/pages/ShopPage').then((m) => ({ Component: m.default }));

const lazyShopDetail = () =>
  import('@/features/shop/pages/ProductDetailPage').then((m) => ({ Component: m.default }));

const lazyOrderPayment = () =>
  import('@/features/shop/pages/PaymentPage').then((m) => ({ Component: m.default }));

// Shared
const LazyDashboard = () =>
  import('@/features/dashboard/pages/DashboardPage').then((m) => ({ Component: m.default }));

export const dashboardModules = {
  ADMIN: () => import('@/features/dashboard/components/ApexDashboard'),
  MANAGER: () => import('@/features/dashboard/components/ManagerDashboard'),
  PLAYER: () => import('@/features/dashboard/components/PlayerDashboard'),
};

const LazyNotifications = () =>
  import('@/features/notifications/pages/NotificationsPage').then((m) => ({ Component: m.default }));

const lazyProfile = () =>
  import('@/features/profile/pages/ProfilePage').then((m) => ({ Component: m.default }));


// Player
const lazyMyReservations = () =>
  import('@/features/player/pages/MyReservationsPage').then((m) => ({ Component: m.default }));

const lazyMyClubs = () =>
  import('@/features/player/pages/MyClubsPage').then((m) => ({ Component: m.default }));

const lazyMyOrders = () =>
  import('@/features/player/pages/MyOrdersPage').then((m) => ({ Component: m.default }));

const lazyMyCampus = () =>
  import('@/features/player/pages/MyCampusPage').then((m) => ({ Component: m.default }));


const lazyManageTournaments = () =>
  import('@/features/manager/pages/ManageTournamentsPage').then((m) => ({ Component: m.default }));

// Admin
const lazyUsers = () =>
  import('@/features/admin/pages/UsersPage').then((m) => ({ Component: m.default }));

const lazyClubsManagement = () =>
  import('@/features/admin/pages/ClubsManagementPage').then((m) => ({ Component: m.default }));

const lazyShopManagement = () =>
  import('@/features/admin/pages/ShopManagementPage').then((m) => ({ Component: m.default }));

const lazyMembershipsManagement = () =>
  import('@/features/admin/pages/MembershipsManagementPage').then((m) => ({ Component: m.default }));

// ─── Public ───
export const landing = { lazy: lazyLanding };
export const clubs = { lazy: lazyClubs };
export const clubProfile = { lazy: lazyClubDetail };
export const reservations = { lazy: lazyReservations };
export const reservationBrowse = { lazy: lazyReservationBrowse };
export const search = { lazy: lazyClubs };
export const campus = { lazy: lazyPlaceholder };
export const campusDetail = { lazy: lazyPlaceholder };
export const shop = { lazy: lazyShop };
export const shopDetail = { lazy: lazyShopDetail };
export const login = { lazy: lazyLogin };
export const mfaVerification = { lazy: lazyMfaVerification };
export const register = { lazy: lazyRegister };
const lazyPasswordRecovery = () =>
  import('@/features/auth/pages/PasswordRecoveryPage').then(m => ({ Component: m.default }));
export const forgotPassword = { lazy: lazyPasswordRecovery };
export const resetPassword = { lazy: lazyPasswordRecovery };
export const verifyEmail = { lazy: lazyPlaceholder };

// ─── shared ───
export const platformDashboard = { lazy: () => import('@/features/dashboard/components/AdminDashboard').then(module => ({ Component: module.default })) };

export const dashboard = { lazy: LazyDashboard };
export const notifications = { lazy: LazyNotifications };
export const profile = { lazy: lazyProfile };

// ─── Player ───
export const myReservations = { lazy: lazyMyReservations };
export const myClubs = { lazy: lazyMyClubs };
export const myOrders = { lazy: lazyMyOrders };
export const myCampus = { lazy: lazyMyCampus };
export const orderPayment = { lazy: lazyOrderPayment };

export const manageTournaments = { lazy: lazyManageTournaments };

// ─── Admin ───
export const users = { lazy: lazyUsers };
export const clubsManagement = { lazy: lazyClubsManagement };
export const shopManagement = { lazy: lazyShopManagement };
export const membershipsManagement = { lazy: lazyMembershipsManagement };

// ─── Errors ───
export const forbidden = { lazy: lazyPlaceholder };
export const notFound = { lazy: lazyPlaceholder };

export const tournaments = { lazy: lazyTournaments };
export const tournamentDetails = { lazy: () => import('@/features/tournaments/pages/TournamentDetailsPage').then(m => ({ Component: m.default })) };
export const myRegistrations = { lazy: () => import('@/features/tournaments/pages/MyRegistrationsPage').then(m => ({ Component: m.default })) };
export const tournamentParticipants = { lazy: () => import('@/features/tournaments/pages/TournamentParticipantsPage').then(m => ({ Component: m.default })) };

export const memberships = { lazy: lazyMemberships };

export const membershipPayment = { lazy: lazyMembershipPayment };

export const competitionAdmin = { lazy: () => import('@/features/tournaments/pages/CompetitionAdminPage').then(m => ({ Component: m.default })) };
export const scorekeeper = { lazy: () => import('@/features/tournaments/pages/ScorekeeperPage').then(m => ({ Component: m.default })) };
export const testData = { lazy: () => import('@/features/admin/pages/TestDataPage').then(m => ({ Component: m.default })) };

export const adminPlanning = { lazy: () => import('@/features/admin/pages/AdminPlanningPage').then(m => ({ Component: m.default })) };

export const audit = { lazy: () => import('@/features/admin/pages/AuditPage').then(module => ({ Component: module.default })) };
export const sessionSettings = { lazy: () => import('@/features/admin/pages/SessionSettingsPage').then(module => ({ Component: module.default })) };
