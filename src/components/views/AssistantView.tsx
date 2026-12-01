import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Compass,
  ExternalLink,
  Languages,
  MapPin,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  AiConversationMessage,
  FamilyGroup,
  FamilyMember,
  Journey,
  LanguageCode,
  MapsGroundingSource,
  SafeZone,
  UserProfile,
} from '../../types/safecircle';
import { clearAiConversation, saveAiMessage } from '../../lib/firestoreService';

interface AssistantViewProps {
  profile: UserProfile;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  activeGroup: FamilyGroup | null;
  members: FamilyMember[];
  myMember: FamilyMember | null;
  activeJourney: Journey | null;
  safeZones: SafeZone[];
  messages: AiConversationMessage[];
  currentCoords?: { lat: number; lng: number } | null;
}

type AssistantRole = 'safety_coach' | 'journey_guide' | 'emergency_planner';
type MapsGroundingMode = 'auto' | 'on' | 'off';

const ROLE_OPTIONS: Array<{
  id: AssistantRole;
  labelEn: string;
  labelTa: string;
  hintEn: string;
  hintTa: string;
}> = [
  {
    id: 'safety_coach',
    labelEn: 'Safety Coach',
    labelTa: 'பாதுகாப்பு வழிகாட்டி',
    hintEn: 'Everyday personal & family preparedness',
    hintTa: 'அன்றாட குடும்ப பாதுகாப்பு ஏற்பாடுகள்',
  },
  {
    id: 'journey_guide',
    labelEn: 'Journey & Zones',
    labelTa: 'பயணம் & மண்டலங்கள்',
    hintEn: 'Safe Journeys, arrival timers & Safe Zones',
    hintTa: 'பயண நேர கண்காணிப்பு & Safe Zones',
  },
  {
    id: 'emergency_planner',
    labelEn: 'SOS Planner',
    labelTa: 'SOS திட்டமிடல்',
    hintEn: 'SOS drills, contacts & low-battery plans',
    hintTa: 'அவசர SOS, தொடர்புகள் & பேட்டரி திட்டம்',
  },
];

const STARTER_PROMPTS: Record<LanguageCode, string[]> = {
  en: [
    'Find 24/7 hospitals and police stations near my current location.',
    'What well-lit public transit hubs or safe places are nearby right now?',
    'What should I do before traveling alone late at night?',
    'How do Safe Zones work when I reach college or home?',
  ],
  ta: [
    'என் தற்போதைய இடத்திற்கு அருகிலுள்ள மருத்துவமனைகள் மற்றும் காவல் நிலையங்களைக் காட்டு.',
    'அருகிலுள்ள பாதுகாப்பான பேருந்து / ரயில் நிலையங்கள் எவை?',
    'இரவில் தனியாகப் பயணம் செய்யும் முன் நான் என்ன பாதுகாப்பு ஏற்பாடுகள் செய்ய வேண்டும்?',
    'கல்லூரி அல்லது வீட்டிற்குச் செல்லும்போது Safe Zones எப்படி வேலை செய்யும்?',
  ],
};

function getGroundingStorageKey(uid: string): string {
  return `trustsphere_ai_maps_sources_${uid}`;
}

