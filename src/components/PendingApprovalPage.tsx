import React from 'react';
import { UserProfile } from '../types.ts';
import { useTheme } from '../context/ThemeContext.tsx';
import { Clock, ShieldAlert, LogOut } from 'lucide-react';

interface PendingApprovalPageProps {
  currentUser: UserProfile;
  onLogout: () => void;
}

export const PendingApprovalPage: React.FC<PendingApprovalPageProps> = ({ currentUser, onLogout }) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';

  return (
    <div className={`min-h-screen flex flex-col items-center justify-center px-4 transition-colors ${
      isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-900 text-slate-100'
    }`}>
      <div className={`max-w-md w-full border rounded-2xl p-8 shadow-xl text-center space-y-5 ${
        isLight ? 'bg-white border-slate-200' : 'bg-slate-800 border-slate-700'
      }`}>
        <div className="flex justify-center">
          <div className={`w-16 h-16 rounded-full flex items-center justify-center ${
            isLight ? 'bg-amber-100' : 'bg-amber-500/20'
          }`}>
            <Clock className="w-8 h-8 text-amber-500" />
          </div>
        </div>

        <div>
          <h1 className={`text-xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
            Account Pending Verification
          </h1>
          <p className={`mt-2 text-sm ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
            Hello <span className="font-semibold">{currentUser.name}</span>, your account has been created
            but is awaiting administrator verification.
          </p>
        </div>

        <div className={`rounded-xl border p-4 text-left text-sm space-y-2 ${
          isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
        }`}>
          <div className="flex items-start space-x-2">
            <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">What happens next?</p>
              <ul className="mt-1 space-y-1 text-xs list-disc list-inside">
                <li>A campus administrator will review your registration details.</li>
                <li>Your requested role and employee ID will be verified.</li>
                <li>Once approved, you will gain full access automatically on your next page refresh.</li>
                <li>If rejected, your account will be removed and you will need to contact the campus office.</li>
              </ul>
            </div>
          </div>
        </div>

        <div className={`text-xs rounded-lg p-3 ${
          isLight ? 'bg-slate-100 text-slate-600' : 'bg-slate-700 text-slate-400'
        }`}>
          <p>Registered email: <span className="font-mono font-semibold">{currentUser.email}</span></p>
          {currentUser.department && (
            <p className="mt-0.5">Department: <span className="font-semibold">{currentUser.department}</span></p>
          )}
        </div>

        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center space-x-2 py-2.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer bg-rose-500/10 border-rose-500/30 text-rose-600 hover:bg-rose-500/20"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
};
