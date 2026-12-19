export type ResponsibleStatus = 'ACTIVE' | 'SUSPENDED';

export interface ResponsibleClub {
  id: string;
  name: string;
  logoURL: string;
  status: string;
}

/** Shape returned by GET /api/admin/responsibles (User DTO + assigned club). */
export interface Responsible {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  phoneNumber: string;
  status: ResponsibleStatus;
  role: 'MANAGER';
  clubId: string;
  clubName: string;
  registerAt: string;
  club: ResponsibleClub | null;
}

export interface ResponsibleList {
  items: Responsible[];
  clubs: ResponsibleClub[];
  pagination: {
    currentPage: number;
    perPage: number;
    total: number;
    lastPage: number;
  };
}

export interface ResponsibleFilters {
  search?: string;
  status?: ResponsibleStatus | '';
  clubId?: string | '';
  perPage?: number;
  page?: number;
}

export interface CreateResponsibleRequest {
  clubId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  temporaryPassword: string;
  status?: ResponsibleStatus;
}

export interface UpdateResponsibleRequest {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
}
