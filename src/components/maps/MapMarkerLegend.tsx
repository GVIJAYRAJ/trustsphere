import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, MapPin } from 'lucide-react';
import type { LanguageCode } from '../../types/safecircle';

interface MapMarkerLegendProps {
  language: LanguageCode;
  activeZonesCount: number;
  pausedZonesCount: number;
  hasActiveJourney?: boolean;
  hasPoiResults?: boolean;
}

export const MapMarkerLegend: React.FC<MapMarkerLegendProps> = ({
  language,
  activeZonesCount,
  pausedZonesCount,
  hasActiveJourney = false,
  hasPoiResults = false,
}) => {
  const isTa = language === 'ta';
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      aria-label={isTa ? 'வரைபட குறியீடுகள் விளக்கம்' : 'Map Marker Legend'}
      className="absolute bottom-7 left-3 z-10 max-w-[calc(100%-5.5rem)] sm:max-w-[248px] rounded-xl bg-white/95 dark:bg-[#0C1532]/95 border border-slate-200/90 dark:border-sky-900/60 shadow-lg text-[#0F172A] dark:text-slate-100 backdrop-blur-xs"
    >
      <button
        type="button"
        onClick={() => setCollapsed((prev) => !prev)}
        aria-expanded={!collapsed}
        className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left cursor-pointer hover:bg-slate-50/70 dark:hover:bg-sky-950/40 rounded-xl transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 text-[11px] font-display font-bold tracking-tight">
          <Layers className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
          <span>{isTa ? 'வரைபட குறியீடுகள்' : 'Map Legend'}</span>
        </span>
        {collapsed ? (
          <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400 shrink-0" />
        )}
      </button>

      {!collapsed && (
        <div className="px-3 pb-2.5 pt-1 border-t border-slate-100 dark:border-sky-900/40 space-y-2 text-[11px]">
          {/* Current User */}
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              {isTa ? 'நீங்கள்' : 'Your Position'}
            </p>
            <div className="flex items-center gap-2">
              <span
                className="w-3.5 h-3.5 rounded-full bg-slate-900 border-[2.5px] border-[#2563EB] shrink-0 shadow-xs"
                aria-hidden="true"
              />
              <span className="font-medium truncate">
                {isTa ? 'உங்கள் தற்போதைய GPS' : 'Your current location'}
              </span>
            </div>
          </div>

          {/* Family Members */}
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              {isTa ? 'குடும்ப உறுப்பினர்கள்' : 'Family Members'}
            </p>
            <div className="grid grid-cols-1 gap-1">
              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded-full bg-white dark:bg-[#081028] border-[2.5px] border-[#16A34A] shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {isTa ? 'நேரடி GPS பகிர்வு (Live)' : 'Live sharing active'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded-full bg-white dark:bg-[#081028] border-[2.5px] border-[#F59E0B] shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {isTa ? 'தாமதமான சிக்னல் (Stale)' : 'Stale signal (>5m)'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded-full bg-red-50 dark:bg-red-950/60 border-[2.5px] border-[#DC2626] shrink-0"
                  aria-hidden="true"
                />
                <span className="font-semibold text-[#DC2626] dark:text-red-400 truncate">
                  {isTa ? 'அவசர SOS எச்சரிக்கை' : 'Active SOS alert'}
                </span>
              </div>
            </div>
          </div>

          {/* Safe Zones */}
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              {isTa ? 'பாதுகாப்பு மண்டலங்கள்' : 'Safe Zones'}
            </p>
            <div className="grid grid-cols-1 gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3.5 h-3.5 rounded-full border-2 border-[#2563EB] bg-[#3B82F6]/20 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {isTa ? 'செயலில் உள்ள மண்டலம்' : 'Active Safe Zone'}
                  </span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-slate-400 shrink-0">
                  {activeZonesCount}
                </span>
              </div>

              {pausedZonesCount > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full border-2 border-[#94A3B8] bg-[#CBD5E1]/20 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate text-[#64748B] dark:text-slate-400">
                      {isTa ? 'நிறுத்தப்பட்ட மண்டலம்' : 'Paused Safe Zone'}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-slate-400 shrink-0">
                    {pausedZonesCount}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded-full bg-[#0F172A] border border-white/80 flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <MapPin className="w-2 h-2 text-white" />
                </span>
                <span className="truncate">
                  {isTa ? 'தேர்ந்தெடுக்கப்பட்ட மண்டல மையம்' : 'Selected zone pin'}
                </span>
              </div>

              {hasPoiResults && (
                <div className="flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full bg-[#0284C7] border border-white shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {isTa ? 'அருகிலுள்ள இடங்கள் (POI)' : 'Nearby place pin'}
                  </span>
                </div>
              )}

              {hasActiveJourney && (
                <div className="flex items-center gap-2">
                  <span
                    className="w-3.5 h-1 rounded-full bg-[#2563EB] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {isTa ? 'பயணப் பாதை & இலக்கு' : 'Active journey route'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
