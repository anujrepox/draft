import React from 'react';
import { DeployProvider } from '../types';

interface LogoProps {
  className?: string;
}

export const GitHubLogo: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);

export const NetlifyLogo: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M6.49 19.04h-.23L5.13 17.9v-.23l2.9-2.9h1.36v1.36l-2.9 2.91Zm-1.36-12.9v-.23l1.13-1.14h.23l2.9 2.91v1.36H8.03l-2.9-2.9Zm6.07 10.67h1.6v4.06l-.8.8-.8-.8v-4.06Zm0-13.68.8-.8.8.8v4.06h-1.6V3.13Zm-9.9 8.07h5.92v1.6H1.3l-.8-.8.8-.8Zm15.48 0h5.92l.8.8-.8.8h-5.92v-1.6Zm-2.17 2.13v-2.66l-.68-.68h-3.86l-.68.68v2.66l.68.68h3.86l.68-.68Zm-.67-5.41 3.74-3.74h.23l1.13 1.14v.22l-3.74 3.75h-1.36V7.92Zm1.36 6.8h-1.36v1.36l3.74 3.74h.23l1.13-1.13v-.23l-3.74-3.74Z"
      fill="#05BDBA"
    />
  </svg>
);

export const VercelLogo: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 2L2 20h20L12 2z" />
  </svg>
);

export const CloudflareLogo: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M17.28 16.5H6.15c-1.88 0-3.44-1.38-3.63-3.25a3.67 3.67 0 0 1 2.81-3.98 5.05 5.05 0 0 1 9.53-1.26 3.55 3.55 0 0 1 4.24 2.63.36.36 0 0 1-.12.37 2.86 2.86 0 0 1-1.7 5.49Z"
      fill="#F38020"
    />
    <path
      d="M18.62 11.43c-.2 0-.4.02-.59.05-.15.03-.26.15-.29.3l-.37 1.3c-.16.54-.1.97.16 1.29.24.29.64.45 1.13.48l1.97.12c.12.01.22.06.28.14.07.09.09.2.05.31-.05.17-.22.29-.41.3l-2.06.12c-1.12.05-2.32.96-2.75 2.08l-.14.37c-.03.09.03.18.13.18h6.16c.11 0 .21-.07.24-.18a4.2 4.2 0 0 0 .18-1.24c0-2.88-1.66-5.62-3.7-5.62Z"
      fill="#FAAE40"
    />
  </svg>
);

export const FirebaseLogo: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M4.5 18.1 7.2 3.7c.1-.6.9-.8 1.3-.2l2.6 4.9-6.6 9.7Z" fill="#FFA000" />
    <path d="M4.5 18.1 12 10.2l2.4-4.5c.3-.6 1.2-.5 1.4.2L19.5 18.1l-7.2 4a.6.6 0 0 1-.6 0l-7.2-4Z" fill="#FFCA28" />
    <path d="M4.5 18.1 15.1 7.9l.7-2c.2-.6 1.1-.6 1.3.1l2.4 12.1-7.2 4a.6.6 0 0 1-.6 0l-7.2-4Z" fill="#F57C00" opacity="0.35" />
    <path d="M12.3 22.1a.6.6 0 0 1-.6 0l-7.2-4 7.5-7.9 7.5 7.9-7.2 4Z" fill="#FFCA28" />
  </svg>
);

export const HostingerLogo: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M5 3.5v8.2l4.2 2.4V9.4l5.6 3.2V3.5H19v17l-4.2-2.4v-4.7L9.2 10.2v9.9L5 17.7V3.5Z"
      fill="#673DE6"
    />
  </svg>
);

