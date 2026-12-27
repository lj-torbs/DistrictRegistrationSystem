import type {
  AgeChartResponse,
  AnalyticsOverview,
  ApprovePreRegistrationResponse,
  AuthResponse,
  BudgetCategory,
  CashFlowSummary,
  Church,
  ChurchContributionUpdate,
  Circuit,
  CsvImportResult,
  Delegate,
  DelegateBatchPayload,
  DelegateBatchResponse,
  DelegateListResponse,
  DelegateCreate,
  DelegateUpdate,
  EventSettings,
  EventSettingsUpdate,
  ExpenseVoucher,
  ExpenseVoucherCreatePayload,
  ExpenseVoucherUpdatePayload,
  FundEntry,
  FundEntryCreatePayload,
  FundEntryUpdatePayload,
  Officer,
  OfficerCreatePayload,
  OfficerUpdatePayload,
  PaginatedResponse,
  PreRegistration,
  PreRegistrationCreate,
  PreRegistrationUpdate,
  PublicChurch,
  PublicCircuit,
  PublicZone,
  User,
  WorkingCommitteeMember,
  Zone,
  ZoneChartResponse,
} from '../types';
import { cachedGet } from '../utils/offlineSync';

export const TOKEN_STORAGE_KEY = 'zoneid_access_token';

/**
 * Optional backend origin (e.g. "https://sidlak-backend.onrender.com") when frontend is hosted on Vercel.
 * Leave unset in local dev / Docker where Vite/Nginx proxies `/api` and `/uploads` on the same origin.
 */
export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

