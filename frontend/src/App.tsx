import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { OfflineSyncBanner } from './components/OfflineSyncBanner';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminRoute } from './components/AdminRoute';
import { FinanceRoute } from './components/FinanceRoute';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { PublicPreRegistrationPage } from './pages/PublicPreRegistrationPage';
import { DashboardPage } from './pages/DashboardPage';
import { DelegatesPage } from './pages/DelegatesPage';
import { CreateDelegatePage } from './pages/CreateDelegatePage';
import { RegistrationSummaryPage } from './pages/RegistrationSummaryPage';
import { PreRegistrationsPage } from './pages/PreRegistrationsPage';
import { ZonesPage } from './pages/ZonesPage';
import { CircuitsPage } from './pages/CircuitsPage';
import { ChurchesPage } from './pages/ChurchesPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { SettingsPage } from './pages/SettingsPage';
import { OfficersPage } from './pages/OfficersPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <OfflineSyncBanner />
        <AuthProvider>
          <Routes>
            {/* Public Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<Navigate to="/pre-registration" replace />} />
            <Route path="/pre-registration" element={<PublicPreRegistrationPage />} />

            {/* Authenticated Officer & Admin Routes */}
            <Route element={<ProtectedRoute />}>
              <Route element={<Layout />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/delegates" element={<DelegatesPage />} />
                <Route path="/delegates/create" element={<CreateDelegatePage />} />
                <Route path="/delegates/summary" element={<RegistrationSummaryPage />} />
                <Route path="/pre-registrations" element={<PreRegistrationsPage />} />
                <Route path="/zones" element={<ZonesPage />} />
                <Route path="/circuits" element={<CircuitsPage />} />
                <Route path="/churches" element={<ChurchesPage />} />
                <Route element={<FinanceRoute />}>
                  <Route path="/expenses" element={<ExpensesPage />} />
                </Route>
                <Route path="/settings" element={<SettingsPage />} />
                <Route element={<AdminRoute />}>
                  <Route path="/officers" element={<OfficersPage />} />
                </Route>
              </Route>
            </Route>

            {/* Fallback */}
            <Route path="/" element={<Navigate to="/pre-registration" replace />} />
            <Route path="*" element={<Navigate to="/pre-registration" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