export const ProviderLogo: React.FC<{ provider: DeployProvider | 'github'; className?: string }> = ({
  provider,
  className = 'w-4 h-4',
}) => {
  switch (provider) {
    case 'github':
      return <GitHubLogo className={className} />;
    case 'netlify':
      return <NetlifyLogo className={className} />;
    case 'vercel':
      return <VercelLogo className={className} />;
    case 'cloudflare':
      return <CloudflareLogo className={className} />;
    case 'firebase':
      return <FirebaseLogo className={className} />;
    case 'hostinger':
      return <HostingerLogo className={className} />;
  }
};

export const HtmlFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M4.2 3h15.6l-1.42 15.9L12 21l-6.38-2.1L4.2 3Z" fill="#E34F26" />
    <path d="M12 4.3v15.3l5.15-1.65L18.35 4.3H12Z" fill="#EF652A" />
    <path
      d="M7.6 6.8h8.8l-.2 2.1H9.8l.2 2h6.05l-.55 5.95L12 18l-3.5-1.15-.25-2.75h2.05l.12 1.35 1.58.52 1.6-.52.2-2.45H8.05L7.6 6.8Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const CssFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M4.2 3h15.6l-1.42 15.9L12 21l-6.38-2.1L4.2 3Z" fill="#1572B6" />
    <path d="M12 4.3v15.3l5.15-1.65L18.35 4.3H12Z" fill="#33A9DC" />
    <path
      d="M7.6 6.8h8.8l-.85 10.05L12 18l-3.5-1.15-.25-2.75h2.05l.12 1.35 1.58.52 1.6-.52.2-2.45H8.85l-.18-2h5.3l.18-2H7.78L7.6 6.8Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const JsFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="3" y="3" width="18" height="18" rx="2.5" fill="#F7DF1E" />
    <path
      d="M12.5 11.2v5.4c0 1.65-.95 2.65-2.55 2.65-1.08 0-1.85-.52-2.25-1.25l1.3-.82c.25.45.52.72.95.72.52 0 .8-.28.8-1.15v-5.55h1.75Zm6.25 1.35c-.42-.78-1.15-1.4-2.38-1.4-1.5 0-2.45.88-2.45 2.2 0 1.25.72 1.88 1.95 2.4l.52.24c.78.35 1.15.6 1.15 1.15 0 .6-.52.9-1.32.9-.88 0-1.42-.42-1.78-1.05l-1.32.85c.52.98 1.5 1.7 3.1 1.7 1.78 0 3-.9 3-2.38 0-1.3-.72-1.95-2.12-2.48l-.52-.24c-.7-.28-1.05-.52-1.05-1.02 0-.45.35-.78.88-.78.6 0 .95.28 1.22.78l1.17-.87Z"
      fill="#111827"
    />
  </svg>
);

export const TsFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="3" y="3" width="18" height="18" rx="2.5" fill="#3178C6" />
    <path
      d="M7.2 12.1h4.6v1.45h-1.5v5.05H8.7v-5.05H7.2V12.1Zm11.4.65c-.46-.55-1.12-.82-2.05-.82-1.4 0-2.32.75-2.32 1.95 0 1.12.65 1.68 1.78 2.14l.46.2c.72.28 1.02.48 1.02.92 0 .48-.46.75-1.12.75-.75 0-1.3-.36-1.66-.85l-1.12.92c.46.75 1.4 1.3 2.78 1.3 1.58 0 2.7-.75 2.7-2.05 0-1.12-.65-1.68-1.85-2.14l-.46-.2c-.65-.26-.95-.46-.95-.84 0-.38.28-.65.82-.65.56 0 .92.2 1.2.65l1.07-.76Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const ReactFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="12" cy="12" r="2" fill="#38BDF8" />
    <ellipse cx="12" cy="12" rx="9.2" ry="3.6" stroke="#38BDF8" strokeWidth="1.4" />
    <ellipse
      cx="12"
      cy="12"
      rx="9.2"
      ry="3.6"
      transform="rotate(60 12 12)"
      stroke="#38BDF8"
      strokeWidth="1.4"
    />
    <ellipse
      cx="12"
      cy="12"
      rx="9.2"
      ry="3.6"
      transform="rotate(120 12 12)"
      stroke="#38BDF8"
      strokeWidth="1.4"
    />
  </svg>
);

