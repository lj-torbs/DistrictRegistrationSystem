export type DelegateRole =
  | 'delegate'
  | 'pastor'
  | 'driver'
  | 'guardian'
  | 'working committee';

export type PreRegistrationStatus = 'pending' | 'approved' | 'rejected';

export type AgeCategory = 'Children' | 'Young Teens' | 'Young People' | 'Adults';

export const DELEGATE_ROLES: { value: DelegateRole; label: string }[] = [
  { value: 'delegate', label: 'Delegate' },
  { value: 'pastor', label: 'Pastor' },
  { value: 'driver', label: 'Driver' },
  { value: 'guardian', label: 'Guardian' },
  { value: 'working committee', label: 'Working Committee' },
];

export const PRE_REG_STATUSES: { value: PreRegistrationStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface PublicZone {
  id: number;
  zone_name: string;
}

export interface PublicCircuit {
  id: number;
  circuit_name: string;
  zone_id: number;
}

export interface PublicChurch {
  id: number;
  church_name: string;
  circuit_id: number;
}

export interface Zone {
  id: number;
  zone_name: string;
  circuits_count: number;
  delegates_count: number;
}

export interface Circuit {
  id: number;
  circuit_name: string;
  zone_id: number;
  zone_name: string;
  churches_count: number;
  delegates_count: number;
}

export interface Church {
  id: number;
  church_name: string;
  circuit_id: number;
  circuit_name: string;
  zone_id: number;
  zone_name: string;
  delegates_count: number;
}

export interface Delegate {
  id: number;
  last_name: string;
  first_name: string;
  middle_name: string | null;
  suffix: string;
  nickname: string | null;
  age: number;
  age_category: AgeCategory;
  role: DelegateRole;
  is_pk: boolean;
  concerns: string | null;
  zone_id: number;
  zone_name: string;
  circuit_id: number;
  circuit_name: string;
  church_id: number;
  church_name: string;
  created_at: string;
}

export interface DelegateCreate {
  last_name: string;
  first_name: string;
  middle_name?: string | null;
  suffix?: string;
  nickname?: string | null;
  age: number;
  role?: DelegateRole;
  is_pk?: boolean;
  concerns?: string | null;
  zone_id: number;
  circuit_id: number;
  church_id: number;
}

export type DelegateUpdate = Partial<DelegateCreate>;

export interface DelegateBatchItem {
  last_name: string;
  first_name: string;
  middle_name?: string | null;
  suffix?: string;
  nickname?: string | null;
  age: number;
  role?: DelegateRole;
  is_pk?: boolean;
  concerns?: string | null;
}

export interface DelegateBatchPayload {
  zone_id: number;
  circuit_id: number;
  church_id: number;
  delegates: DelegateBatchItem[];
}

export interface DelegateBatchResponse {
  created: Delegate[];
  count: number;
}

export interface PreRegistration {
  id: number;
  last_name: string;
  first_name: string;
  middle_name: string | null;
  suffix: string;
  nickname: string | null;
  age: number;
  age_category: AgeCategory;
  role: DelegateRole;
  is_pk: boolean;
  concerns: string | null;
  contact_number: string | null;
  amount_paid: number | null;
  reference_number: string | null;
  proof_of_payment_url: string | null;
  status: PreRegistrationStatus;
  submission_date: string;
  zone_id: number;
  zone_name: string;
  circuit_id: number;
  circuit_name: string;
  church_id: number;
  church_name: string;
  created_at: string;
}

export interface PreRegistrationCreate {
  last_name: string;
  first_name: string;
  middle_name?: string | null;
  suffix?: string;
  nickname?: string | null;
  age: number;
  role?: DelegateRole;
  is_pk?: boolean;
  concerns?: string | null;
  contact_number?: string | null;
  amount_paid?: number | null;
  reference_number?: string | null;
  status?: PreRegistrationStatus;
  zone_id: number;
  circuit_id: number;
  church_id: number;
}

export type PreRegistrationUpdate = Partial<PreRegistrationCreate>;

export interface ApprovePreRegistrationResponse {
  pre_registration: PreRegistration;
  delegate: Delegate;
}

export interface CsvImportResult {
  imported: number;
  skipped: number;
  failed: number;
  errors: string[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface AnalyticsOverview {
  total_delegates: number;
  total_pre_registrations: number;
  pending_pre_registrations: number;
  total_churches: number;
  total_pk: number;
  zones: { zone_id: number; zone_name: string; count: number }[];
  roles: { role: string; count: number }[];
  age_categories: { category: string; count: number }[];
  top_church: { church_name: string; count: number } | null;
}

export interface ZoneChartResponse {
  total: number;
  role: string | null;
  items: { zone_id: number; zone_name: string; count: number }[];
}

export interface AgeChartResponse {
  items: { age: number; count: number }[];
}
