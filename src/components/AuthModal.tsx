import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, UserPlus, X } from 'lucide-react';
import {
  OWNER_FREE_EMAIL,
  loginLocalAccount,
  registerLocalAccount,
  type LocalUser,
} from '../auth/localAuth';

import type { LegalTab } from './LegalModal';

export type AuthTab = 'login' | 'register';

export interface OwnerAuthMeta {
  ownerToken: string;
  lifetimeFree: boolean;
}

interface AuthModalProps {
  open: boolean;
  initialTab: AuthTab;
  required?: boolean;
  inline?: boolean;
  onTabChange?: (tab: AuthTab) => void;
  onOpenLegal?: (tab: LegalTab) => void;
  onOpenAdmin?: () => void;
  onClose: () => void;
  onAuthSuccess: (user: LocalUser, isNewAccount: boolean, ownerMeta?: OwnerAuthMeta) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialTab,
  required = false,
  inline = false,
  onTabChange,
  onOpenLegal,
  onOpenAdmin,
  onClose,
  onAuthSuccess,
}) => {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ownerSetupMode, setOwnerSetupMode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setOwnerSetupMode(false);
      setError('');
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || required) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, required, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (tab === 'login' && normalizedEmail === OWNER_FREE_EMAIL) {
        if (ownerSetupMode) {
          if (password.length < 6) {
            setError('Choose a password of at least 6 characters.');
            return;
          }
          if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
          }
          const res = await fetch('/api/auth/owner-setup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: normalizedEmail,
              password,
              confirmPassword,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.ownerToken) {
            setError(data?.error || 'Could not configure owner login.');
            if (res.status === 409) setOwnerSetupMode(false);
            return;
          }
          setOwnerSetupMode(false);
          onAuthSuccess(data.user as LocalUser, false, {
            ownerToken: String(data.ownerToken),
            lifetimeFree: true,
          });
          onClose();
          return;
        }

        const res = await fetch('/api/auth/owner-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && data?.needsSetup) {
          setOwnerSetupMode(true);
          setConfirmPassword('');
          setError(data.error || 'Confirm your password once to activate free owner login.');
          return;
        }
        if (!res.ok || !data?.ownerToken) {
          setError(data?.error || 'Invalid email or password.');
          return;
        }
        onAuthSuccess(data.user as LocalUser, false, {
          ownerToken: String(data.ownerToken),
          lifetimeFree: true,
        });
        onClose();
        return;
      }

      if (tab === 'login') {
        const res = await loginLocalAccount({ email, password });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        onAuthSuccess(res.user, false);
        onClose();
      } else {
        const res = await registerLocalAccount({
          name,
          email,
          password,
          confirmPassword,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        onAuthSuccess(res.user, true);
        onClose();
      }
    } catch {
      setError('Network error while signing in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`${
        inline ? 'absolute inset-0 overflow-y-auto flex-col py-3 px-4' : 'fixed top-[32px] left-0 right-0 bottom-0 p-4'
      } z-50 flex items-center justify-center select-none ${
        required
          ? 'bg-[#141920]'
          : 'bg-black/60 backdrop-blur-[2px]'
      }`}
      onPointerDown={(e) => {
        if (!required && e.target === e.currentTarget) onClose();
      }}
    >
      {required && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(56,189,248,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(56,189,248,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.06) 1px, transparent 1px)',
            backgroundSize: '10px 10px, 10px 10px, 2px 2px, 2px 2px',
          }}
        />
      )}
      <div
        className={`relative w-full max-w-[440px] bg-[#222831] rounded-[4px] shadow-2xl overflow-hidden text-[#E6EAF0] ${
          required ? 'border-2 border-[#0EA5E9]/70 shadow-[0_0_40px_rgba(14,165,233,0.18)]' : 'border border-[#475569]'
        } ${inline ? 'my-auto shrink-0' : ''}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#1B2129] border-b border-[#334155]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[2px] bg-gradient-to-b from-[#0EA5E9] to-[#0369A1] flex items-center justify-center text-white font-bold text-sm border border-[#075985]">
              D
            </div>
            <div>
              <h2 className="text-[14px] font-semibold leading-tight text-white">
                {required ? 'DraftLine CAD — Login Required' : 'DraftLine CAD Account'}
              </h2>
              <p className="text-[10.5px] text-[#94A3B8]">
                {required
                  ? 'Please register or login to open & use the workspace'
                  : 'Local account & saved drawings on this device'}
              </p>
            </div>
          </div>
          {!required && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 bg-[#2B333E] border-b border-[#3B4656]">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              onTabChange?.('login');
              setError('');
            }}
            className={`py-2.5 text-[12px] font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              tab === 'login'
                ? 'bg-[#222831] text-white border-[#0EA5E9]'
                : 'text-[#94A3B8] border-transparent hover:text-[#E2E8F0]'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Login</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              onTabChange?.('register');
              setError('');
            }}
            className={`py-2.5 text-[12px] font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              tab === 'register'
                ? 'bg-[#222831] text-white border-[#0EA5E9]'
                : 'text-[#94A3B8] border-transparent hover:text-[#E2E8F0]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Register</span>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-3">
          {tab === 'register' && (
            <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
              <span>Full Name</span>
              <div className="flex items-center gap-2 bg-[#161B22] border border-[#3B4656] focus-within:border-[#0EA5E9] rounded-[2px] px-2.5 py-2">
                <User className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  maxLength={60}
                  autoComplete="name"
                  required
                  className="flex-1 bg-transparent text-[12.5px] text-white placeholder-[#64748B] focus:outline-none select-text"
                />
              </div>
            </label>
          )}

          <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
            <span>Email Address</span>
            <div className="flex items-center gap-2 bg-[#161B22] border border-[#3B4656] focus-within:border-[#0EA5E9] rounded-[2px] px-2.5 py-2">
              <Mail className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
                className="flex-1 bg-transparent text-[12.5px] text-white placeholder-[#64748B] focus:outline-none select-text"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
            <span>Password</span>
            <div className="flex items-center gap-2 bg-[#161B22] border border-[#3B4656] focus-within:border-[#0EA5E9] rounded-[2px] px-2.5 py-2">
              <Lock className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === 'register' ? 'At least 6 characters' : 'Enter your password'}
                autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                required
                className="flex-1 bg-transparent text-[12.5px] text-white placeholder-[#64748B] focus:outline-none select-text"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="text-[#94A3B8] hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </label>

          {(tab === 'register' || (tab === 'login' && ownerSetupMode)) && (
            <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
              <span>{ownerSetupMode ? 'Confirm Owner Password (First-time setup)' : 'Confirm Password'}</span>
              <div className="flex items-center gap-2 bg-[#161B22] border border-[#3B4656] focus-within:border-[#0EA5E9] rounded-[2px] px-2.5 py-2">
                <Lock className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  required
                  className="flex-1 bg-transparent text-[12.5px] text-white placeholder-[#64748B] focus:outline-none select-text"
                />
              </div>
            </label>
          )}

          {error && (
            <div className="px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11.5px] text-[#FECACA]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-1 py-2 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-60 text-white text-[12.5px] font-semibold transition-colors cursor-pointer"
          >
            {busy
              ? 'Please wait...'
              : tab === 'login'
                ? ownerSetupMode
                  ? 'Save Owner Password & Open Website'
                  : 'Login'
                : 'Create Account'}
          </button>

          <p className="text-[11px] text-center text-[#94A3B8] pt-1">
            {tab === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setTab('register');
                    onTabChange?.('register');
                    setError('');
                  }}
                  className="text-[#38BDF8] hover:underline font-medium cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    onTabChange?.('login');
                    setError('');
                  }}
                  className="text-[#38BDF8] hover:underline font-medium cursor-pointer"
                >
                  Login here
                </button>
              </>
            )}
          </p>

          <p className="text-[10px] text-center text-[#64748B] border-t border-[#334155] pt-2">
            Passwords are hashed with PBKDF2-SHA256 and stored only in this browser.
          </p>

          {onOpenLegal && (
            <div className="pt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] text-[#94A3B8]">
              {(
                [
                  ['about', 'About'],
                  ['disclaimer', 'Disclaimer'],
                  ['privacy', 'Privacy'],
                  ['terms', 'Terms'],
                  ['licenses', 'Licenses'],
                ] as Array<[LegalTab, string]>
              ).map(([tabKey, label], idx) => (
                <React.Fragment key={tabKey}>
                  {idx > 0 && <span className="text-[#475569]">•</span>}
                  <button
                    type="button"
                    onClick={() => onOpenLegal(tabKey)}
                    className="hover:text-[#38BDF8] hover:underline cursor-pointer"
                  >
                    {label}
                  </button>
                </React.Fragment>
              ))}
              <span className="w-full text-center text-[9.5px] text-[#64748B] pt-0.5 flex items-center justify-center gap-2">
                <span>© {new Date().getFullYear()} DraftLine CAD</span>
                {onOpenAdmin && (
                  <>
                    <span className="text-[#475569]">•</span>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="text-[#94A3B8] hover:text-[#38BDF8] hover:underline cursor-pointer"
                    >
                      Owner Verify
                    </button>
                  </>
                )}
              </span>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