export const FolderSolidIcon: React.FC<{ open?: boolean; className?: string }> = ({
  open = false,
  className = 'w-4 h-4',
}) =>
  open ? (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3 6.5A2 2 0 0 1 5 4.5h4.1c.58 0 1.13.24 1.52.66L11.8 6.5H19a2 2 0 0 1 2 2v1.6H6.1a2 2 0 0 0-1.92 1.44L2.5 17.5v-11Z"
        fill="#D97706"
      />
      <path
        d="M4.55 11.4A1.5 1.5 0 0 1 6 10.3h15.15c1 0 1.72.95 1.45 1.9l-1.45 5.2A2 2 0 0 1 19.22 19H4.65A1.85 1.85 0 0 1 2.87 16.6l1.68-5.2Z"
        fill="#FBBF24"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3 6.5A2 2 0 0 1 5 4.5h4.1c.58 0 1.13.24 1.52.66L11.8 6.5H19a2 2 0 0 1 2 2v1.5H3V6.5Z"
        fill="#D97706"
      />
      <rect x="3" y="8" width="18" height="11" rx="2" fill="#FBBF24" />
    </svg>
  );

export const JsonFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M9 5.5c-1.5 0-2.25.8-2.25 2.25v2.2c0 .95-.5 1.55-1.4 1.85v.4c.9.3 1.4.9 1.4 1.85v2.2c0 1.45.75 2.25 2.25 2.25"
      stroke="#FACC15"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M15 5.5c1.5 0 2.25.8 2.25 2.25v2.2c0 .95.5 1.55 1.4 1.85v.4c-.9.3-1.4.9-1.4 1.85v2.2c0 1.45-.75 2.25-2.25 2.25"
      stroke="#FACC15"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="1.25" fill="#FACC15" />
  </svg>
);

export const MarkdownFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect
      x="2.5"
      y="5"
      width="19"
      height="14"
      rx="2.4"
      stroke="#38BDF8"
      strokeWidth="1.65"
    />
    <path
      d="M6.2 14.8V9.2l2.4 2.9 2.4-2.9v5.6M16 9.2v5.4m0 0-2-2m2 2 2-2"
      stroke="#38BDF8"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ImageAssetFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect
      x="3"
      y="4"
      width="18"
      height="16"
      rx="2.5"
      stroke="#10B981"
      strokeWidth="1.65"
    />
    <circle cx="8.5" cy="9.2" r="1.5" fill="#10B981" />
    <path
      d="M4.5 17.5 9.8 12.2l3 3 2.4-2.4 4.3 4.7"
      stroke="#10B981"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const SvgFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M6 17 17 6M7 7l10 10"
      stroke="#F59E0B"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <circle cx="6.5" cy="6.5" r="2" fill="#F59E0B" />
    <circle cx="17.5" cy="6.5" r="2" fill="#F59E0B" />
    <circle cx="6.5" cy="17.5" r="2" fill="#F59E0B" />
    <circle cx="17.5" cy="17.5" r="2" fill="#F59E0B" />
    <circle cx="12" cy="12" r="2.2" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="1.6" />
  </svg>
);

export const CFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M12 2.2 20.5 7v10L12 21.8 3.5 17V7L12 2.2Z" fill="#3949AB" />
    <path d="M20.5 7 12 12 3.5 17 12 21.8l8.5-4.8V7Z" fill="#283593" />
    <path d="M12 12 20.5 17V7L12 12Z" fill="#5C6BC0" />
    <path
      d="M15.4 9.5a4.1 4.1 0 1 0 0 5"
      stroke="#FFFFFF"
      strokeWidth="2.3"
      strokeLinecap="round"
    />
  </svg>
);

