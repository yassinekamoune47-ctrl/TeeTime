import { api } from '@/api/apiConfig';

export interface AuditEvent {
  id: number;
  action: string;
  reason?: string | null;
  guestMerge?: { playerId: string; registrationCount: number };
  scoringAssignment?: { groupId: string; before: number | null; after: number | null };
  scoreCorrection?: { before: number; after: number };
  actor_id: number | null;
  subject_type: string;
  subject_id: string;
  created_at: string;
}

interface AuditPage {
  data: AuditEvent[];
  last_page: number;
  total: number;
}

export async function getAuditEvents(page: number, signal: AbortSignal): Promise<AuditPage> {
  const response = await api.get<AuditPage>('/admin/audit', { params: { page }, signal });
  return response.data;
}
