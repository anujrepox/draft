import React, { useState } from 'react';
import { X, Check, Download, ShieldCheck } from 'lucide-react';
import { User } from 'firebase/auth';
import { ProjectItem } from '../types';
import { formatPrice } from '../utils/zipDownload';

interface PurchaseModalProps {
  project: ProjectItem | null;
  user: User | null;
  isModified: boolean;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onConfirmPurchase: (project: ProjectItem) => Promise<string>;
  onDownloadNow: (licenseKey: string) => void;
}

export const PurchaseModal: React.FC<PurchaseModalProps> = ({
  project,
  user,
  isModified,
  onClose,
  onSignIn,
  onConfirmPurchase,
  onDownloadNow,
}) => {
  const [processing, setProcessing] = useState(false);
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!project) return null;

  const handleCompletePurchase = async () => {
    setErrorMsg(null);
    setProcessing(true);
    try {
      const key = await onConfirmPurchase(project);
      setConfirmedKey(key);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete license order.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Acquire Personal License"
    >
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
            {confirmedKey ? 'License Ready' : 'Personal Use License'}
          </h2>
          <button
            type="button"
            onClick={() => {
              setConfirmedKey(null);
              onClose();
            }}
            aria-label="Close checkout"
            className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {confirmedKey ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900">
                <Check className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
                    {project.title} unlocked
                  </p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
                    Saved to your personal library for anytime re-download.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">License Key</div>
                <div className="font-mono text-sm font-medium text-zinc-950 dark:text-zinc-100">
                  {confirmedKey}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onDownloadNow(confirmedKey);
                  setConfirmedKey(null);
                  onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{isModified ? 'Download Modified ZIP' : 'Download Source ZIP'}</span>
              </button>
            </div>
          ) : (
            <>
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                  {project.category} · {project.licenseType}
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-lg font-semibold text-zinc-950 dark:text-zinc-100">
                    {project.title}
                  </h3>
                  <span className="font-mono text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-100">
                    {formatPrice(project.priceCents)}
                  </span>
                </div>
              </div>

              <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400 border-y border-zinc-200 dark:border-zinc-800 py-4">
                <li className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>Full HTML, CSS, and JavaScript source archive (.zip)</span>
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>{isModified ? 'Includes your live Workbench edits' : 'Ready to edit & self-host'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>Lifetime re-download access in your Library</span>
                </li>
              </ul>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
              )}

              {!user ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
                >
                  Sign in with Google to Acquire License
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Issuing personal license to <span className="text-zinc-900 dark:text-zinc-200 font-medium">{user.email}</span>
                  </div>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={handleCompletePurchase}
                    className="w-full px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {processing
                      ? 'Confirming License...'
                      : `Confirm License (${formatPrice(project.priceCents)})`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
