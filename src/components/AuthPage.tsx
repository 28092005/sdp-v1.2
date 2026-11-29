import React, { useState } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { UserProfile } from '../types.ts';
import { useTheme } from '../context/ThemeContext.tsx';
import {
  GraduationCap,
  Briefcase,
  ArrowRight,
  Lock,
  Mail,
  User,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Sun,
  Moon,
  IdCard,
  Building2
} from 'lucide-react';

interface AuthPageProps {
  onLogin: (user: UserProfile, token: string) => void;
}

const DEPARTMENTS = [
  'Computer Science & Engineering',
  'Electronics & Communication',
  'Mechanical Engineering',
  'Civil Engineering',
  'Electrical & Electronics Engineering',
  'Information Science & Engineering',
  'Computer Applications (BCA/MCA)',
  'Classroom AV & IT Support',
  'Estate & Operations Management',
  'Humanities & Management',
  'Library & Information Services',
  'Other'
];

export const AuthPage: React.FC<AuthPageProps> = ({ onLogin }) => {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';

  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Registration form state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regDepartment, setRegDepartment] = useState('');
  const [regIdentifier, setRegIdentifier] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regError, setRegError] = useState<string | null>(null);
  const [accountType, setAccountType] = useState<'student' | 'faculty_staff'>('student');
  const [requestedRole, setRequestedRole] = useState('faculty');
  const [employeeId, setEmployeeId] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!loginEmail || !loginPassword) {
      setLoginError('Enter your KLE email and password.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword })
      });
      const data = await res.json();
      if (!res.ok) setLoginError(data.error || 'Sign in failed. Check your email and password.');
      else onLogin(data.user, data.token);
    } catch {
      setLoginError('Could not reach the sign-in server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    if (!regName.trim() || !regEmail.trim() || !regPassword) {
      setRegError('Please complete all required fields.');
      return;
    }
    if (!regEmail.toLowerCase().endsWith('@kletech.ac.in')) {
      setRegError('Use your @kletech.ac.in email address.');
      return;
    }
    if (accountType === 'student' && !regIdentifier.trim()) {
      setRegError('Enter your USN to register as a student.');
      return;
    }
    if (regPassword.length < 10) {
      setRegError('Use a password with at least 10 characters.');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setRegError('Passwords do not match.');
      return;
    }
    if (accountType === 'faculty_staff' && !employeeId.trim()) {
      setRegError('Employee / Staff ID is required for faculty and staff registration.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          department: regDepartment,
          identifier: accountType === 'student' ? regIdentifier : employeeId,
          phone: regPhone,
          password: regPassword,
          accountType,
          requestedRole: accountType === 'faculty_staff' ? requestedRole : undefined,
          employeeId: accountType === 'faculty_staff' ? employeeId : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) setRegError(data.error || 'Registration failed.');
      else onLogin(data.user, data.token);
    } catch {
      setRegError('Could not reach the sign-in server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`min-h-screen flex flex-col justify-between relative overflow-hidden font-sans transition-colors ${
      isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-900 text-slate-100'
    }`}>
      {/* Background */}
      <div
        className={`absolute inset-0 bg-cover bg-center pointer-events-none transition-all duration-700 ${
          isLight ? 'opacity-25' : 'opacity-20'
        }`}
        style={{ backgroundImage: "url('/images/kle_campus_bg.jpg')" }}
      />
      <div className={`absolute inset-0 pointer-events-none transition-colors duration-500 ${
        isLight
          ? 'bg-gradient-to-b from-white/80 via-slate-50/70 to-slate-100/90'
          : 'bg-gradient-to-b from-slate-950/75 via-slate-900/60 to-slate-950/85'
      }`} />

      {/* Header */}
      <header className={`relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between border-b backdrop-blur-md transition-colors ${
        isLight ? 'border-slate-200' : 'border-slate-800'
      }`}>
        <div className="flex items-center space-x-3">
          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center font-black text-xl shadow-lg ${
            isLight ? 'bg-amber-500/10 border-amber-500/40 text-amber-600' : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
          }`}>K</div>
          <div>
            <div className="flex items-center space-x-2">
              <span className={`font-bold text-base sm:text-lg tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                KLE Technological University
              </span>
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                isLight ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
              }`}>Belagavi Campus</span>
            </div>
            <p className={`text-xs ${isLight ? 'text-slate-500 font-medium' : 'text-slate-400'}`}>
              Dr. M. S. Sheshgiri Campus — AI Operations &amp; Agentic RAG
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-3">
          <div className={`hidden sm:flex items-center space-x-2 text-xs border px-3 py-1.5 rounded-xl shadow-sm ${
            isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-slate-900/80 border-slate-800 text-slate-400'
          }`}>
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Account-specific campus access</span>
          </div>
          <button
            onClick={toggleTheme}
            className={`p-2 rounded-xl border transition-all cursor-pointer shadow-sm flex items-center space-x-1.5 ${
              isLight
                ? 'bg-white hover:bg-slate-100 border-slate-200 text-amber-700'
                : 'bg-slate-850 hover:bg-slate-800 border-slate-700 text-amber-300'
            }`}
          >
            {isLight ? <Sun className="w-4 h-4 text-amber-600" /> : <Moon className="w-4 h-4 text-amber-300" />}
            <span className="text-xs font-bold">{isLight ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      {/* Main */}
      <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 md:py-12 flex flex-col lg:flex-row items-center gap-12">
        {/* Left */}
        <div className="lg:w-1/2 space-y-6">
          <div className="space-y-3">
            <div className={`inline-flex items-center space-x-2 px-3 py-1 rounded-full border text-xs shadow-sm ${isLight ? 'bg-white/90 border-slate-200 text-slate-700' : 'bg-slate-900/90 border-slate-800 text-slate-300'}`}>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Campus Digital Operations Hub</span>
              <span className="text-slate-400">·</span>
              <span className="text-amber-600 dark:text-amber-400 font-bold">Belagavi Portal</span>
            </div>
            <h1 className={`text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
              AI-Powered Campus Operations Management
            </h1>
            <p className={`text-sm sm:text-base leading-relaxed max-w-xl ${isLight ? 'text-slate-600 font-medium' : 'text-slate-300'}`}>
              Sign in to your KLE account to report issues, follow your tickets, and receive alerts addressed to you.
            </p>
          </div>
        </div>

        {/* Right: Auth Card */}
        <div className="lg:w-1/2 w-full max-w-md">
          <div className={`border rounded-3xl p-7 shadow-2xl backdrop-blur-xl relative transition-all ${
            isLight ? 'bg-white/95 border-slate-200' : 'bg-slate-900 border-slate-800'
          }`}>
            {/* Mode Tabs */}
            <div className={`flex p-1 rounded-xl border mb-6 ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
            }`}>
              <button type="button" onClick={() => { setMode('login'); setLoginError(null); }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  mode === 'login' ? 'bg-amber-500 text-slate-950 shadow' : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                }`}>Sign In to Account</button>
              <button type="button" onClick={() => { setMode('register'); setRegError(null); }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  mode === 'register' ? 'bg-amber-500 text-slate-950 shadow' : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                }`}>Create New Account</button>
            </div>

            {/* LOGIN FORM */}
            {mode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div className={`mb-5 rounded-xl border p-3 text-xs leading-relaxed ${
                  isLight ? 'border-sky-200 bg-sky-50 text-sky-900' : 'border-sky-500/20 bg-sky-500/5 text-sky-200'
                }`}>
                  <div className="font-bold">One sign-in for every campus role</div>
                  <p className="mt-1">Student, faculty, technician, and admin accounts all sign in here.</p>
                </div>
                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    KLE University Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input type="email" value={loginEmail} onChange={e => setLoginEmail(e.target.value)}
                      placeholder="you@kletech.ac.in"
                      className={`w-full rounded-xl pl-10 pr-3.5 py-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                        isLight ? 'bg-white border border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-950 border border-slate-800 text-white placeholder-slate-500'
                      }`} required />
                  </div>
                </div>
                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input type="password" value={loginPassword} required onChange={e => setLoginPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className={`w-full rounded-xl pl-10 pr-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                        isLight ? 'bg-white border border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-950 border border-slate-800 text-white placeholder-slate-500'
                      }`} />
                  </div>
                </div>
                {loginError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 shrink-0" /><span>{loginError}</span>
                  </div>
                )}
                <button type="submit" disabled={isSubmitting}
                  className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50">
                  <span>{isSubmitting ? 'Authenticating...' : 'Sign In with KLE Credentials'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <div className="pt-2 text-center text-xs text-slate-500">
                  <span>Don't have an account? </span>
                  <button type="button" onClick={() => setMode('register')} className="text-amber-600 dark:text-amber-400 font-semibold hover:underline">
                    Create account here
                  </button>
                </div>
              </form>
            )}

            {/* REGISTRATION FORM */}
            {mode === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5" autoComplete="off">
                {/* Account Type Selector */}
                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    Account Type
                  </label>
                  <div className={`flex p-1 rounded-xl border ${isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'}`}>
                    <button type="button" onClick={() => setAccountType('student')}
                      className={`flex-1 flex items-center justify-center space-x-1.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        accountType === 'student' ? 'bg-amber-500 text-slate-950 shadow' : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                      }`}>
                      <GraduationCap className="w-3.5 h-3.5" /><span>Student</span>
                    </button>
                    <button type="button" onClick={() => setAccountType('faculty_staff')}
                      className={`flex-1 flex items-center justify-center space-x-1.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        accountType === 'faculty_staff' ? 'bg-amber-500 text-slate-950 shadow' : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                      }`}>
                      <Briefcase className="w-3.5 h-3.5" /><span>Faculty / Technician</span>
                    </button>
                  </div>
                </div>

                {/* Faculty/Staff extra fields */}
                {accountType === 'faculty_staff' && (
                  <div className={`rounded-xl border p-3 space-y-3 ${
                    isLight ? 'bg-amber-50 border-amber-200' : 'bg-amber-500/5 border-amber-500/20'
                  }`}>
                    <p className={`text-xs font-semibold ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
                      Faculty/Staff accounts require administrator approval before access is granted.
                    </p>
                    <div>
                      <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        Requested Role
                      </label>
                      <select value={requestedRole} onChange={e => setRequestedRole(e.target.value)}
                        className={`w-full rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-sm ${
                          isLight ? 'bg-white border border-slate-300 text-slate-900' : 'bg-slate-950 border border-slate-800 text-white'
                        }`}>
                        <option value="faculty">Faculty</option>
                        <option value="technician">Technician</option>
                      </select>
                    </div>
                    <div>
                      <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        Employee / Staff ID *
                      </label>
                      <div className="relative">
                        <IdCard className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input type="text" value={employeeId} onChange={e => setEmployeeId(e.target.value)}
                          placeholder="e.g. FAC-CSE-042 or EMP-TECH-108"
                          className={`w-full rounded-xl pl-9 pr-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                            isLight ? 'bg-white border border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-950 border border-slate-800 text-white placeholder-slate-500'
                          }`} required />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Full Name</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input type="text" autoComplete="off" name="campus-register-fullname" value={regName} onChange={e => setRegName(e.target.value)}
                      placeholder="e.g. Pooja Patil"
                      className={`w-full rounded-xl pl-10 pr-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                        isLight ? 'bg-white border border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-950 border border-slate-800 text-white placeholder-slate-500'
                      }`} required />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>KLE Tech Email</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input type="email" autoComplete="off" name="campus-register-email" value={regEmail} onChange={e => setRegEmail(e.target.value)}
                      placeholder="e.g. pooja.patil@kletech.ac.in"
                      className={`w-full rounded-xl pl-10 pr-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                        isLight ? 'bg-white border border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-950 border border-slate-800 text-white placeholder-slate-500'
                      }`} required />
                  </div>
                </div>

                {accountType === 'student' && (
                  <div>
                    <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>USN</label>
                    <input type="text" autoComplete="new-password" name="campus-register-usn" value={regIdentifier} onChange={e => setRegIdentifier(e.target.value)} required
                      placeholder="Your USN"
                      className={`w-full rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                        isLight ? 'bg-white border border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-950 border border-slate-800 text-white placeholder-slate-500'
                      }`} />
                  </div>
                )}

                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <Building2 className="w-3 h-3 inline mr-1" />Department
                  </label>
                  <select value={regDepartment} onChange={e => setRegDepartment(e.target.value)} required
                    className={`w-full rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-sm ${
                      isLight ? 'bg-white border border-slate-300 text-slate-900' : 'bg-slate-950 border border-slate-800 text-white'
                    }`}>
                    <option value="" disabled>Select your department</option>
                    {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Password</label>
                    <input type="password" autoComplete="new-password" name="campus-register-password" value={regPassword} required minLength={10} onChange={e => setRegPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`w-full rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                        isLight ? 'bg-white border border-slate-300 text-slate-900' : 'bg-slate-950 border border-slate-800 text-white'
                      }`} />
                  </div>
                  <div>
                    <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Confirm</label>
                    <input type="password" autoComplete="new-password" name="campus-register-password-confirm" value={regPasswordConfirm} required onChange={e => setRegPasswordConfirm(e.target.value)}
                      placeholder="••••••••"
                      className={`w-full rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm ${
                        isLight ? 'bg-white border border-slate-300 text-slate-900' : 'bg-slate-950 border border-slate-800 text-white'
                      }`} />
                  </div>
                </div>

                {regError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 shrink-0" /><span>{regError}</span>
                  </div>
                )}

                <button type="submit" disabled={isSubmitting}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50 mt-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSubmitting ? 'Registering...' : accountType === 'faculty_staff' ? 'Submit Registration for Approval' : 'Create Account & Open Dashboard'}</span>
                </button>

                <div className="pt-1 text-center text-xs text-slate-500">
                  <span>Already registered? </span>
                  <button type="button" onClick={() => setMode('login')} className="text-amber-600 dark:text-amber-400 font-semibold hover:underline">
                    Sign in here
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      <footer className={`relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-5 border-t text-center text-xs transition-colors ${
        isLight ? 'border-slate-200 text-slate-500' : 'border-slate-800/80 text-slate-500'
      }`}>
        <p className="font-semibold">KLE Technological University — Dr. M. S. Sheshgiri Campus, Belagavi 590008, Karnataka, India</p>
        <p className="text-[11px] mt-0.5">Campus AI Engine • Multi-Agent Breakdown Management &amp; Official Grounded RAG</p>
      </footer>
    </div>
  );
};