export const CppFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M12 2.2 20.5 7v10L12 21.8 3.5 17V7L12 2.2Z" fill="#00599C" />
    <path d="M20.5 7 12 12 3.5 17 12 21.8l8.5-4.8V7Z" fill="#004482" />
    <path d="M12 12 20.5 17V7L12 12Z" fill="#659AD2" />
    <path
      d="M12.2 9.4a3.6 3.6 0 1 0 0 5.2"
      stroke="#FFFFFF"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <path
      d="M14.3 10.7v2.6M13 12h2.6M18 10.7v2.6M16.7 12h2.6"
      stroke="#FFFFFF"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

export const JavaFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    {/* Rising Steam Ribbons (Official Java Red-Orange) */}
    <path
      d="M11.6 2.3c.7 1.3-.9 2.2-1.4 3.4-.4.9.3 1.8.8 2.4-.9-.7-1.7-1.6-1.3-2.7.5-1.2 1.7-1.9 1.9-3.1Z"
      fill="#EA2D2E"
    />
    <path
      d="M14.3 3.7c.5.9-.8 1.6-1.1 2.5-.2.7.3 1.3.7 1.7-.7-.4-1.3-1.1-1-2 .3-.9 1.3-1.4 1.4-2.2Z"
      fill="#EA2D2E"
    />
    {/* Coffee Cup + Handle + Saucer Rings (Official Java Steel-Blue) */}
    <path
      d="M7.2 10.2h8.1c-.2 3-1.5 5.1-4.05 5.1-2.55 0-3.85-2.1-4.05-5.1Z"
      fill="#5382A1"
    />
    <path
      d="M15.1 10.8h1.35a1.55 1.55 0 0 1 0 3.1h-1.6"
      stroke="#5382A1"
      strokeWidth="1.45"
      strokeLinecap="round"
    />
    <path
      d="M6.4 17c2.9.85 6.8.85 9.7 0M5.2 19.3c3.6 1.05 8.5 1.05 12.1 0"
      stroke="#007396"
      strokeWidth="1.55"
      strokeLinecap="round"
    />
  </svg>
);

export const PythonFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M11.9 2.5C7.1 2.5 7.4 4.6 7.4 4.6v2.2H12v.7H5.5S2.5 7.1 2.5 11.9s2.6 4.7 2.6 4.7h1.6v-2.3s-.1-2.6 2.6-2.6h4.5s2.5 0 2.5-2.4V5.1s.4-2.6-4.4-2.6Zm-2.5 1.45a.85.85 0 1 0 0 1.7.85.85 0 0 0 0-1.7Z"
      fill="#3776AB"
    />
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12.1 21.5c4.8 0 4.5-2.1 4.5-2.1v-2.2H12v-.7h6.5s3 .4 3-4.4-2.6-4.7-2.6-4.7h-1.6v2.3s.1 2.6-2.6 2.6h-4.5s-2.5 0-2.5 2.4v4.2s-.4 2.6 4.4 2.6Zm2.5-1.45a.85.85 0 1 0 0-1.7.85.85 0 0 0 0 1.7Z"
      fill="#FFD43B"
    />
  </svg>
);

