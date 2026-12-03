import React from 'react';
import { Loader2 } from 'lucide-react';

export const Spinner: React.FC<{ label?: string; className?: string }> = ({
  label,
  className = '',
}) => (
  <div className={`flex flex-col items-center justify-center gap-2.5 py-12 ${className}`}>
    <Loader2 className="h-7 w-7 animate-spin text-amber-600" />
    {label && <p className="text-sm font-medium text-slate-500">{label}</p>}
  </div>
);
