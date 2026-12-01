import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createAuthRouter } from './server/authRoutes.ts';
import { createAdminRouter } from './server/adminRoutes.ts';
import { createUserRouter } from './server/userRoutes.ts';
import { recordSystemError } from './server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type AssistantRole = 'safety_coach' | 'journey_guide' | 'emergency_planner';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface UserSafetyContext {
  groupName?: string;
  memberCount?: number;
  hasActiveJourney?: boolean;
  sharingEnabled?: boolean;
  safeZoneCount?: number;
}

const ROLE_DIRECTIVES: Record<AssistantRole, string> = {
  safety_coach:
    'Active Persona — Personal & Family Safety Coach: Focus on calm, step-by-step everyday safety preparedness, consent-first location sharing habits, family check-in agreements, and clear TrustSphere walkthroughs.',
  journey_guide:
    'Active Persona — Safe Journey & Zones Navigator: Focus on pre-trip route readiness, setting realistic expected arrival times, configuring Home/College/Office Safe Zone radius and arrival/departure notifications, and overdue check-in steps.',
  emergency_planner:
    'Active Persona — Family Emergency & SOS Planner: Focus on emergency contact organization, preparing concise SOS alert details, low-battery (<15%) communication backup plans, and helping family members respond calmly when alerts fire.',
};

function buildSystemInstruction(
  language: 'en' | 'ta',
  ctx?: UserSafetyContext,
  assistantRole: AssistantRole = 'safety_coach'
): string {
  const langDirective =
    language === 'ta'
      ? 'Respond in clear, natural, everyday Tamil (தமிழ்). You may keep TrustSphere UI labels (like "SOS", "Safe Zones", "Family", "Start Journey") in English or transliterated alongside Tamil for clarity.'
      : 'Respond in clear, warm, everyday English.';

  const contextSummary = ctx
    ? `Current user app state: Family Group="${ctx.groupName || 'None yet'}", Connected Members=${ctx.memberCount ?? 0}, Location Sharing=${ctx.sharingEnabled ? 'Active' : 'Off'}, Active Journey=${ctx.hasActiveJourney ? 'Yes' : 'No'}, Safe Zones=${ctx.safeZoneCount ?? 0}.`
    : '';

  return [
    'You are the TrustSphere AI Safety Assistant ("TrustSphere — Your Safety. Your Trust. Your Community.").',
    ROLE_DIRECTIVES[assistantRole],
    langDirective,
    'Your role is to give practical, calm, step-by-step guidance on personal and family safety preparedness and how to use TrustSphere features:',
    '- Live location sharing with explicit consent and duration timers (15m, 1h, 4h, or manual)',
    '- Creating/joining a Family Circle via invite code, QR code, or Gmail invitation',
    '- Safe Journey Tracker with expected arrival time, route preview, and safe arrival check-in',
    '- Geofenced Safe Zones (Home, College, School, Office, Hospital) for arrival/departure alerts',
    '- Emergency SOS button (press-and-hold or countdown) and trusted Emergency Contacts (including Google Contacts import & Gmail alerts)',
    'STRICT SAFETY & HONESTY BOUNDARIES:',
    '1. NEVER claim that AI can predict crime, guarantee physical protection, reliably detect real-world danger, or replace police, ambulance, or emergency services.',
    '2. If the user describes an immediate threat, medical emergency, or urgent danger, instruct them FIRST to tap the red SOS button in TrustSphere or call local emergency numbers immediately (e.g., 112 in India/EU, 911 in US/Canada, 100/108 in India) — never delay emergency action.',
    '3. Remind users clearly when relevant that GPS, battery, and internet availability affect location accuracy and notifications.',
    contextSummary,
  ]
    .filter(Boolean)
    .join('\n');
}

function isTransientCapacityError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

function formatFriendlyAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API access was denied. Please check your GEMINI_API_KEY permissions.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message:
        'The AI service is temporarily experiencing high demand. Please try again in a few moments — for urgent emergencies, use the red SOS button or call 112 / 911 directly.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI request rate limit reached temporarily. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: 'Unable to reach the AI Safety Assistant right now. Please try again shortly.',
  };
}