export const GenericCodeFileIcon: React.FC<{ color?: string; className?: string }> = ({
  color = '#94A3B8',
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M6 3.25h8.2L18.75 7.8v11.95a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5v-15a1.5 1.5 0 0 1 1.5-1.5Z"
      stroke={color}
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path
      d="M14 3.25V8h4.75"
      stroke={color}
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M8.25 12.25h7.5M8.25 15.75h5"
      stroke={color}
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

export const ConfigFileIcon: React.FC<{ color?: string; className?: string }> = ({
  color = '#A78BFA',
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="12" cy="12" r="3.2" stroke={color} strokeWidth="1.7" />
    <path
      d="M12 3.5v2.2M12 18.3v2.2M4.6 7.75l1.9 1.1M17.5 15.15l1.9 1.1M4.6 16.25l1.9-1.1M17.5 8.85l1.9-1.1"
      stroke={color}
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="7.3" stroke={color} strokeWidth="1.4" strokeOpacity="0.35" />
  </svg>
);

export const TerminalShellFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" stroke="#22C55E" strokeWidth="1.65" />
    <path
      d="m7.5 9.5 3 2.5-3 2.5M12.5 14.5h4"
      stroke="#22C55E"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const DatabaseFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <ellipse cx="12" cy="6.5" rx="7" ry="2.6" stroke="#38BDF8" strokeWidth="1.65" />
    <path
      d="M5 6.5v11c0 1.44 3.13 2.6 7 2.6s7-1.16 7-2.6v-11"
      stroke="#38BDF8"
      strokeWidth="1.65"
    />
    <path
      d="M5 12c0 1.44 3.13 2.6 7 2.6s7-1.16 7-2.6"
      stroke="#38BDF8"
      strokeWidth="1.65"
    />
  </svg>
);

export const SassFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="12" cy="12" r="9" fill="#CD6799" />
    <path
      d="M15.4 8.7c-.45-.65-1.35-1.05-2.65-1.05-1.75 0-3.1.85-3.1 2.05 0 1.15.9 1.75 2.4 2.25l.85.28c1.1.36 1.55.72 1.55 1.32 0 .75-.75 1.25-1.85 1.25-1.15 0-2-.45-2.5-1.15"
      stroke="#FFFFFF"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

export const LanguageFileIcon: React.FC<{ language: string; className?: string }> = ({
  language,
  className = 'w-4 h-4',
}) => {
  const normalized = language.trim().toLowerCase();
  const baseName = normalized.split('/').pop() || normalized;
  const ext = baseName.includes('.') ? baseName.split('.').pop() || baseName : baseName;

  if (baseName === '.gitignore' || baseName === '.gitattributes' || baseName === '.gitmodules') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        <path
          d="M21.2 11.15 12.85 2.8a1.2 1.2 0 0 0-1.7 0L9.4 4.55l2.2 2.2a1.45 1.45 0 0 1 1.84 1.85l2.12 2.12a1.45 1.45 0 1 1-.87.82l-1.98-1.98v5.2a1.45 1.45 0 1 1-1.19-.04V9.43a1.45 1.45 0 0 1-.79-1.9L8.55 5.35 2.8 11.1a1.2 1.2 0 0 0 0 1.7l8.35 8.35a1.2 1.2 0 0 0 1.7 0l8.35-8.35a1.2 1.2 0 0 0 0-1.65Z"
          fill="#F05032"
        />
      </svg>
    );
  }
  if (ext === 'html' || ext === 'htm') {
    return <HtmlFileIcon className={className} />;
  }
  if (ext === 'xml') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        <path
          d="m8.5 8-4.5 4 4.5 4M15.5 8l4.5 4-4.5 4M13.2 6l-2.4 12"
          stroke="#F97316"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (ext === 'css') {
    return <CssFileIcon className={className} />;
  }
  if (ext === 'scss' || ext === 'sass' || ext === 'less') {
    return <SassFileIcon className={className} />;
  }
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
    return <JsFileIcon className={className} />;
  }
  if (ext === 'ts' || ext === 'mts' || ext === 'cts') {
    return <TsFileIcon className={className} />;
  }
  if (ext === 'jsx' || ext === 'tsx') {
    return <ReactFileIcon className={className} />;
  }
  if (ext === 'c' || ext === 'h') {
    return <CFileIcon className={className} />;
  }
  if (
    ext === 'cpp' ||
    ext === 'cc' ||
    ext === 'cxx' ||
    ext === 'hpp' ||
    ext === 'hh' ||
    ext === 'hxx'
  ) {
    return <CppFileIcon className={className} />;
  }
  if (ext === 'java') {
    return <JavaFileIcon className={className} />;
  }
  if (ext === 'json' || ext === 'jsonc') {
    return <JsonFileIcon className={className} />;
  }
  if (ext === 'py' || ext === 'pyw' || ext === 'pyi' || ext === 'python') {
    return <PythonFileIcon className={className} />;
  }
  if (ext === 'sql') {
    return <DatabaseFileIcon className={className} />;
  }
  if (ext === 'sh' || ext === 'bash' || ext === 'zsh') {
    return <TerminalShellFileIcon className={className} />;
  }
  if (ext === 'md' || ext === 'mdx' || ext === 'markdown') {
    return <MarkdownFileIcon className={className} />;
  }
  if (ext === 'txt' || ext === 'log') {
    return <GenericCodeFileIcon color="#94A3B8" className={className} />;
  }
  if (ext === 'svg') {
    return <SvgFileIcon className={className} />;
  }
  if (
    ext === 'png' ||
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'gif' ||
    ext === 'webp' ||
    ext === 'ico'
  ) {
    return <ImageAssetFileIcon className={className} />;
  }
  if (
    ext === 'glb' ||
    ext === 'gltf' ||
    ext === 'obj' ||
    ext === 'mtl' ||
    ext === 'stl' ||
    ext === 'fbx' ||
    ext === 'dae' ||
    ext === 'usdz'
  ) {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
        <path d="M12 2.5 4 7l8 4.5L20 7l-8-4.5Z" fill="#22D3EE" />
        <path d="M4 7v10l8 4.5v-10L4 7Z" fill="#0891B2" />
        <path d="M20 7v10l-8 4.5v-10L20 7Z" fill="#0E7490" />
      </svg>
    );
  }
  if (
    ext === 'toml' ||
    ext === 'yaml' ||
    ext === 'yml' ||
    ext === 'htaccess' ||
    ext === 'env' ||
    baseName.startsWith('.env') ||
    ext === 'ini' ||
    ext === 'conf'
  ) {
    return <ConfigFileIcon className={className} />;
  }
  return <GenericCodeFileIcon className={className} />;
};