function buildQuery(params?: Record<string, string | number | boolean | null | undefined>): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  let detail: unknown = null;
  let message = `Request failed (${res.status})`;

  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      detail = data?.detail ?? data;
      if (typeof data?.detail === 'string') {
        message = data.detail;
      } else if (Array.isArray(data?.detail)) {
        message = data.detail
          .map((item: { loc?: (string | number)[]; msg?: string }) => {
            const field = item.loc ? item.loc[item.loc.length - 1] : '';
            return field ? `${field}: ${item.msg}` : item.msg || 'Validation error';
          })
          .join('; ');
      } else if (typeof data?.message === 'string') {
        message = data.message;
      }
    } else {
      const text = await res.text();
      if (text) message = text.slice(0, 200);
    }
  } catch {
    // keep default message
  }

  return new ApiError(res.status, message, detail);
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    isFormData?: boolean;
    auth?: boolean;
    responseType?: 'json' | 'blob' | 'void';
  } = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    isFormData = false,
    auth = true,
    responseType = 'json',
  } = options;

  const headers: Record<string, string> = {};
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }
  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_ORIGIN}/api${path}`, {
    method,
    headers,
    body:
      body === undefined
        ? undefined
        : isFormData
          ? (body as FormData)
          : JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await parseErrorResponse(res);
    if (res.status === 401 && auth && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw err;
  }

  if (responseType === 'void' || res.status === 204) {
    return undefined as T;
  }
  if (responseType === 'blob') {
    return (await res.blob()) as T;
  }
  return (await res.json()) as T;
}

export const api = {
  // Auth
  auth: {
    login: (email: string, password: string) =>
      request<AuthResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
        auth: false,
      }),
    me: () => request<User>('/auth/me'),
    completeTutorial: () =>
      request<User>('/auth/complete-tutorial', { method: 'POST' }),
  },

  // Officers (Admin only)
  officers: {
    list: (params?: { search?: string; status?: string }) =>
      request<Officer[]>(`/officers${buildQuery(params)}`),
    create: (data: OfficerCreatePayload) =>
      request<Officer>('/officers', { method: 'POST', body: data }),
    update: (id: number, data: OfficerUpdatePayload) =>
      request<Officer>(`/officers/${id}`, { method: 'PUT', body: data }),
    resetPassword: (id: number, password: string) =>
      request<Officer>(`/officers/${id}/reset-password`, {
        method: 'POST',
        body: { password },
      }),
    delete: (id: number) =>
      request<void>(`/officers/${id}`, { method: 'DELETE', responseType: 'void' }),
  },

  // Public (no auth)
  public: {
    getSettings: () =>
      cachedGet('public_settings', () => request<EventSettings>('/public/settings', { auth: false })),
    getZones: () =>
      cachedGet('public_zones', () => request<PublicZone[]>('/public/zones', { auth: false })),
    getCircuits: (zone_id?: number | string) => {
      const q = buildQuery({ zone_id });
      return cachedGet(`public_circuits_${q || 'all'}`, () =>
        request<PublicCircuit[]>(`/public/circuits${q}`, { auth: false })
      );
    },
    getChurches: (circuit_id?: number | string) => {
      const q = buildQuery({ circuit_id });
      return cachedGet(`public_churches_${q || 'all'}`, () =>
        request<PublicChurch[]>(`/public/churches${q}`, { auth: false })
      );
    },
    createPreRegistration: (formData: FormData) =>
      request<PreRegistration>('/public/pre-registrations', {
        method: 'POST',
        body: formData,
        isFormData: true,
        auth: false,
      }),
    createPreRegistrationBatch: (formData: FormData) =>
      request<PreRegistration[]>('/public/pre-registrations/batch', {
        method: 'POST',
        body: formData,
        isFormData: true,
        auth: false,
      }),
  },

  // Dynamic Event & Registration Fee Settings
  settings: {
    get: () => cachedGet('settings', () => request<EventSettings>('/settings')),
    update: (data: EventSettingsUpdate) =>
      request<EventSettings>('/settings', { method: 'PUT', body: data }),
  },

  // Zones
  zones: {
    list: (search?: string) => {
      const q = buildQuery({ search });
      return cachedGet(`zones_${q || 'all'}`, () => request<Zone[]>(`/zones${q}`));
    },
    create: (zone_name: string) =>
      request<Zone>('/zones', { method: 'POST', body: { zone_name } }),
    update: (id: number, zone_name: string) =>
      request<Zone>(`/zones/${id}`, { method: 'PUT', body: { zone_name } }),
    delete: (id: number) =>
      request<void>(`/zones/${id}`, { method: 'DELETE', responseType: 'void' }),
  },

  // Circuits
  circuits: {
    list: (params?: { zone_id?: number | string; search?: string }) => {
      const q = buildQuery(params);
      return cachedGet(`circuits_${q || 'all'}`, () => request<Circuit[]>(`/circuits${q}`));
    },
    create: (data: { circuit_name: string; zone_id: number }) =>
      request<Circuit>('/circuits', { method: 'POST', body: data }),
    update: (id: number, data: { circuit_name: string; zone_id: number }) =>
      request<Circuit>(`/circuits/${id}`, { method: 'PUT', body: data }),
    delete: (id: number) =>
      request<void>(`/circuits/${id}`, { method: 'DELETE', responseType: 'void' }),
  },

  // Churches
  churches: {
    list: (params?: {
      circuit_id?: number | string;
      zone_id?: number | string;
      contribution_paid?: boolean | string;
      search?: string;
    }) => {
      const q = buildQuery(params);
      return cachedGet(`churches_${q || 'all'}`, () => request<Church[]>(`/churches${q}`));
    },
    create: (data: { church_name: string; circuit_id: number }) =>
      request<Church>('/churches', { method: 'POST', body: data }),
    update: (id: number, data: { church_name: string; circuit_id: number }) =>
      request<Church>(`/churches/${id}`, { method: 'PUT', body: data }),
    updateContribution: (id: number, data: ChurchContributionUpdate) =>
      request<Church>(`/churches/${id}/contribution`, { method: 'PATCH', body: data }),
    delete: (id: number) =>
      request<void>(`/churches/${id}`, { method: 'DELETE', responseType: 'void' }),
  },

  // Delegates
  delegates: {
    list: (params?: {
      search?: string;
      zone_id?: number | string;
      circuit_id?: number | string;
      church_id?: number | string;
      role?: string;
      is_pk?: boolean | string;
      category?: string;
      include_food?: boolean | string;
      has_fee?: boolean | string;
      sort_by?: string;
      order?: string;
      page?: number;
      page_size?: number;
    }) => request<DelegateListResponse>(`/delegates${buildQuery(params)}`),

    byIds: (ids: number[]) =>
      request<Delegate[]>(`/delegates/by-ids${buildQuery({ ids: ids.join(',') })}`),

    get: (id: number) => request<Delegate>(`/delegates/${id}`),

    create: (data: DelegateCreate) =>
      request<Delegate>('/delegates', { method: 'POST', body: data }),

    createBatch: (data: DelegateBatchPayload) =>
      request<DelegateBatchResponse>('/delegates/batch', { method: 'POST', body: data }),

    update: (id: number, data: DelegateUpdate) =>
      request<Delegate>(`/delegates/${id}`, { method: 'PUT', body: data }),

    delete: (id: number) =>
      request<void>(`/delegates/${id}`, { method: 'DELETE', responseType: 'void' }),

    bulkDelete: (ids: number[]) =>
      request<{ deleted: number }>('/delegates/bulk-delete', {
        method: 'POST',
        body: { ids },
      }),

    exportXlsx: (params?: {
      zone_id?: number | string;
      circuit_id?: number | string;
      church_id?: number | string;
      role?: string;
    }) =>
      request<Blob>(`/delegates/export/xlsx${buildQuery(params)}`, {
        responseType: 'blob',
      }),

    downloadIdCard: (id: number) =>
      request<Blob>(`/delegates/${id}/id-card`, { responseType: 'blob' }),

    downloadBulkIdCards: (ids: number[]) =>
      request<Blob>('/delegates/bulk-id-cards', {
        method: 'POST',
        body: { ids },
        responseType: 'blob',
      }),
  },

  // Pre-Registrations (Admin)
  preRegistrations: {
    list: (params?: {
      search?: string;
      status?: string;
      zone_id?: number | string;
      circuit_id?: number | string;
      church_id?: number | string;
      page?: number;
      page_size?: number;
    }) => request<PaginatedResponse<PreRegistration>>(`/pre-registrations${buildQuery(params)}`),

    create: (data: PreRegistrationCreate) =>
      request<PreRegistration>('/pre-registrations', { method: 'POST', body: data }),

    update: (id: number, data: PreRegistrationUpdate) =>
      request<PreRegistration>(`/pre-registrations/${id}`, { method: 'PUT', body: data }),

    delete: (id: number) =>
      request<void>(`/pre-registrations/${id}`, { method: 'DELETE', responseType: 'void' }),

    approve: (id: number) =>
      request<ApprovePreRegistrationResponse>(`/pre-registrations/${id}/approve`, {
        method: 'POST',
      }),

    importCsv: (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return request<CsvImportResult>('/pre-registrations/import-csv', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
    },

    downloadCsvTemplate: () =>
      request<Blob>('/pre-registrations/csv-template', { responseType: 'blob' }),
  },

  // Analytics
  analytics: {
    overview: () => request<AnalyticsOverview>('/analytics/overview'),
    zoneChart: (role?: string) =>
      request<ZoneChartResponse>(`/analytics/zone-chart${buildQuery({ role })}`),
    ageChart: () => request<AgeChartResponse>('/analytics/age-chart'),
  },

  // Expenses, Vouchers & Cash Flow
  expenses: {
    categories: () => request<BudgetCategory[]>('/expenses/categories'),
    updateCategory: (id: number, allocated_amount: number) =>
      request<BudgetCategory>(`/expenses/categories/${id}`, {
        method: 'PUT',
        body: { allocated_amount },
      }),
    workingCommittee: () =>
      request<WorkingCommitteeMember[]>('/expenses/working-committee'),
    vouchers: (params?: { expense_type?: string; search?: string }) =>
      request<ExpenseVoucher[]>(`/expenses/vouchers${buildQuery(params)}`),
    getVoucher: (id: number) => request<ExpenseVoucher>(`/expenses/vouchers/${id}`),
    createVoucher: (payload: ExpenseVoucherCreatePayload) =>
      request<ExpenseVoucher>('/expenses/vouchers', {
        method: 'POST',
        body: payload,
      }),
    updateVoucher: (id: number, payload: ExpenseVoucherUpdatePayload) =>
      request<ExpenseVoucher>(`/expenses/vouchers/${id}`, {
        method: 'PUT',
        body: payload,
      }),
    updateSukli: (id: number, change_returned: number) =>
      request<ExpenseVoucher>(`/expenses/vouchers/${id}/sukli`, {
        method: 'PATCH',
        body: { change_returned },
      }),
    deleteVoucher: (id: number) =>
      request<void>(`/expenses/vouchers/${id}`, {
        method: 'DELETE',
        responseType: 'void',
      }),
    cashFlow: () => request<CashFlowSummary>('/expenses/cash-flow'),
    downloadVoucherPdf: (id: number) =>
      request<Blob>(`/expenses/vouchers/${id}/pdf`, { responseType: 'blob' }),
    downloadSummaryPdf: () =>
      request<Blob>('/expenses/summary-pdf', { responseType: 'blob' }),
    funds: (params?: { category?: string; search?: string }) =>
      request<FundEntry[]>(`/expenses/funds${buildQuery(params)}`),
    createFund: (payload: FundEntryCreatePayload) =>
      request<FundEntry>('/expenses/funds', {
        method: 'POST',
        body: payload,
      }),
    updateFund: (id: number, payload: FundEntryUpdatePayload) =>
      request<FundEntry>(`/expenses/funds/${id}`, {
        method: 'PUT',
        body: payload,
      }),
  },
};