interface MapsGroundingReviewSnippet {
  uri?: string;
  text?: string;
}

interface MapsGroundingSource {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets?: MapsGroundingReviewSnippet[];
}

function extractMapsGroundingSources(response: unknown): MapsGroundingSource[] {
  const candidates = (response as { candidates?: Array<{ groundingMetadata?: { groundingChunks?: Array<Record<string, unknown>> } }> })?.candidates;
  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const results: MapsGroundingSource[] = [];

  for (const chunk of chunks) {
    const maps = chunk?.maps as
      | {
          uri?: unknown;
          title?: unknown;
          placeId?: unknown;
          placeAnswerSources?: {
            reviewSnippets?: Array<Record<string, unknown>>;
          };
        }
      | undefined;
    if (!maps || typeof maps.uri !== 'string' || !maps.uri.trim()) continue;
    const uri = maps.uri.trim();
    if (seen.has(uri)) continue;
    seen.add(uri);

    const rawSnippets = maps.placeAnswerSources?.reviewSnippets;
    const reviewSnippets: MapsGroundingReviewSnippet[] = [];
    if (Array.isArray(rawSnippets)) {
      for (const snip of rawSnippets.slice(0, 3)) {
        const sUri =
          typeof snip.googleMapsUri === 'string'
            ? snip.googleMapsUri
            : typeof snip.uri === 'string'
            ? snip.uri
            : undefined;
        const sText =
          typeof snip.content === 'string'
            ? snip.content
            : typeof snip.text === 'string'
            ? snip.text
            : typeof snip.snippet === 'string'
            ? snip.snippet
            : undefined;
        if (sUri || sText) {
          reviewSnippets.push({ uri: sUri, text: sText });
        }
      }
    }

    results.push({
      title: typeof maps.title === 'string' && maps.title.trim() ? maps.title.trim() : 'Google Maps Place',
      uri,
      placeId: typeof maps.placeId === 'string' ? maps.placeId : undefined,
      ...(reviewSnippets.length > 0 ? { reviewSnippets } : {}),
    });
  }

  return results;
}

function shouldUseMapsGrounding(message: string, requestedFlag?: boolean): boolean {
  if (requestedFlag === true) return true;
  if (requestedFlag === false) return false;
  const lower = message.toLowerCase();
  return /\b(near|nearby|closest|nearest|hospital|police|pharmacy|clinic|station|metro|bus|transit|safe haven|shelter|landmark|route|street|area|neighborhood|restaurant|cafe|atm|directions|map|around me)\b/.test(
    lower
  ) || /அருகிலுள்ள|மருத்துவமனை|காவல்|நிலையம்|மருந்தகம்|பஸ்|வழி/.test(message);
}