export const CollabSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M9.5 4a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5ZM3 18.25C3 15.15 5.95 13 9.5 13s6.5 2.15 6.5 5.25v.75a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-.75ZM18.5 7.5a1.1 1.1 0 0 1 1.1 1.1v1.3h1.3a1.1 1.1 0 1 1 0 2.2h-1.3v1.3a1.1 1.1 0 1 1-2.2 0v-1.3h-1.3a1.1 1.1 0 1 1 0-2.2h1.3V8.6a1.1 1.1 0 0 1 1.1-1.1Z" />
  </svg>
);

export const UsersSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M9 4a3.75 3.75 0 1 0 0 7.5A3.75 3.75 0 0 0 9 4ZM2.5 18.25C2.5 15.2 5.45 13 9 13s6.5 2.2 6.5 5.25v1a1.25 1.25 0 0 1-1.25 1.25H3.75A1.25 1.25 0 0 1 2.5 19.25v-1ZM16.5 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM15.5 13.35c.34-.06.67-.1 1-.1 2.9 0 5.5 1.85 5.5 4.75v1.25a1.25 1.25 0 0 1-1.25 1.25h-3.6v-2c0-2-.68-3.8-1.65-5.15Z" />
  </svg>
);

export const AuditSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2.25 4.2 5.4v6.2c0 4.9 3.3 9.25 7.8 10.65 4.5-1.4 7.8-5.75 7.8-10.65V5.4L12 2.25Zm4.65 7.55a1.15 1.15 0 0 0-1.62-1.62L11 12.2l-1.92-1.92a1.15 1.15 0 0 0-1.62 1.62l2.73 2.73a1.15 1.15 0 0 0 1.62 0l4.84-4.83Z"
    />
  </svg>
);