function loadStoredGroundingSources(uid: string): Record<string, MapsGroundingSource[]> {
  try {
    const raw = localStorage.getItem(getGroundingStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, MapsGroundingSource[]>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function saveStoredGroundingSources(
  uid: string,
  map: Record<string, MapsGroundingSource[]>
): void {
  try {
    const keys = Object.keys(map);
    const trimmed =
      keys.length > 60
        ? Object.fromEntries(keys.slice(-60).map((k) => [k, map[k]]))
        : map;
    localStorage.setItem(getGroundingStorageKey(uid), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  profile,
  language,
  onLanguageChange,
  activeGroup,
  members,
  myMember,
  activeJourney,
  safeZones,
  messages,
  currentCoords = null,
}) => {
  const isTa = language === 'ta';
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'standard' | 'fast'>('standard');
  const [assistantRole, setAssistantRole] = useState<AssistantRole>('safety_coach');
  const [mapsGroundingMode, setMapsGroundingMode] = useState<MapsGroundingMode>('auto');
  const [groundingByMsgId, setGroundingByMsgId] = useState<Record<string, MapsGroundingSource[]>>(
    () => loadStoredGroundingSources(profile.uid)
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [readAloud, setReadAloud] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    setGroundingByMsgId(loadStoredGroundingSources(profile.uid));
  }, [profile.uid]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // Ignore cleanup errors
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakReply = (text: string, lang: LanguageCode) => {
    if (!readAloud || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'ta' ? 'ta-IN' : 'en-IN';
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
  };

  const handleToggleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError(
        isTa
          ? 'இந்த உலாவியில் குரல் உள்ளீடு (Speech Recognition) ஆதரிக்கப்படவில்லை.'
          : 'Voice input is not supported in this browser.'
      );
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }

    setError(null);
    const recognition = new SpeechRec();
    recognition.lang = language === 'ta' ? 'ta-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setInput((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()));
      }
      setListening(false);
    };
    recognition.onerror = () => {
      setListening(false);
      setError(
        isTa
          ? 'மைக்ரோஃபோன் அனுமதி அல்லது குரல் பதிவில் பிழை.'
          : 'Could not capture voice input. Check microphone permissions.'
      );
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const handleClearThread = async () => {
    await clearAiConversation(messages);
    setGroundingByMsgId({});
    try {
      localStorage.removeItem(getGroundingStorageKey(profile.uid));
    } catch {
      // Ignore storage cleanup errors
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;

    setSending(true);
    setError(null);
    if (!promptOverride) {
      setInput('');
    }

    try {
      await saveAiMessage({
        userId: profile.uid,
        role: 'user',
        content: text,
        language,
        modelUsed: mode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen',
      });

      const historyPayload = messages.slice(-14).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const useMapsGrounding =
        mapsGroundingMode === 'on'
          ? true
          : mapsGroundingMode === 'off'
          ? false
          : undefined;

      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          language,
          mode,
          assistantRole,
          useMapsGrounding,
          userLocation: currentCoords
            ? { lat: currentCoords.lat, lng: currentCoords.lng }
            : null,
          history: historyPayload,
          userContext: {
            groupName: activeGroup?.groupName,
            memberCount: members.length,
            hasActiveJourney: Boolean(activeJourney),
            sharingEnabled: Boolean(myMember?.sharingEnabled),
            safeZoneCount: safeZones.filter((z) => z.isEnabled).length,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI Assistant could not respond right now.');
      }

      const savedId = await saveAiMessage({
        userId: profile.uid,
        role: 'assistant',
        content: data.reply,
        language,
        modelUsed: data.modelUsed || 'gemini-4-hydrogen',
      });

      if (Array.isArray(data.groundingSources) && data.groundingSources.length > 0 && savedId) {
        setGroundingByMsgId((prev) => {
          const next = {
            ...prev,
            [savedId]: data.groundingSources as MapsGroundingSource[],
          };
          saveStoredGroundingSources(profile.uid, next);
          return next;
        });
      }

      speakReply(data.reply, language);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to reach TrustSphere AI Assistant.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">
            {isTa ? 'TrustSphere AI பாதுகாப்பு உதவியாளர்' : 'TrustSphere AI Safety Assistant'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            {isTa
              ? 'தமிழ் & ஆங்கில வழிகாட்டுதல் + நேரடி Google Maps இடத் தகவல்கள்.'
              : 'Bilingual Tamil & English safety guidance grounded with live Google Maps place data.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] p-1">
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                language === 'en'
                  ? 'ts-btn-primary text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              English
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('ta')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                language === 'ta'
                  ? 'ts-btn-primary text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              தமிழ்
            </button>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] p-1">
            <button
              type="button"
              onClick={() => setMode('standard')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                mode === 'standard'
                  ? 'bg-slate-900 dark:bg-sky-950/90 dark:text-sky-300 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              Guided
            </button>
            <button
              type="button"
              onClick={() => setMode('fast')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                mode === 'fast'
                  ? 'bg-slate-900 dark:bg-sky-950/90 dark:text-sky-300 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Zap className="w-3 h-3" />
              Fast Triage
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              setMapsGroundingMode((prev) =>
                prev === 'auto' ? 'on' : prev === 'on' ? 'off' : 'auto'
              )
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
              mapsGroundingMode === 'on'
                ? 'border-[#0EA5E9] bg-[#EFF6FF] dark:bg-sky-950/60 text-[#2563EB] dark:text-[#38BDF8]'
                : mapsGroundingMode === 'auto'
                ? 'border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-[#0EA5E9]'
                : 'border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-slate-500'
            }`}
            title="Toggle Google Maps grounding data for location-aware answers"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {mapsGroundingMode === 'on'
                ? isTa
                  ? 'Maps தரவு: எப்போதும்'
                  : 'Maps Data: On'
                : mapsGroundingMode === 'auto'
                ? isTa
                  ? 'Maps தரவு: தானியங்கி'
                  : 'Maps Data: Auto'
                : isTa
                ? 'Maps தரவு: நிறுத்தம்'
                : 'Maps Data: Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setReadAloud((prev) => !prev)}
            className="p-2 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-sky-950/40 cursor-pointer"
            aria-label={readAloud ? 'Disable read aloud' : 'Enable read aloud'}
            title={readAloud ? 'Voice Read-Aloud On' : 'Voice Read-Aloud Off'}
          >
            {readAloud ? <Volume2 className="w-4 h-4 text-[#0EA5E9]" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearThread()}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#DC2626] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Honest AI safety notice */}
      <div className="rounded-xl bg-blue-50 dark:bg-sky-950/40 border border-blue-200 dark:border-sky-800/60 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldAlert className="w-4 h-4 text-[#0EA5E9] shrink-0" />
          <span>
            {isTa
              ? 'அவசர ஆபத்து ஏற்பட்டால் AI உரையாடலுக்காகக் காத்திருக்காமல் உடனடியாக SOS பொத்தானையோ 112 / 100 எண்ணையோ பயன்படுத்தவும்.'
              : 'In an active emergency, never wait for AI replies — use the red SOS button or call local emergency services (112 / 911) immediately.'}
          </span>
        </div>
        {currentCoords && (
          <span className="text-[11px] font-mono text-[#0EA5E9] shrink-0">
            {isTa ? 'GPS இணைக்கப்பட்டது' : 'GPS Ready for Maps Grounding'}
          </span>
        )}
      </div>

      {/* Role Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {ROLE_OPTIONS.map((roleOpt) => {
          const active = assistantRole === roleOpt.id;
          const icon =
            roleOpt.id === 'safety_coach' ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : roleOpt.id === 'journey_guide' ? (
              <Compass className="w-4 h-4 shrink-0" />
            ) : (
              <Siren className="w-4 h-4 shrink-0" />
            );
          return (
            <button
              key={roleOpt.id}
              type="button"
              onClick={() => setAssistantRole(roleOpt.id)}
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[#0EA5E9] bg-[#DBEAFE]/50 dark:bg-sky-950/60 text-[#0F172A] dark:text-white'
                  : 'border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-sky-700/60'
              }`}
            >
              <span className={active ? 'text-[#0EA5E9] mt-0.5' : 'text-slate-400 mt-0.5'}>
                {icon}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold">
                  {isTa ? roleOpt.labelTa : roleOpt.labelEn}
                </span>
                <span className="block text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                  {isTa ? roleOpt.hintTa : roleOpt.hintEn}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Chat Thread */}
      <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl flex flex-col h-[460px] sm:h-[540px]">
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-[#38BDF8] flex items-center justify-center">
                <Bot className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold">
                  {isTa ? 'பாதுகாப்பு வழிகாட்டியைத் தொடங்குங்கள்' : 'Ask TrustSphere Safety Assistant'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  {isTa
                    ? 'அருகிலுள்ள பாதுகாப்பான இடங்கள் (Google Maps), பயணத் திட்டமிடல், அல்லது அவசர நடவடிக்கைகள் குறித்து கேளுங்கள்.'
                    : 'Ask for nearby hospitals & police stations via Google Maps data, journey safety checklists, or Safe Zone setup help.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
                {STARTER_PROMPTS[language].map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    className="p-3 rounded-xl border border-slate-200 dark:border-sky-900/50 hover:border-[#0EA5E9] hover:bg-blue-50/40 dark:hover:bg-sky-950/40 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const sources = m.role === 'assistant' ? groundingByMsgId[m.id] || [] : [];
              return (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'ts-btn-primary text-white'
                        : 'bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/50 text-[#0F172A] dark:text-slate-100'
                    }`}
                  >
                    <p>{m.content}</p>

                    {sources.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-sky-900/60 space-y-2 whitespace-normal">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] dark:text-[#38BDF8] flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>
                            {isTa
                              ? 'சரிபார்க்கப்பட்ட Google Maps இடங்கள்'
                              : 'Verified Google Maps Places & Sources'}
                          </span>
                        </p>
                        <div className="space-y-1.5">
                          {sources.map((src, idx) => (
                            <div
                              key={`${src.uri}-${idx}`}
                              className="rounded-xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 p-2.5 space-y-1"
                            >
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#38BDF8] hover:underline"
                              >
                                <span>{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              {src.reviewSnippets && src.reviewSnippets.length > 0 && (
                                <div className="space-y-1 pl-2 border-l-2 border-[#0EA5E9]/40">
                                  {src.reviewSnippets.map((snip, sIdx) => (
                                    <p
                                      key={sIdx}
                                      className="text-[11px] text-[#64748B] dark:text-slate-400 leading-snug"
                                    >
                                      {snip.text && <span>“{snip.text}” </span>}
                                      {snip.uri && (
                                        <a
                                          href={snip.uri}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[#0EA5E9] hover:underline font-medium"
                                        >
                                          Review on Maps
                                        </a>
                                      )}
                                    </p>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <p
                      className={`mt-1.5 text-[10px] ${
                        m.role === 'user' ? 'text-blue-100' : 'text-[#64748B] dark:text-slate-400'
                      }`}
                    >
                      {m.role === 'user' ? 'You' : `TrustSphere AI (${m.modelUsed})`}
                    </p>
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-3 bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/50 text-xs text-[#64748B] dark:text-slate-300">
                {isTa ? 'பதில் தயாராகிறது...' : 'Preparing safety guidance...'}
              </div>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {error && (
          <div className="mx-5 mb-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] dark:text-red-300">
            {error}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 sm:p-4 border-t border-slate-100 dark:border-sky-900/40 flex items-center gap-2 sm:gap-2.5"
        >
          <button
            type="button"
            onClick={handleToggleVoiceInput}
            className={`p-3 rounded-xl border transition-colors cursor-pointer shrink-0 ${
              listening
                ? 'bg-[#DC2626] border-[#DC2626] text-white'
                : 'border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-sky-950/40'
            }`}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            title={isTa ? 'குரல் உள்ளீடு' : 'Voice Input'}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isTa
                ? 'தமிழ் அல்லது ஆங்கிலத்தில் கேள்வியை உள்ளிடவும்...'
                : 'Ask about nearby safe havens, Safe Zones, or SOS...'
            }
            className="min-w-0 flex-1 px-3.5 sm:px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
          />

          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-sm font-semibold disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">{isTa ? 'அனுப்பு' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
