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
    <path d="M4 2h16l-1.5 17.2L12 21.5l-6.5-2.3L4 2z" fill="#E34F26" />
    <path d="M12 3.5v16.4l5.2-1.8L18.4 3.5H12z" fill="#EF652A" />
    <path
      d="M7.5 6.2h9l-.2 2H9.7l.2 1.9h6.2l-.6 6.4L12 17.7l-3.9-1.1-.3-2.9h2.1l.1 1.4 2 .6 2-.6.2-2.9H7.9Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const CssFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M4 2h16l-1.5 17.2L12 21.5l-6.5-2.3L4 2z" fill="#1572B6" />
    <path d="M12 3.5v16.4l5.2-1.8L18.4 3.5H12z" fill="#33A9DC" />
    <path
      d="M7.5 6.2h9l-.9 10.3L12 17.7l-3.9-1.1-.3-2.9h2.1l.1 1.4 2 .6 2-.6.2-2.9H8.8l-.2-2h5.7l.2-2H7.7Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const JsFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="#F7DF1E" />
    <path
      d="M12.3 10.2v6.1c0 1.9-1.1 3-2.9 3-1.2 0-2.1-.6-2.6-1.4l1.5-1c.3.5.6.8 1.1.8.6 0 .9-.3.9-1.3v-6.2h2zM19.3 11.7c-.5-.9-1.3-1.6-2.7-1.6-1.7 0-2.8 1-2.8 2.5 0 1.4.8 2.1 2.2 2.7l.6.3c.9.4 1.3.7 1.3 1.3 0 .7-.6 1-1.5 1-1 0-1.6-.5-2-1.2l-1.5 1c.6 1.1 1.7 1.9 3.5 1.9 2 0 3.4-1 3.4-2.7 0-1.5-.8-2.2-2.4-2.8l-.6-.3c-.8-.3-1.2-.6-1.2-1.2 0-.5.4-.9 1-.9.7 0 1.1.3 1.4.9l1.3-.9z"
      fill="#18181B"
    />
  </svg>
);

export const TsFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="#3178C6" />
    <path
      d="M7.2 11.8h4.9v1.6h-1.6v5.2H8.8v-5.2H7.2v-1.6Zm11.9.7c-.5-.6-1.2-.9-2.2-.9-1.5 0-2.5.8-2.5 2.1 0 1.2.7 1.8 1.9 2.3l.5.2c.8.3 1.1.5 1.1 1 0 .5-.5.8-1.2.8-.8 0-1.4-.4-1.8-.9l-1.2 1c.5.8 1.5 1.4 3 1.4 1.7 0 2.9-.8 2.9-2.2 0-1.2-.7-1.8-2-2.3l-.5-.2c-.7-.3-1-.5-1-.9 0-.4.3-.7.9-.7.6 0 1 .2 1.3.7l1.1-.8Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const ReactFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="12" cy="12" r="2.1" fill="#0EA5E9" />
    <ellipse cx="12" cy="12" rx="9.5" ry="3.8" stroke="#0EA5E9" strokeWidth="1.5" />
    <ellipse
      cx="12"
      cy="12"
      rx="9.5"
      ry="3.8"
      transform="rotate(60 12 12)"
      stroke="#0EA5E9"
      strokeWidth="1.5"
    />
    <ellipse
      cx="12"
      cy="12"
      rx="9.5"
      ry="3.8"
      transform="rotate(120 12 12)"
      stroke="#0EA5E9"
      strokeWidth="1.5"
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
        d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4.1c.66 0 1.29.26 1.76.73L12.6 6h5.9A2.5 2.5 0 0 1 21 8.5v2H5.8a2 2 0 0 0-1.94 1.52L2.5 17.5V6.5Z"
        fill="#D97706"
      />
      <path
        d="M5.4 8.5h13.2a1 1 0 0 1 1 1v1.2H5.8a2 2 0 0 0-1.4.57V9.5a1 1 0 0 1 1-1Z"
        fill="#FEF3C7"
      />
      <path
        d="M4.2 12.1a1.6 1.6 0 0 1 1.55-1.2h15.3c.98 0 1.7.92 1.46 1.87l-1.35 5.4A2.2 2.2 0 0 1 19.03 20H4.5A2 2 0 0 1 2.56 17.5l1.64-5.4Z"
        fill="#F59E0B"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M2.5 6.5A2.5 2.5 0 0 1 5 4h4.4c.68 0 1.33.27 1.81.75L12.7 6.2H19A2.5 2.5 0 0 1 21.5 8.7v2H2.5V6.5Z"
        fill="#D97706"
      />
      <rect x="2.5" y="7.5" width="19" height="12.5" rx="2.4" fill="#F59E0B" />
    </svg>
  );