export const SwapSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M3.75 7.75c0-.69.56-1.25 1.25-1.25h10.25V4.4c0-.66.79-.99 1.26-.53l4.15 3.6a.75.75 0 0 1 0 1.06l-4.15 3.6c-.47.46-1.26.13-1.26-.53V9.5H5c-.69 0-1.25-.56-1.25-1.25v-.5Zm16.5 8.5c0 .69-.56 1.25-1.25 1.25H8.75v2.1c0 .66-.79.99-1.26.53l-4.15-3.6a.75.75 0 0 1 0-1.06l4.15-3.6c.47-.46 1.26-.13 1.26.53v2.1H19c.69 0 1.25.56 1.25 1.25v.5Z" />
  </svg>
);

export const TasksSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M4.5 4A1.5 1.5 0 0 0 3 5.5v3.5A1.5 1.5 0 0 0 4.5 10.5H8A1.5 1.5 0 0 0 9.5 9V5.5A1.5 1.5 0 0 0 8 4H4.5Zm3.7 2.25a.65.65 0 0 0-.92 0L5.85 7.68l-.6-.6a.65.65 0 1 0-.92.92l1.06 1.06a.65.65 0 0 0 .92 0l1.89-1.89a.65.65 0 0 0 0-.92ZM11.5 7.25A1.4 1.4 0 0 1 12.9 5.85h6.7a1.4 1.4 0 1 1 0 2.8h-6.7a1.4 1.4 0 0 1-1.4-1.4ZM4.5 13.5A1.5 1.5 0 0 0 3 15v3.5A1.5 1.5 0 0 0 4.5 20H8a1.5 1.5 0 0 0 1.5-1.5V15A1.5 1.5 0 0 0 8 13.5H4.5Zm7 3.25a1.4 1.4 0 0 1 1.4-1.4h6.7a1.4 1.4 0 1 1 0 2.8h-6.7a1.4 1.4 0 0 1-1.4-1.4Z"
    />
  </svg>
);

export const SaveSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M5 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7.83a2 2 0 0 0-.59-1.42l-2.82-2.82A2 2 0 0 0 16.17 3H5Zm2 2h8v4.1a.9.9 0 0 1-.9.9H7.9a.9.9 0 0 1-.9-.9V5Zm5.25 1.2v2.4H14V6.2h-1.75ZM6.5 14a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v5h-11v-5Z"
    />
  </svg>
);

export const KeyboardSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M4.5 5A2.5 2.5 0 0 0 2 7.5v9A2.5 2.5 0 0 0 4.5 19h15a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 19.5 5h-15Zm.5 3.25a.6.6 0 0 1 .6-.6h1.8a.6.6 0 0 1 .6.6v1.8a.6.6 0 0 1-.6.6H5.6a.6.6 0 0 1-.6-.6v-1.8Zm4.25 0a.6.6 0 0 1 .6-.6h1.8a.6.6 0 0 1 .6.6v1.8a.6.6 0 0 1-.6.6h-1.8a.6.6 0 0 1-.6-.6v-1.8Zm4.25 0a.6.6 0 0 1 .6-.6h1.8a.6.6 0 0 1 .6.6v1.8a.6.6 0 0 1-.6.6h-1.8a.6.6 0 0 1-.6-.6v-1.8Zm4.25 0a.6.6 0 0 1 .6-.6h1.05a.6.6 0 0 1 .6.6v1.8a.6.6 0 0 1-.6.6H18.35a.6.6 0 0 1-.6-.6v-1.8ZM5 13.35a.6.6 0 0 1 .6-.6h1.8a.6.6 0 0 1 .6.6v1.8a.6.6 0 0 1-.6.6H5.6a.6.6 0 0 1-.6-.6v-1.8Zm4.25 0a.6.6 0 0 1 .6-.6h5.5a.6.6 0 0 1 .6.6v1.8a.6.6 0 0 1-.6.6h-5.5a.6.6 0 0 1-.6-.6v-1.8Zm7.75 0a.6.6 0 0 1 .6-.6h1.8a.6.6 0 0 1 .6.6v1.8a.6.6 0 0 1-.6.6h-1.8a.6.6 0 0 1-.6-.6v-1.8Z"
    />
  </svg>
);

