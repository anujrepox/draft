import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Send } from 'lucide-react';
import { User } from 'firebase/auth';
import { BudgetRange, ProjectItem, TimelineOption } from '../types';

interface CustomRequestSectionProps {
  projects: ProjectItem[];
  user: User | null;
  selectedProjectForModify: ProjectItem | null;
  attachedCodeSnippet: string;
  onClearAttachedSnippet: () => void;
  onBackToProjects?: () => void;
  onSignIn: () => Promise<void>;
  onSubmitInquiry: (payload: {
    senderName: string;
    senderEmail: string;
    projectId: string;
    projectTitle: string;
    budgetRange: BudgetRange;
    timeline: TimelineOption;
    details: string;
    customCodeSnippet: string;
  }) => Promise<void>;
}

export const CustomRequestSection: React.FC<CustomRequestSectionProps> = ({
  projects,
  user,
  selectedProjectForModify,
  attachedCodeSnippet,
  onClearAttachedSnippet,
  onBackToProjects,
  onSignIn,
  onSubmitInquiry,
}) => {
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [projectId, setProjectId] = useState('custom');
  const [budgetRange, setBudgetRange] = useState<BudgetRange>('$150 - $400');
  const [timeline, setTimeline] = useState<TimelineOption>('1 - 2 weeks');
  const [details, setDetails] = useState('');
  const [includeSnippet, setIncludeSnippet] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      if (!senderName && user.displayName) setSenderName(user.displayName);
      if (!senderEmail && user.email) setSenderEmail(user.email);
    }
  }, [user, senderName, senderEmail]);

  useEffect(() => {
    if (selectedProjectForModify) {
      setProjectId(selectedProjectForModify.id);
      setSubmitted(false);
    }
  }, [selectedProjectForModify]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (senderName.trim().length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters).');
      return;
    }
    if (!senderEmail.includes('@') || senderEmail.trim().length < 5) {
      setErrorMsg('Please provide a valid contact email address.');
      return;
    }
    if (details.trim().length < 15) {
      setErrorMsg('Please describe the changes you need (at least 15 characters).');
      return;
    }

    const matched = projects.find((p) => p.id === projectId);
    const projectTitle = matched ? matched.title : 'Custom Website Build';

    setSubmitting(true);
    try {
      await onSubmitInquiry({
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
        projectId: matched ? matched.id : 'custom',
        projectTitle,
        budgetRange,
        timeline,
        details: details.trim(),
        customCodeSnippet: includeSnippet ? attachedCodeSnippet.slice(0, 50000) : '',
      });
      setSubmitted(true);
      setDetails('');
      onClearAttachedSnippet();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send custom request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="custom-work"
      className="max-w-6xl mx-auto px-6 py-14"
    >
      {onBackToProjects && (
        <button
          type="button"
          onClick={onBackToProjects}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors mb-8 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Projects</span>
        </button>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <div className="lg:col-span-5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-100 text-balance mb-4">
            Want me to customize a project for you?
          </h1>
          <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed mb-8">
            Pick any template from the catalog or describe a custom layout. I handle branding updates, extra pages, interactive forms, and deployment-ready cleanup.
          </p>

          <dl className="space-y-5 border-t border-zinc-200 dark:border-zinc-800 pt-6">
            <div>
              <dt className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                01. Brand &amp; Copy Tailoring
              </dt>
              <dd className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Swap typography, light/dark palettes, photography, and structured content into any base template.
              </dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                02. New Sections &amp; Integrations
              </dt>
              <dd className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Add booking drawers, pricing calculators, or connect your preferred form and payment endpoint.
              </dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                03. Clean Source Handoff
              </dt>
              <dd className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Delivered as a documented ZIP archive ready to upload to Netlify, Vercel, or any web host.
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 md:p-8">
          {submitted ? (
            <div className="py-8 space-y-4">
              <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <Check className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-semibold text-zinc-950 dark:text-zinc-100">
                Modification request received
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md">
                Your inquiry has been logged and is visible in your Library drawer so you can track status updates from review to quote.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="px-4 py-2 text-sm font-medium text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Send another request
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!user && (
                <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Sign in with Google to send your request and track quote updates.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Sign in with Google
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    required
                    value={senderEmail}
                    onChange={(e) => setSenderEmail(e.target.value)}
                    placeholder="alex@example.com"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Base Project
                  </label>
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="custom">Custom / New Build</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Budget Range
                  </label>
                  <select
                    value={budgetRange}
                    onChange={(e) => setBudgetRange(e.target.value as BudgetRange)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="Under $150">Under $150</option>
                    <option value="$150 - $400">$150 - $400</option>
                    <option value="$400 - $800">$400 - $800</option>
                    <option value="$800+">$800+</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Timeline
                  </label>
                  <select
                    value={timeline}
                    onChange={(e) => setTimeline(e.target.value as TimelineOption)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="Within 3 days">Within 3 days</option>
                    <option value="1 - 2 weeks">1 - 2 weeks</option>
                    <option value="Flexible">Flexible</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Modification Scope &amp; Notes
                </label>
                <textarea
                  rows={4}
                  required
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Describe the pages, layout edits, colors, or integrations you would like modified..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                />
              </div>

              {attachedCodeSnippet && (
                <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSnippet}
                    onChange={(e) => setIncludeSnippet(e.target.checked)}
                    className="rounded border-zinc-300 dark:border-zinc-700"
                  />
                  <span>Include my live Workbench edits ({attachedCodeSnippet.length} chars)</span>
                </label>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting || !user}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Sending...' : 'Request Modification'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
