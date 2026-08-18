import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';

export default function AuthModal({ visible, onClose, prompt }) {
  const { login, register, resolvePending, cancelPending } = useAuth();
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  if (!visible) return null;

  const validate = () => {
    const errs = {};
    if (!username.trim()) errs.username = 'Username is required';
    else if (username.trim().length < 2 || username.trim().length > 30) errs.username = 'Must be 2–30 characters';
    if (mode === 'register') {
      if (!email.trim()) errs.email = 'Email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Enter a valid email address';
    }
    if (!password) errs.password = 'Password is required';
    else if (mode === 'register' && password.length < 6) errs.password = 'Must be at least 6 characters';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setError('');
    setLoading(true);
    try {
      const body = { username: username.trim(), password };
      if (mode === 'register') body.email = email.trim();
      await (mode === 'login' ? login(body) : register(body));
      resolvePending(true);
      onClose();
      setUsername(''); setEmail(''); setPassword('');
      setFieldErrors({});
    } catch (err) {
      setError(err.data?.error || err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      resolvePending(false);
      onClose();
    }
  };

  const switchMode = () => {
    setMode(mode === 'login' ? 'register' : 'login');
    setError('');
    setFieldErrors({});
  };

  const inputCls = (field) =>
    `w-full py-2.5 px-3 border rounded-lg bg-bg text-text text-sm focus:outline-2 focus:outline-accent-soft focus:border-accent ${fieldErrors[field] ? 'border-red-500' : 'border-border'}`;

  return (
    <div onClick={handleOverlayClick} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-[4px]">
      <div className="w-full max-w-[400px] p-8 pb-7 bg-panel border border-border rounded-[14px] shadow-lg">
        <h2 className="m-0 mb-1 text-[22px] font-bold tracking-tight">
          {mode === 'login' ? 'Sign in' : 'Create account'}
        </h2>
        <p className="m-0 mb-5 text-[13.5px] text-text-dim">
          {mode === 'login' ? 'Welcome back. Enter your credentials to continue.' : 'Set up your study profile.'}
        </p>

        {typeof prompt === 'string' && prompt && (
          <p className="m-0 mb-5 text-[13px] text-text-dim">
            {prompt}
          </p>
        )}

        {error && (
          <p className="m-0 mb-3 py-2 px-3 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-[13px] border border-red-200 dark:border-red-900">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="flex flex-col gap-1.5 mb-3.5">
            <label className="text-[12.5px] font-semibold text-text-dim">Username</label>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" className={inputCls('username')} />
            {fieldErrors.username && <span className="text-xs text-red-500 dark:text-red-400">{fieldErrors.username}</span>}
          </div>

          {mode === 'register' && (
            <div className="flex flex-col gap-1.5 mb-3.5">
              <label className="text-[12.5px] font-semibold text-text-dim">Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={inputCls('email')} />
              {fieldErrors.email && <span className="text-xs text-red-500 dark:text-red-400">{fieldErrors.email}</span>}
            </div>
          )}

          <div className="flex flex-col gap-1.5 mb-3.5">
            <label className="text-[12.5px] font-semibold text-text-dim">Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className={inputCls('password')} />
            {fieldErrors.password && <span className="text-xs text-red-500 dark:text-red-400">{fieldErrors.password}</span>}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-medium rounded-lg bg-accent text-white border-0 cursor-pointer mt-1 hover:brightness-108 disabled:opacity-60"
          >
            {loading ? (mode === 'login' ? 'Signing in…' : 'Creating account…') : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="mt-[18px] text-center text-[13px] text-text-dim">
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button onClick={switchMode} className="bg-none border-0 text-accent font-semibold cursor-pointer p-0 hover:underline">
            {mode === 'login' ? 'Create one' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  );
}