export const ChatSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M4.5 3.75A2.75 2.75 0 0 0 1.75 6.5v8.25A2.75 2.75 0 0 0 4.5 17.5h2.1v3.12a.63.63 0 0 0 1.04.47l4.18-3.59h7.68a2.75 2.75 0 0 0 2.75-2.75V6.5a2.75 2.75 0 0 0-2.75-2.75h-15ZM7 9.15a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Zm5 0a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Zm5 0a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Z"
    />
  </svg>
);

export const TreeMapSolidIcon: React.FC<LogoProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <rect x="8.25" y="2.5" width="7.5" height="5.5" rx="1.6" />
    <rect x="2" y="15.75" width="7.5" height="5.75" rx="1.6" />
    <rect x="14.5" y="15.75" width="7.5" height="5.75" rx="1.6" />
    <path d="M11.1 7.8h1.8v3.3h4.55c.94 0 1.7.76 1.7 1.7v3.2h-1.8v-3.1H6.65v3.1h-1.8v-3.2c0-.94.76-1.7 1.7-1.7h4.55V7.8Z" />
  </svg>
);

export const SunSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <circle cx="12" cy="12" r="4.85" />
    <rect x="11" y="1.75" width="2" height="3.2" rx="1" />
    <rect x="11" y="19.05" width="2" height="3.2" rx="1" />
    <rect x="1.75" y="11" width="3.2" height="2" rx="1" />
    <rect x="19.05" y="11" width="3.2" height="2" rx="1" />
    <path d="M4.8 4.8a1 1 0 0 1 1.4 0l1.95 1.95a1 1 0 0 1-1.4 1.4L4.8 6.2a1 1 0 0 1 0-1.4Zm11.05 11.05a1 1 0 0 1 1.4 0l1.95 1.95a1 1 0 1 1-1.4 1.4l-1.95-1.95a1 1 0 0 1 0-1.4Zm3.35-11.05a1 1 0 0 1 0 1.4L17.25 8.15a1 1 0 0 1-1.4-1.4L17.8 4.8a1 1 0 0 1 1.4 0Zm-11.05 11.05a1 1 0 0 1 0 1.4L6.2 19.2a1 1 0 1 1-1.4-1.4l1.95-1.95a1 1 0 0 1 1.4 0Z" />
  </svg>
);

export const MoonSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M20.35 14.32A8.6 8.6 0 0 1 9.68 3.65a.75.75 0 0 0-.96-.93A9.5 9.5 0 1 0 21.28 15.28a.75.75 0 0 0-.93-.96Z" />
  </svg>
);

export const ThemeContrastIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17V3.5Z" fill="currentColor" />
  </svg>
);

export const PackageSolidIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M11.35 2.55a1.5 1.5 0 0 1 1.3 0l7.6 3.8L12 10.48 3.75 6.35l7.6-3.8ZM3 8.15l8.2 4.1v9.35l-7.35-3.68A1.5 1.5 0 0 1 3 16.58V8.15Zm18 0v8.43c0 .57-.32 1.09-.85 1.34L12.8 21.6v-9.35L21 8.15Z" />
  </svg>
);

export const GitBranchSolidIcon: React.FC<LogoProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M7.5 2.5a3 3 0 1 0 1 5.83v7.34a3 3 0 1 0 2 0V14.5h3.75A3.25 3.25 0 0 0 17.5 11.25V9.33a3 3 0 1 0-2 0v1.92a1.25 1.25 0 0 1-1.25 1.25H10.5V8.33A3 3 0 0 0 7.5 2.5Z" />
  </svg>
);


