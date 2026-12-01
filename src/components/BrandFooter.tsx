import React from 'react';
import { TrustSphereLogo } from './TrustSphereLogo';
import type { LanguageCode } from '../types/safecircle';

interface BrandFooterProps {
  language?: LanguageCode;
  isAdmin?: boolean;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  className?: string;
}

export const BrandFooter: React.FC<BrandFooterProps> = ({
  language = 'en',
  isAdmin = false,
  onOpenTerms,
  onOpenPrivacy,
  className = '',
}) => {
  const isTa = language === 'ta';
  const year = new Date().getFullYear();

  return (
    <footer
      className={`border-t border-slate-200/80 dark:border-sky-900/40 bg-white/85 dark:bg-[#060B1E]/95 backdrop-blur ${className}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-center gap-3 text-center sm:text-left">
          <TrustSphereLogo variant="footer" subtitle={isAdmin ? 'Admin' : undefined} />
          <div className="sm:border-l sm:border-slate-200 dark:sm:border-sky-900/50 sm:pl-3">
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              {isTa
                ? 'உங்கள் பாதுகாப்பு. உங்கள் நம்பிக்கை. உங்கள் சமூகம்.'
                : 'Your Safety. Your Trust. Your Community.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-[#64748B] dark:text-slate-400">
          {onOpenTerms && (
            <button
              type="button"
              onClick={onOpenTerms}
              className="hover:text-[#0EA5E9] dark:hover:text-cyan-400 font-medium cursor-pointer transition-colors"
            >
              {isTa ? 'விதிமுறைகள்' : 'Terms'}
            </button>
          )}
          {onOpenPrivacy && (
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="hover:text-[#0EA5E9] dark:hover:text-cyan-400 font-medium cursor-pointer transition-colors"
            >
              {isTa ? 'தனியுரிமை' : 'Privacy'}
            </button>
          )}
          <span className="tabular-nums">
            © {year} TrustSphere.{' '}
            {isTa ? 'அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை.' : 'All rights reserved.'}
          </span>
        </div>
      </div>
    </footer>
  );
};
