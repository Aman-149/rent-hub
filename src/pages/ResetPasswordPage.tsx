import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Building2, ArrowLeft } from 'lucide-react';
import { usePageTitle } from '../hooks/usePageTitle';
import { api } from '../services/api';
import { useToast } from '../components/common/Toast';

export const ResetPasswordPage: React.FC = () => {
  usePageTitle('Choose a new password');
  const { showToast } = useToast();
  const navigate = useNavigate();
  // The token sits after "#" so it is never sent to the web server or its logs.
  const token = new URLSearchParams(useLocation().hash.slice(1)).get('token');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (password !== confirmation) {
      setError("The two passwords don't match.");
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      await api.resetPassword({ token, password });
      showToast('Password updated. Sign in with your new password.', 'success');
      navigate('/login', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Could not reset your password. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass = 'w-full px-3 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 outline-none';

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-zinc-50/50">
      <div className="max-w-md w-full space-y-6">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center gap-2 font-bold text-2xl text-zinc-900 mb-2">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 flex items-center justify-center text-white shadow-sm">
              <Building2 className="w-6 h-6" />
            </div>
            <span>
              Rent<span className="text-emerald-600">Hub</span>
            </span>
          </Link>
          <h2 className="text-xl font-bold text-zinc-900">Choose a new password</h2>
        </div>

        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-zinc-200 shadow-sm">
          {!token ? (
            <p className="text-xs text-zinc-600 text-center leading-relaxed">
              This reset link is incomplete. Open the full link from your email, or{' '}
              <Link to="/forgot-password" className="font-semibold text-emerald-700 hover:underline">request a new one</Link>.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reset-password" className="block text-xs font-semibold text-zinc-700 mb-1">
                  New password
                </label>
                <input
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  required
                />
                <p className="text-xs text-zinc-500 mt-1">At least 6 characters.</p>
              </div>

              <div>
                <label htmlFor="reset-password-confirm" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Repeat new password
                </label>
                <input
                  id="reset-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>

              {error && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                  {error}{' '}
                  {error.includes('reset link') && (
                    <Link to="/forgot-password" className="font-semibold underline">Request a new link</Link>
                  )}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition-all disabled:opacity-50"
              >
                {isSubmitting ? 'Saving...' : 'Save new password'}
              </button>
            </form>
          )}

          <div className="pt-4 text-center">
            <Link to="/login" className="inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-900">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
