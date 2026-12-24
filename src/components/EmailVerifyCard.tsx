import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Mail, ShieldCheck } from 'lucide-react';

interface OtpStatusResponse {
  configured: boolean;
  smtpProvider: string;
  verified: boolean;
  email: string | null;
  verifiedAt: number | null;
}

interface EmailVerifyCardProps {
  defaultEmail?: string | null;
  surfaceShell: string;
  surfaceSubtle: string;
  onNotify?: (msg: string) => void;
}

const CODE_LENGTH = 6;

export const EmailVerifyCard: React.FC<EmailVerifyCardProps> = ({
  defaultEmail,
  surfaceShell,
  surfaceSubtle,
  onNotify,
}) => {
  const [status, setStatus] = useState<OtpStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [email, setEmail] = useState((defaultEmail || '').trim());
  const [step, setStep] = useState<'idle' | 'code'>('idle');
  const [digits, setDigits] = useState<string[]>(() => Array(CODE_LENGTH).fill(''));
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (defaultEmail && !email) {
      setEmail(defaultEmail.trim());
    }
  }, [defaultEmail, email]);

  useEffect(() => {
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
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const targetEmail = email.trim().toLowerCase();
  const isCurrentEmailVerified = Boolean(
    status?.verified && status.email && (!targetEmail || status.email === targetEmail),
  );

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
        setError(data.error || 'Could not send verification code.');
        return;
      }
      setStep('code');
      setDigits(Array(CODE_LENGTH).fill(''));
      setCooldown(typeof data.resendCooldownSec === 'number' ? data.resendCooldownSec : 60);
      setInfo(`Sent a 6-digit code to ${cleanEmail}.`);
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
          setStep('idle');
          setDigits(Array(CODE_LENGTH).fill(''));
        }
        return;
      }
      setStatus((prev) => ({
        configured: prev?.configured ?? true,
        smtpProvider: 'gmail',
        verified: true,
        email: data.email || email.trim().toLowerCase(),
        verifiedAt: data.verifiedAt || Date.now(),
      }));
      setStep('idle');
      setDigits(Array(CODE_LENGTH).fill(''));
      setInfo('Email verified successfully.');
      onNotify?.(`Verified ${data.email || email.trim().toLowerCase()}`);
    } catch {
      setError('Network error while verifying code. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleClearVerification = async () => {
    setClearing(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/otp/clear', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'LostAtom',
        },
      });
      if (res.ok) {
        setStatus((prev) =>
          prev ? { ...prev, verified: false, email: null, verifiedAt: null } : prev,
        );
        setStep('idle');
        setDigits(Array(CODE_LENGTH).fill(''));
      }
    } finally {
      setClearing(false);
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
      const focusIdx = Math.min(pasted.length, CODE_LENGTH - 1);
      digitRefs.current[focusIdx]?.focus();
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

  return (
    <div className={`border rounded-xl p-5 ${surfaceShell}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0">
            {isCurrentEmailVerified ? (
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            ) : (
              <Mail className="w-4 h-4" />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc]">
              Email verification
            </h2>
            <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
              {loadingStatus
                ? 'Checking verification status...'
                : isCurrentEmailVerified
                  ? `${status?.email} is verified with a 6-digit code.`
                  : 'Verify your email with a free 6-digit OTP code via Gmail SMTP.'}
            </p>
          </div>
        </div>

        {isCurrentEmailVerified && step === 'idle' && (
          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Verified
            </span>
            <button
              type="button"
              disabled={clearing}
              onClick={() => void handleClearVerification()}
              className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              Change
            </button>
          </div>
        )}
      </div>

      {!loadingStatus && status && !status.configured && !isCurrentEmailVerified && (
        <div className={`mt-4 p-3 rounded-lg border text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed ${surfaceSubtle}`}>
          To enable free Gmail OTP emails (~500/day), add{' '}
          <code className="font-mono text-[11px] text-zinc-900 dark:text-zinc-100">GMAIL_USER</code>{' '}
          and{' '}
          <code className="font-mono text-[11px] text-zinc-900 dark:text-zinc-100">
            GMAIL_APP_PASSWORD
          </code>{' '}
          (a 16-character Google App Password) in Settings → Secrets.
        </div>
      )}

      {!loadingStatus && !isCurrentEmailVerified && (
        <div className="mt-4 space-y-3">
          {step === 'idle' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendOtp();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder="you@gmail.com"
                className={`flex-1 min-w-0 h-9 px-3 text-xs border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-white/30 ${surfaceSubtle}`}
              />
              <button
                type="submit"
                disabled={sending || cooldown > 0 || status?.configured === false}
                className="h-9 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{cooldown > 0 ? `Wait ${cooldown}s` : 'Send code'}</span>
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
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
                    className={`w-10 h-11 text-center font-mono text-base font-semibold border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white transition-colors ${surfaceSubtle}`}
                  />
                ))}

                <button
                  type="button"
                  disabled={verifying || digits.some((d) => !d)}
                  onClick={() => void handleVerifyCode()}
                  className="h-11 px-4 ml-auto inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                >
                  {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Verify code</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <button
                  type="button"
                  onClick={() => {
                    setStep('idle');
                    setDigits(Array(CODE_LENGTH).fill(''));
                    setError(null);
                    setInfo(null);
                  }}
                  className="hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer transition-colors"
                >
                  Use a different email
                </button>
                <button
                  type="button"
                  disabled={sending || cooldown > 0}
                  onClick={() => void handleSendOtp()}
                  className="hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer transition-colors disabled:opacity-45 tabular-nums"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                </button>
              </div>
            </div>
          )}

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          {info && !error && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">{info}</p>
          )}
        </div>
      )}
    </div>
  );
};
