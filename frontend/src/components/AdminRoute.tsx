import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Spinner } from './ui/Spinner';

export const AdminRoute: React.FC = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return <Spinner label="Verifying permissions..." />;
  }

  if (!user?.is_admin) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <div className="fi-card overflow-hidden p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#5a3208]">
            Administrator Access Required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            Only system administrators can manage officer accounts, roles, and access
            permissions. Contact an administrator if you need account changes.
          </p>
          <div className="mt-6 flex justify-center">
            <Link to="/dashboard" className="fi-btn-primary">
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
};
