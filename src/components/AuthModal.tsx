import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Mail, ShieldCheck, X } from 'lucide-react';

export interface EmailAuthSession {
  email: string;
  verifiedAt: number;
}

interface OtpStatusResponse {
  configured: boolean;
  smtpProvider: string;
  verified: boolean;
  email: string | null;
  verifiedAt: number | null;
}

interface AuthModalProps {
  open: boolean;
  darkSurface?: 'default' | 'black';
  defaultEmail?: string | null;
  currentEmailSession?: EmailAuthSession | null;
  onClose: () => void;
  onEmailAuthenticated: (session: EmailAuthSession) => void;
  onGoogleSignIn: () => Promise<void> | void;
}

const CODE_LENGTH = 6;

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  darkSurface = 'default',
  defaultEmail,
  currentEmailSession,
  onClose,
  onEmailAuthenticated,
  onGoogleSignIn,
}) => {
  const [status, setStatus] = useState<OtpStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [email, setEmail] = useState((defaultEmail || currentEmailSession?.email || '').trim());
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [digits, setDigits] = useState<string[]>(() => Array(CODE_LENGTH).fill(''));
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInfo(null);
    setStep('email');
    setDigits(Array(CODE_LENGTH).fill(''));
    setLoadingStatus(true);
    if (defaultEmail && !email) {
      setEmail(defaultEmail.trim());
    }

    let active = true;
    fetch('/api/otp/status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: OtpStatusResponse | null) => {
        if (!active || !data) return;
        setStatus(data);
      })
      .catch(() => {
        // leave status null
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });

    const timer = window.setTimeout(() => emailInputRef.current?.focus(), 40);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (!open) return null;

  const isBlack = darkSurface === 'black';
  const shellClass = isBlack
    ? 'bg-white dark:bg-[#050507] border-zinc-200 dark:border-white/[0.12]'
    : 'bg-white dark:bg-[#0d1117] border-zinc-200 dark:border-[#30363d]';
  const subtleClass = isBlack
    ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.1]'
    : 'bg-zinc-50 dark:bg-[#010409] border-zinc-200 dark:border-[#30363d]';

  const handleSendOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    setSending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'LostAtom',
        },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data.retryAfterSec === 'number') {
          setCooldown(data.retryAfterSec);
        }
        if (data.code === 'SMTP_NOT_CONFIGURED') {
          setStatus((prev) =>
            prev ? { ...prev, configured: false } : { configured: false, smtpProvider: 'gmail', verified: false, email: null, verifiedAt: null },
          );
        }
        setError(data.error || 'Could not send verification code.');
        return;
      }
      setStep('code');
      setDigits(Array(CODE_LENGTH).fill(''));
      setCooldown(typeof data.resendCooldownSec === 'number' ? data.resendCooldownSec : 60);
      setInfo(`We sent a 6-digit code to ${cleanEmail}.`);
      window.setTimeout(() => digitRefs.current[0]?.focus(), 30);
    } catch {
      setError('Network error while sending code. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleVerifyCode = async (overrideCode?: string) => {
    const code = (overrideCode ?? digits.join('')).trim();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter all 6 digits from your email.');
      return;
    }
    setVerifying(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/otp/verify', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'LostAtom',
        },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Verification failed.');
        if (data.attemptsLeft === 0) {
          setStep('email');
          setDigits(Array(CODE_LENGTH).fill(''));
        }
        return;
      }
      const verifiedSession: EmailAuthSession = {
        email: data.email || email.trim().toLowerCase(),
        verifiedAt: data.verifiedAt || Date.now(),
      };
      onEmailAuthenticated(verifiedSession);
      onClose();
    } catch {
      setError('Network error while verifying code. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, CODE_LENGTH).split('');
      const next = Array(CODE_LENGTH).fill('');
      pasted.forEach((ch, i) => {
        next[i] = ch;
      });
      setDigits(next);
      digitRefs.current[Math.min(pasted.length, CODE_LENGTH - 1)]?.focus();
      if (pasted.length === CODE_LENGTH) {
        void handleVerifyCode(next.join(''));
      }
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      if (index === CODE_LENGTH - 1 && next.every((d) => d.length === 1)) {
        window.setTimeout(() => void handleVerifyCode(next.join('')), 0);
      }
      return next;
    });
    if (index < CODE_LENGTH - 1) {
      digitRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      digitRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      digitRefs.current[index + 1]?.focus();
    }
  };

  const handleGoogleClick = async () => {
    setGoogleBusy(true);
    setError(null);
    try {
      await onGoogleSignIn();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-ui-pop w-full max-w-[400px] border rounded-xl shadow-[0_24px_64px_-16px_rgba(0,0,0,0.65)] overflow-hidden ${shellClass}`}
      >
        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${subtleClass}`}
            >
              {step === 'code' ? (
                <ShieldCheck className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
              ) : (
                <Mail className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
              )}
            </span>
            <div className="min-w-0">
              <h2
                id="auth-modal-title"
                className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white"
              >
                {step === 'code' ? 'Enter verification code' : 'Sign in to LostAtom'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                {step === 'code'
                  ? `Check ${email.trim().toLowerCase()} for a 6-digit code.`
                  : 'Verify with a free 6-digit email code or continue with Google.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">
          {currentEmailSession && step === 'email' && (
            <div
              className={`px-3 py-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${subtleClass}`}
            >
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 truncate">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{currentEmailSession.email}</span>
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">Verified</span>
            </div>
          )}

          {step === 'email' ? (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendOtp();
                }}
                className="space-y-3"
              >
                <div>
                  <label
                    htmlFor="otp-email-input"
                    className="block text-[11.5px] font-medium text-zinc-600 dark:text-zinc-300 mb-1.5"
                  >
                    Email address
                  </label>
                  <input
                    id="otp-email-input"
                    ref={emailInputRef}
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                    }}
                    placeholder="you@gmail.com"
                    className={`w-full h-10 px-3 text-sm border rounded-lg text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-white/35 transition-colors ${subtleClass}`}
                  />
                </div>

                {!loadingStatus && status && !status.configured && (
                  <div
                    className={`p-3 rounded-lg border text-[11.5px] text-zinc-600 dark:text-zinc-300 leading-relaxed ${subtleClass}`}
                  >
                    Gmail SMTP credentials aren&apos;t loaded yet. Add{' '}
                    <code className="font-mono text-[11px] text-zinc-900 dark:text-white">
                      GMAIL_USER
                    </code>{' '}
                    and{' '}
                    <code className="font-mono text-[11px] text-zinc-900 dark:text-white">
                      GMAIL_APP_PASSWORD
                    </code>{' '}
                    in Settings → Secrets, then restart.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sending || cooldown > 0 || status?.configured === false}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 text-[13px] font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-45"
                >
                  {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {cooldown > 0
                      ? `Resend available in ${cooldown}s`
                      : loadingStatus
                        ? 'Checking email service...'
                        : 'Send 6-digit code'}
                  </span>
                </button>
              </form>

              <div className="relative py-0.5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-zinc-200 dark:border-white/[0.08]" />
                </div>
                <div className="relative flex justify-center">
                  <span
                    className={`px-2.5 text-[11px] text-zinc-400 dark:text-zinc-500 ${
                      isBlack ? 'bg-white dark:bg-[#050507]' : 'bg-white dark:bg-[#0d1117]'
                    }`}
                  >
                    or
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={googleBusy}
                  onClick={() => void handleGoogleClick()}
                  className={`w-full h-10 inline-flex items-center justify-center gap-2.5 text-[13px] font-medium text-zinc-900 dark:text-white border rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50 ${subtleClass}`}
                >
                  {googleBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.04v3.14C3.05 21.17 7.21 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.03 14.04A7.18 7.18 0 0 1 4.65 12c0-.71.13-1.4.38-2.04V6.82H1.04A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.04 5.18l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.83 1.04 6.82l3.99 3.14c.98-2.94 3.73-5.21 6.97-5.21z"
                      />
                    </svg>
                  )}
                  <span>Continue with Google</span>
                </button>
                <p className="text-[11px] text-center text-zinc-400 dark:text-zinc-500">
                  Google sign-in also enables cloud sync, publishing, and live collaboration.
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-6 gap-2">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      digitRefs.current[index] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    maxLength={CODE_LENGTH}
                    value={digit}
                    aria-label={`Digit ${index + 1}`}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    className={`h-12 text-center font-mono text-lg font-semibold border rounded-lg text-zinc-950 dark:text-white focus:outline-none focus:border-zinc-900 dark:focus:border-white transition-colors ${subtleClass}`}
                  />
                ))}
              </div>

              <button
                type="button"
                disabled={verifying || digits.some((d) => !d)}
                onClick={() => void handleVerifyCode()}
                className="w-full h-10 inline-flex items-center justify-center gap-2 text-[13px] font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-45"
              >
                {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Verify &amp; sign in</span>
              </button>

              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setDigits(Array(CODE_LENGTH).fill(''));
                    setError(null);
                    setInfo(null);
                  }}
                  className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change email</span>
                </button>
                <button
                  type="button"
                  disabled={sending || cooldown > 0}
                  onClick={() => void handleSendOtp()}
                  className="hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-45 tabular-nums"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">{error}</p>
          )}
          {info && !error && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 leading-relaxed">{info}</p>
          )}
        </div>
      </div>
    </div>
  );
};