export const JsonFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="3.2" fill="#D97706" />
    <path
      d="M9.4 7.2c-1.2 0-1.8.65-1.8 1.8v1.5c0 .75-.38 1.25-1.05 1.45v.1c.67.2 1.05.7 1.05 1.45V15c0 1.15.6 1.8 1.8 1.8"
      stroke="#FFFFFF"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M14.6 7.2c1.2 0 1.8.65 1.8 1.8v1.5c0 .75.38 1.25 1.05 1.45v.1c-.67.2-1.05.7-1.05 1.45V15c0 1.15-.6 1.8-1.8 1.8"
      stroke="#FFFFFF"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="1.25" fill="#FFFFFF" />
  </svg>
);

export const MarkdownFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2" y="4.5" width="20" height="15" rx="3" fill="#0284C7" />
    <path
      d="M5.5 15V9l2.6 3.2L10.7 9v6M16.2 8.8v6.2m0 0-2.1-2.1m2.1 2.1 2.1-2.1"
      stroke="#FFFFFF"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ImageAssetFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="3.5" width="19" height="17" rx="3" fill="#10B981" />
    <circle cx="8.3" cy="9.2" r="1.8" fill="#FFFFFF" />
    <path
      d="M4.8 17.8 9.9 12.2l3.1 3.2 2.4-2.5 3.8 4.9H4.8Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const CFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="#2563EB" />
    <path
      d="M15.6 9.3a4.5 4.5 0 1 0 0 5.4"
      stroke="#FFFFFF"
      strokeWidth="2.3"
      strokeLinecap="round"
    />
  </svg>
);

export const CppFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="#4F46E5" />
    <path
      d="M10.8 9.2a3.9 3.9 0 1 0 0 5.6"
      stroke="#FFFFFF"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <path
      d="M13.6 10.4v3.2M12 12h3.2M18 10.4v3.2M16.4 12h3.2"
      stroke="#FFFFFF"
      strokeWidth="1.65"
      strokeLinecap="round"
    />
  </svg>
);

export const JavaFileIcon: React.FC<LogoProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="#EA580C" />
    <path
      d="M7.5 13.5h6.8c0 2.5-1.5 4.1-3.4 4.1s-3.4-1.6-3.4-4.1Z"
      fill="#FFFFFF"
    />
    <path
      d="M14.3 14h1.3a1.4 1.4 0 0 1 0 2.8h-1.5"
      stroke="#FFFFFF"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M9.6 11.4c-.6-.9.7-1.6.1-2.6M12.2 11.4c-.6-.9.7-1.6.1-2.6"
      stroke="#FFEDD5"
      strokeWidth="1.35"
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
  color = '#64748B',
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M5 3.5A1.5 1.5 0 0 1 6.5 2H14l5 5v13.5A1.5 1.5 0 0 1 17.5 22h-11A1.5 1.5 0 0 1 5 20.5v-17Z"
      fill={color}
    />
    <path d="M14 2v3.5A1.5 1.5 0 0 0 15.5 7H19L14 2Z" fill="#FFFFFF" fillOpacity="0.45" />
    <path
      d="M8.5 12h7M8.5 15.5h4.5"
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
  const ext = normalized.includes('.') ? normalized.split('.').pop() || normalized : normalized;

  if (ext === 'html' || ext === 'htm' || ext === 'xml') {
    return <HtmlFileIcon className={className} />;
  }
  if (ext === 'css') {
    return <CssFileIcon className={className} />;
  }
  if (ext === 'scss' || ext === 'sass' || ext === 'less') {
    return <GenericCodeFileIcon color="#DB2777" className={className} />;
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
    return <GenericCodeFileIcon color="#2563EB" className={className} />;
  }
  if (ext === 'sh' || ext === 'bash' || ext === 'zsh') {
    return <GenericCodeFileIcon color="#16A34A" className={className} />;
  }
  if (ext === 'md' || ext === 'mdx' || ext === 'markdown' || ext === 'txt') {
    return <MarkdownFileIcon className={className} />;
  }
  if (
    ext === 'svg' ||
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
  if (ext === 'toml' || ext === 'yaml' || ext === 'yml' || ext === 'htaccess' || ext === 'env') {
    return <GenericCodeFileIcon color="#7C3AED" className={className} />;
  }
  return <GenericCodeFileIcon className={className} />;
};


