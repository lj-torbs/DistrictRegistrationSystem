import type { DelegateCategory } from '../utils/categories';
export type DelegateRole =
  | 'delegate'
  | 'pastor'
  | 'driver'
  | 'guardian'
  | 'working committee';

export type PreRegistrationStatus = 'pending' | 'approved' | 'rejected';

export type RegistrationType = 'onsite' | 'pre_registration';

export type AgeCategory = 'Children' | 'Young Teens' | 'Young People' | 'Adults' | 'Unknown';

export interface EventSettings {
  id: number;
  event_name: string;
  event_tagline: string;
  pre_reg_fee: number;
  onsite_fee: number;
  church_contribution_fee: number;
  updated_at: string;
}

export interface EventSettingsUpdate {
  event_name?: string;
  event_tagline?: string;
  pre_reg_fee?: number;
  onsite_fee?: number;
  church_contribution_fee?: number;
}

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
  is_admin: boolean;
  is_active: boolean;
  can_view_finance?: boolean;
  can_toggle_food?: boolean;
  has_completed_tutorial?: boolean;
  role_label?: string | null;
  created_at?: string | null;
}

export interface Officer extends User {
  updated_at?: string | null;
}

export interface OfficerCreatePayload {
  name: string;
  email: string;
  password: string;
  role_label?: string | null;
  is_admin?: boolean;
  is_active?: boolean;
  can_view_finance?: boolean;
  can_toggle_food?: boolean;
}

export interface OfficerUpdatePayload {
  name?: string;
  email?: string;
  role_label?: string | null;
  is_admin?: boolean;
  is_active?: boolean;
  can_view_finance?: boolean;
  can_toggle_food?: boolean;
}

export interface OfficerPasswordResetPayload {
  password: string;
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
  contribution_paid: boolean;
  contribution_amount: number | null;
  contribution_paid_at: string | null;
  contribution_notes: string | null;
  contribution_receipt_number?: string | null;
}

export interface ChurchContributionUpdate {
  contribution_paid: boolean;
  contribution_amount?: number | null;
  receipt_number?: string | null;
  contribution_notes?: string | null;
}

export interface Delegate {
  id: number;
  last_name: string;
  first_name: string;
  middle_name: string | null;
  suffix: string;
  nickname: string | null;
  age: number | null;
  age_category: AgeCategory;
  role: DelegateRole;
  is_pk: boolean;
  category: DelegateCategory | null;
  concerns: string | null;
  registration_type: RegistrationType;
  amount_paid: number | null;
  fee_note?: string | null;
  include_food?: boolean;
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
  age: number | null;
  role?: DelegateRole;
  is_pk?: boolean;
  category?: DelegateCategory | '' | null;
  concerns?: string | null;
  registration_type?: RegistrationType;
  amount_paid?: number | null;
  fee_note?: string | null;
  include_food?: boolean;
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
  age: number | null;
  role?: DelegateRole;
  is_pk?: boolean;
  category?: DelegateCategory | '' | null;
  concerns?: string | null;
  registration_type?: RegistrationType;
  amount_paid?: number | null;
  fee_note?: string | null;
  include_food?: boolean;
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
  age: number | null;
  age_category: AgeCategory;
  role: DelegateRole;
  is_pk: boolean;
  category: DelegateCategory | null;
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
  age: number | null;
  role?: DelegateRole;
  is_pk?: boolean;
  category?: DelegateCategory | '' | null;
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

export type DelegateSortKey = 'newest' | 'name' | 'age' | 'role' | 'church' | 'fee';

export interface DelegateListResponse extends PaginatedResponse<Delegate> {
  /** Counts over every delegate matching the filters, not only the current page. */
  summary?: {
    pastors: number;
    pk: number;
    no_fee: number;
    food_included?: number;
    food_excluded?: number;
  };
}

export interface ZoneSummaryItem {
  zone_id: number;
  zone_name: string;
  count: number;
  onsite_count: number;
  prereg_approved_count: number;
  prereg_pending_count: number;
  combined_total: number;
  pastors_count: number;
  total_amount: number;
}

export interface AnalyticsOverview {
  total_delegates: number;
  total_pre_registrations: number;
  pending_pre_registrations: number;
  total_churches: number;
  total_pk: number;
  total_pastors: number;
  pending_pastors: number;
  combined_total_delegates: number;
  onsite_delegates_count: number;
  prereg_approved_count: number;
  food_included_count?: number;
  no_fee_count?: number;
  food_excluded_count?: number;
  onsite_amount_total: number;
  prereg_approved_amount_total: number;
  prereg_pending_amount_total: number;
  confirmed_amount_total: number;
  registration_amount_total: number;
  churches_paid_count: number;
  church_contributions_total: number;
  other_funds_total?: number;
  grand_total_amount: number;
  settings: EventSettings;
  zones: ZoneSummaryItem[];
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

export interface BudgetCategory {
  id: number;
  name: string;
  allocated_amount: number;
  spent_amount: number;
  remaining_amount: number;
  sort_order: number;
  updated_at: string;
}

export interface WorkingCommitteeMember {
  id: number;
  full_name: string;
  nickname: string | null;
  church_name: string;
  zone_name: string;
}

export interface ExpenseVoucher {
  id: number;
  voucher_number: string;
  voucher_date: string;
  expense_type: string;
  receipt_numbers: string[];
  prepared_by_delegate_id: number | null;
  prepared_by: string;
  approved_by_delegate_id: number | null;
  approved_by: string;
  received_by: string;
  remarks: string | null;
  amount: number;
  change_returned: number;
  net_amount: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseVoucherCreatePayload {
  voucher_date?: string | null;
  expense_type: string;
  receipt_numbers?: string[];
  prepared_by_delegate_id: number;
  approved_by_delegate_id: number;
  received_by: string;
  remarks?: string | null;
  amount: number;
  change_returned?: number;
}

export interface ExpenseVoucherUpdatePayload {
  voucher_date?: string | null;
  expense_type?: string;
  receipt_numbers?: string[];
  prepared_by_delegate_id?: number | null;
  approved_by_delegate_id?: number | null;
  received_by?: string;
  remarks?: string | null;
  amount?: number;
  change_returned?: number;
}

export type ExpenseVoucherCreate = ExpenseVoucherCreatePayload;
export type ExpenseVoucherUpdate = ExpenseVoucherUpdatePayload;

export interface ExpenseVoucherSukliUpdate {
  change_returned: number;
}

export interface CashFlowSummary {
  onsite_amount_total: number;
  prereg_approved_amount_total: number;
  prereg_pending_amount_total: number;
  confirmed_registrations_total: number;
  registration_amount_total: number;
  church_contributions_total: number;
  other_funds_total?: number;
  total_cash_in: number;
  confirmed_cash_in: number;
  total_gross_released: number;
  total_change_returned: number;
  total_net_expenses: number;
  ending_cash_balance: number;
  confirmed_ending_cash_balance: number;
  total_budget_allocated: number;
  vouchers_count: number;
  categories: BudgetCategory[];
}

export interface FundEntry {
  id: number;
  category: string;
  amount: number;
  entry_date: string;
  reference_number: string | null;
  recorded_by: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FundEntryCreatePayload {
  category: string;
  amount: number;
  entry_date?: string | null;
  reference_number?: string | null;
  recorded_by: string;
  notes?: string | null;
}

export type FundEntryUpdatePayload = Partial<FundEntryCreatePayload>;