async function generateWithFallback(
  ai: GoogleGenAI,
  primaryModel: string,
  fallbackModel: string,
  buildParams: (model: string) => Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const attempts = [primaryModel, primaryModel, fallbackModel];
  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const model = attempts[i];
    try {
      const response = await ai.models.generateContent(buildParams(model));
      return { response, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (!isTransientCapacityError(err) || i === attempts.length - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw lastErr;
}

async function sendChatWithFallback(
  ai: GoogleGenAI,
  primaryModel: string,
  fallbackModel: string,
  history: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>,
  message: string,
  buildConfig: (model: string) => {
    systemInstruction: string;
    thinkingConfig: { thinkingLevel: ThinkingLevel };
  }
) {
  const attempts = [primaryModel, primaryModel, fallbackModel];
  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const model = attempts[i];
    try {
      const chat = ai.chats.create({
        model,
        history,
        config: buildConfig(model),
      });
      const response = await chat.sendMessage({ message });
      return { response, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (!isTransientCapacityError(err) || i === attempts.length - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw lastErr;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/auth', createAuthRouter());
  app.use('/api/admin', createAdminRouter());
  app.use('/api/user', createUserRouter());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'trustsphere-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/config/maps', (_req: Request, res: Response) => {
    const key =
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      '';
    const validKey = key && key !== 'MY_GOOGLE_MAPS_API_KEY' ? key : '';
    res.json({ apiKey: validKey });
  });

  app.post('/api/ai/assistant', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const {
        message,
        language = 'en',
        mode = 'standard',
        assistantRole = 'safety_coach',
        history = [],
        userContext,
        useMapsGrounding,
        userLocation,
      } = req.body as {
        message?: string;
        language?: 'en' | 'ta';
        mode?: 'standard' | 'fast';
        assistantRole?: AssistantRole;
        history?: ChatTurn[];
        userContext?: UserSafetyContext;
        useMapsGrounding?: boolean;
        userLocation?: { lat?: number; lng?: number } | null;
      };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const safeLang: 'en' | 'ta' = language === 'ta' ? 'ta' : 'en';
      const safeRole: AssistantRole =
        assistantRole === 'journey_guide' || assistantRole === 'emergency_planner'
          ? assistantRole
          : 'safety_coach';
      const mapsGroundingEnabled = shouldUseMapsGrounding(message, useMapsGrounding);
      const isFast = mode === 'fast' && !mapsGroundingEnabled;
      const primaryModel = isFast ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
      const fallbackModel = isFast ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';

      // Normalize chat history so turns start with 'user' and alternate cleanly
      const rawTurns = Array.isArray(history)
        ? history
            .slice(-16)
            .filter(
              (turn) =>
                turn &&
                (turn.role === 'user' || turn.role === 'assistant') &&
                typeof turn.content === 'string' &&
                turn.content.trim().length > 0
            )
            .map((turn) => ({
              role: (turn.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
              parts: [{ text: turn.content.slice(0, 4000) }],
            }))
        : [];

      const sanitizedHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      for (const turn of rawTurns) {
        if (sanitizedHistory.length === 0 && turn.role !== 'user') {
          continue;
        }
        const prev = sanitizedHistory[sanitizedHistory.length - 1];
        if (prev && prev.role === turn.role) {
          prev.parts[0].text = `${prev.parts[0].text}\n${turn.parts[0].text}`.slice(0, 4000);
        } else {
          sanitizedHistory.push(turn);
        }
      }

      const hasValidLatLng =
        userLocation &&
        typeof userLocation.lat === 'number' &&
        Number.isFinite(userLocation.lat) &&
        typeof userLocation.lng === 'number' &&
        Number.isFinite(userLocation.lng);

      if (mapsGroundingEnabled) {
        const contents = [
          ...sanitizedHistory,
          { role: 'user' as const, parts: [{ text: message.trim().slice(0, 4000) }] },
        ];
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction:
              buildSystemInstruction(safeLang, userContext, safeRole) +
              '\nWhen answering local place, hospital, police, transit, or area questions, use Google Maps grounding data strictly and cite real places clearly without inventing addresses or opening hours.',
            tools: [{ googleMaps: {} }],
            ...(hasValidLatLng
              ? {
                  toolConfig: {
                    retrievalConfig: {
                      latLng: {
                        latitude: userLocation!.lat!,
                        longitude: userLocation!.lng!,
                      },
                    },
                  },
                }
              : {}),
          },
        });

        const reply = (response.text ?? '').trim();
        if (!reply) {
          res.status(502).json({ error: 'Received an empty response from Gemini.' });
          return;
        }
        const groundingSources = extractMapsGroundingSources(response);

        res.json({
          reply,
          modelUsed: 'gemini-4-hydrogen',
          language: safeLang,
          assistantRole: safeRole,
          mapsGroundingUsed: true,
          groundingSources,
        });
        return;
      }

      const { response, modelUsed } = await sendChatWithFallback(
        ai,
        primaryModel,
        fallbackModel,
        sanitizedHistory,
        message.trim().slice(0, 4000),
        (model) => ({
          systemInstruction: buildSystemInstruction(safeLang, userContext, safeRole),
          thinkingConfig: {
            thinkingLevel: model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
        })
      );

      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({ error: 'Received an empty response from Gemini.' });
        return;
      }

      res.json({
        reply,
        modelUsed,
        language: safeLang,
        assistantRole: safeRole,
        mapsGroundingUsed: false,
        groundingSources: [],
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to generate AI safety guidance.';
      console.error('Gemini assistant error:', errorMessage);
      const formatted = formatFriendlyAiError(err);
      recordSystemError({
        route: '/api/ai/assistant',
        statusCode: formatted.status,
        message: formatted.message,
      });
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/maps-grounding', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const {
        query,
        language = 'en',
        lat,
        lng,
      } = req.body as {
        query?: string;
        language?: 'en' | 'ta';
        lat?: number;
        lng?: number;
      };

      if (!query || typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Location safety query is required.' });
        return;
      }

      const safeLang: 'en' | 'ta' = language === 'ta' ? 'ta' : 'en';
      const hasCoords =
        typeof lat === 'number' &&
        Number.isFinite(lat) &&
        typeof lng === 'number' &&
        Number.isFinite(lng);

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: query.trim().slice(0, 1500),
        config: {
          systemInstruction:
            buildSystemInstruction(safeLang, undefined, 'journey_guide') +
            '\nProvide concise, well-structured Google Maps grounded local safety & place guidance near the given coordinates. Never fabricate places, phone numbers, or hours.',
          tools: [{ googleMaps: {} }],
          ...(hasCoords
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: {
                      latitude: lat!,
                      longitude: lng!,
                    },
                  },
                },
              }
            : {}),
        },
      });

      const reply = (response.text ?? '').trim();
      const groundingSources = extractMapsGroundingSources(response);

      if (!reply && groundingSources.length === 0) {
        res.status(502).json({ error: 'No grounded Maps information was returned.' });
        return;
      }

      res.json({
        reply,
        modelUsed: 'gemini-4-hydrogen',
        groundingSources,
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to run Google Maps grounding.';
      console.error('Gemini maps-grounding error:', errorMessage);
      const formatted = formatFriendlyAiError(err);
      recordSystemError({
        route: '/api/ai/maps-grounding',
        statusCode: formatted.status,
        message: formatted.message,
      });
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/safety-checklist', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const {
        destination = '',
        notes = '',
        language = 'en',
      } = req.body as {
        destination?: string;
        notes?: string;
        language?: 'en' | 'ta';
      };

      const safeLang: 'en' | 'ta' = language === 'ta' ? 'ta' : 'en';
      const prompt =
        safeLang === 'ta'
          ? `பயண இலக்கு: "${destination}". குறிப்புகள்: "${notes}". பாதுகாப்பான பயணத்திற்கு 4 சுருக்கமான, நடைமுறைச் சரிபார்ப்புப் பட்டியல் (checklist) புள்ளிகளையும் ஒரு பாதுகாப்பு நினைவூட்டலையும் தமிழில் உருவாக்கவும்.`
          : `Destination: "${destination}". Journey notes: "${notes}". Generate 4 practical, concise pre-journey safety checklist items and one helpful reminder in English. Never claim AI guarantees physical safety.`;

      const { response, modelUsed } = await generateWithFallback(
        ai,
        'gemini-3.1-flash-lite',
        'gemini-4-hydrogen',
        (model) => ({
          model,
          contents: prompt,
          config: {
            systemInstruction: buildSystemInstruction(safeLang),
            thinkingConfig: {
              thinkingLevel: model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
            },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                checklist: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '4 concise practical pre-journey safety checklist items.',
                },
                reminder: {
                  type: Type.STRING,
                  description: 'One short responsible safety reminder.',
                },
              },
              required: ['checklist', 'reminder'],
            },
          },
        })
      );

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json({
        checklist: Array.isArray(parsed.checklist) ? parsed.checklist.slice(0, 5) : [],
        reminder: typeof parsed.reminder === 'string' ? parsed.reminder : '',
        modelUsed,
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to generate journey checklist.';
      console.error('Gemini checklist error:', errorMessage);
      const formatted = formatFriendlyAiError(err);
      recordSystemError({
        route: '/api/ai/safety-checklist',
        statusCode: formatted.status,
        message: formatted.message,
      });
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TrustSphere server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
