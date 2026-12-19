export interface ManagerKpis {
    todayReservations: number;
    pendingRequests: number;
    members: number;
    todayRevenue: number;
    totalMembers: number;
    activeSubscriptions: number;
    expiredSubscriptions: number;
    paidTotal: number;
    pendingPayments: number;
    pendingPaymentTotal: number;
    tournaments: number;
}

export interface AdminDashboardData {
    kpis: {
        totalUsers: number; totalPlayers: number; totalManagers: number; totalInfluencers: number;
        totalClubs: number; activeClubs: number; reservationsLast30Days: number;
        reservationsTrendPct: number; pendingReservations: number; pendingMembershipRequests: number;
        activeTournaments: number; revenueLast30Days: number; revenueTrendPct: number; newUsersThisMonth: number;
    };
    usersGrowth: { month: string; players: number; managers: number; influencers: number }[];
    reservationsTrend: { date: string; count: number }[];
    topClubs: { name: string; count: number }[];
    recentReservations: { id: string; [key: string]: unknown }[];
    pendingReservationRequests: { id: string; [key: string]: unknown }[];
}

/** date formatted as "YYYY-MM-DD", rate as a 0–100 percentage */
export interface DailyRatePoint {
    date: string;
    rate: number;
}

/** status: PENDING / ACCEPTED / REJECTED */
export interface StatusCountPoint {
    status: string;
    count: number;
}

/** date formatted as "YYYY-MM-DD", revenue in MAD (green fees) */
export interface DailyRevenuePoint {
    date: string;
    revenue: number;
}

export interface ManagerClubIdentity {
    id: string;
    name: string;
    logoURL: string;
    city: string;
}

export interface ManagerDashboardData {
    kpis: ManagerKpis;
    utilization: DailyRatePoint[];
    reservationsByStatus: StatusCountPoint[];
    revenue: DailyRevenuePoint[];
    recentActivity: { id: string; action: string; createdAt: string | null }[];
    club?: ManagerClubIdentity | null;
}

export interface PlayerKpis {
    /** "HH:mm" of the next reservation, or null when there is none */
    nextTeeTime: string | null;
    totalReservations: number;
    clubsCount: number;
    upcomingCount: number;
}

/** The closest upcoming reservation (PENDING or ACCEPTED). date "yyyy-MM-dd", time "HH:mm" */
export interface NextReservation {
    reservationId: string;
    clubName: string;
    clubLogoURL: string | null;
    courseName: string;
    courseImage: string | null;
    holeCount: number;
    date: string;
    time: string;
    players: number;
    status: string;
}

/** Last past reservation, most recent first. date "yyyy-MM-dd", time "HH:mm" */
export interface RecentReservation {
    id: string;
    clubName: string;
    date: string;
    time: string;
    status: string;
}

/** Clubs where the player holds an ACTIVE membership */
export interface PlayerClub {
    clubId: string;
    clubName: string;
    clubCity: string;
    clubLogoURL: string | null;
    membershipTitle: string;
}

export interface PlayerDashboardData {
    kpis: PlayerKpis;
    /** null when there is no upcoming reservation — hide the section */
    nextReservation: NextReservation | null;
    recentReservations: RecentReservation[];
    myClubs: PlayerClub[];
}
