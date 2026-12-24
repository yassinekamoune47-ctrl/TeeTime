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

const lazyAuthCallback = () =>
  import('@/features/auth/pages/AuthCallbackPage').then((m) => ({ Component: m.default }));

const lazyGoogleProfile = () =>
  import('@/features/auth/pages/GoogleProfilePage').then((m) => ({ Component: m.default }));

const lazyRegister = () =>
  import('@/features/auth/pages/RegisterPage').then((m) => ({ Component: m.default }));

const lazyShop = () =>
  import('@/features/shop/pages/ShopPage').then((m) => ({ Component: m.default }));

const lazyShopDetail = () =>
  import('@/features/shop/pages/ProductDetailPage').then((m) => ({ Component: m.default }));

const lazyCart = () => import('@/features/shop/pages/CartPage').then((m) => ({ Component: m.default }));
const lazyCheckout = () => import('@/features/shop/pages/CheckoutPage').then((m) => ({ Component: m.default }));

const lazyOrderPayment = () =>
  import('@/features/shop/pages/PaymentPage').then((m) => ({ Component: m.default }));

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

const lazyClubMembers = () =>
  import('@/features/manager/pages/ClubMembersPage').then((m) => ({ Component: m.default }));

const lazyClubSubscriptions = () =>
  import('@/features/manager/pages/ClubSubscriptionsPage').then((m) => ({ Component: m.default }));

const lazyMembershipCatalog = () =>
  import('@/features/admin/pages/MembershipCatalogPage').then((m) => ({ Component: m.default }));

const lazyManagerDashboard = () =>
  import('@/features/dashboard/components/ManagerDashboard').then((m) => ({ Component: m.default }));

const lazyAdminDashboard = () =>
  import('@/features/dashboard/components/AdminDashboard').then((m) => ({ Component: m.default }));

const lazyClubPayments = () =>
  import('@/features/manager/pages/ClubPaymentsPage').then((m) => ({ Component: m.default }));

const lazyManagerTournaments = () =>
  import('@/features/manager/pages/ClubTournamentsPage').then((m) => ({ Component: m.default }));

// Admin
const lazyUsers = () =>
  import('@/features/admin/pages/UsersPage').then((m) => ({ Component: m.default }));

const lazyClubsManagement = () =>
  import('@/features/admin/pages/ClubsManagementPage').then((m) => ({ Component: m.default }));

const lazyShopManagement = () =>
  import('@/features/admin/pages/ShopManagementPage').then((m) => ({ Component: m.default }));

const lazyManagerShop = () =>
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
export const cart = { lazy: lazyCart };
export const checkout = { lazy: lazyCheckout };
export const login = { lazy: lazyLogin };
export const mfaVerification = { lazy: lazyMfaVerification };
export const authCallback = { lazy: lazyAuthCallback };
export const googleProfile = { lazy: lazyGoogleProfile };
export const register = { lazy: lazyRegister };
const lazyPasswordRecovery = () =>
  import('@/features/auth/pages/PasswordRecoveryPage').then(m => ({ Component: m.default }));
export const forgotPassword = { lazy: lazyPasswordRecovery };
export const resetPassword = { lazy: lazyPasswordRecovery };
export const verifyEmail = { lazy: lazyPlaceholder };

// ─── shared ───
export const notifications = { lazy: LazyNotifications };
export const profile = { lazy: lazyProfile };

// ─── Player ───
export const myReservations = { lazy: lazyMyReservations };
export const myClubs = { lazy: lazyMyClubs };
export const myOrders = { lazy: lazyMyOrders };
export const myCampus = { lazy: lazyMyCampus };
export const orderPayment = { lazy: lazyOrderPayment };

export const manageTournaments = { lazy: lazyManageTournaments };
export const clubMembers = { lazy: lazyClubMembers };
export const clubSubscriptions = { lazy: lazyClubSubscriptions };
export const membershipCatalog = { lazy: lazyMembershipCatalog };
export const managerDashboard = { lazy: lazyManagerDashboard };
export const adminDashboard = { lazy: lazyAdminDashboard };
export const clubPayments = { lazy: lazyClubPayments };
export const managerTournaments = { lazy: lazyManagerTournaments };

const lazyResponsibles = () =>
  import('@/features/admin/pages/ResponsiblesPage').then((m) => ({ Component: m.default }));

// ─── Admin ───
export const users = { lazy: lazyUsers };
export const responsibles = { lazy: lazyResponsibles };
export const clubsManagement = { lazy: lazyClubsManagement };
export const shopManagement = { lazy: lazyShopManagement };
export const managerShop = { lazy: lazyManagerShop };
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
