import React, { useId } from 'react';

interface TrustSphereShieldIconProps {
  size?: number;
  className?: string;
}

export const TrustSphereShieldIcon: React.FC<TrustSphereShieldIconProps> = ({
  size = 38,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const outerId = `tsOuter-${uid}`;
  const innerId = `tsInner-${uid}`;
  const orbitId = `tsOrbit-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 drop-shadow-[0_4px_12px_rgba(14,165,233,0.35)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={outerId} x1="12" y1="5" x2="52" y2="57" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="48%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#0A0F2D" />
        </linearGradient>
        <linearGradient id={innerId} x1="18" y1="11" x2="46" y2="51" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="55%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={orbitId} x1="6" y1="42" x2="58" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="55%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#00D4FF" />
        </linearGradient>
      </defs>
      <path
        d="M32 5L11 13.5V29.5C11 43.2 19.9 54.8 32 59C44.1 54.8 53 43.2 53 29.5V13.5L32 5Z"
        fill={`url(#${outerId})`}
      />
      <path
        d="M32 9L14.5 16.2V29.3C14.5 40.9 21.8 50.8 32 54.5C42.2 50.8 49.5 40.9 49.5 29.3V16.2L32 9Z"
        fill="#E0F2FE"
        fillOpacity="0.92"
      />
      <path
        d="M32 11.5L17 17.7V29C17 39.2 23.3 47.9 32 51.4C40.7 47.9 47 39.2 47 29V17.7L32 11.5Z"
        fill={`url(#${innerId})`}
      />
      <circle cx="32" cy="21" r="3.4" fill="#FFFFFF" />
      <path
        d="M26.5 32.5C26.5 28.6 28.9 26.2 32 26.2C35.1 26.2 37.5 28.6 37.5 32.5V34.5H26.5V32.5Z"
        fill="#FFFFFF"
      />
      <circle cx="22.5" cy="24" r="2.4" fill="#BAE6FD" />
      <path
        d="M18.8 33.2C18.8 30.3 20.4 28.4 22.8 28.4C24.2 28.4 25.3 29.1 26 30.2V34.5H18.8V33.2Z"
        fill="#BAE6FD"
      />
      <circle cx="41.5" cy="24" r="2.4" fill="#BAE6FD" />
      <path
        d="M38 30.2C38.7 29.1 39.8 28.4 41.2 28.4C43.6 28.4 45.2 30.3 45.2 33.2V34.5H38V30.2Z"
        fill="#BAE6FD"
      />
      <rect x="27" y="40" width="10" height="7.5" rx="2" fill="#FFFFFF" />
      <path
        d="M29.2 40V38.2C29.2 36.6 30.4 35.4 32 35.4C33.6 35.4 34.8 36.6 34.8 38.2V40"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="32" cy="43.5" r="1.1" fill="#1D4ED8" />
      <path
        d="M8 38.5C15.5 41.8 41.5 33.8 54.5 18.5C57.5 21.5 55.8 27.8 49.5 33.8C39.2 43.4 17.5 48.2 8 38.5Z"
        fill={`url(#${orbitId})`}
        fillOpacity="0.92"
      />
    </svg>
  );
};

interface TrustSphereLogoProps {
  variant?: 'navbar' | 'hero' | 'footer';
  subtitle?: string;
  className?: string;
}

export const TrustSphereLogo: React.FC<TrustSphereLogoProps> = ({
  variant = 'navbar',
  subtitle,
  className = '',
}) => {
  if (variant === 'hero') {
    return (
      <div className={`inline-flex items-center gap-3.5 select-none ${className}`}>
        <TrustSphereShieldIcon size={54} />
        <div className="leading-tight">
          <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            <span className="text-[#0F172A] dark:text-white">Trust</span>
            <span className="bg-gradient-to-r from-[#2563EB] via-[#0EA5E9] to-[#22D3EE] bg-clip-text text-transparent">
              Sphere
            </span>
          </div>
          <p className="text-[11px] sm:text-xs font-medium text-[#64748B] dark:text-sky-300/80 tracking-wide">
            Your Safety. Your Trust. Your Community.
          </p>
        </div>
      </div>
    );
  }

  if (variant === 'footer') {
    return (
      <div className={`inline-flex items-center gap-2.5 select-none shrink-0 ${className}`}>
        <TrustSphereShieldIcon size={32} />
        <span className="font-display text-lg font-extrabold tracking-tight">
          <span className="text-[#0F172A] dark:text-white">Trust</span>
          <span className="bg-gradient-to-r from-[#2563EB] via-[#0EA5E9] to-[#22D3EE] bg-clip-text text-transparent">
            Sphere
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2 sm:gap-2.5 shrink-0 select-none ${className}`}>
      <TrustSphereShieldIcon size={34} className="w-7 h-7 sm:w-[34px] sm:h-[34px]" />
      <span className="font-display text-base sm:text-xl font-extrabold tracking-tight leading-none">
        <span className="text-[#0F172A] dark:text-white">Trust</span>
        <span className="bg-gradient-to-r from-[#2563EB] via-[#0EA5E9] to-[#22D3EE] bg-clip-text text-transparent">
          Sphere
        </span>
      </span>
      {subtitle && (
        <span className="text-[11px] sm:text-xs font-bold text-[#0EA5E9] dark:text-cyan-400 tracking-tight whitespace-nowrap border-l border-slate-200 dark:border-sky-900/60 pl-2">
          {subtitle}
        </span>
      )}
    </div>
  );
};
