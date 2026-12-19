export interface ManagerListProps {
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
    phoneNumber?: string | null;
    status?: 'ACTIVE' | 'SUSPENDED';
    clubId?: string | null;
}
