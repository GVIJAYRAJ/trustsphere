import type { LanguageCode } from '../types/safecircle';

export const UI_COPY: Record<
  LanguageCode,
  {
    tagline: string;
    nav: {
      dashboard: string;
      family: string;
      map: string;
      scene3d: string;
      journeys: string;
      community: string;
      sos: string;
      assistant: string;
      notifications: string;
      profile: string;
    };
    quickActions: {
      startJourney: string;
      familyMap: string;
      open3dTwin: string;
      reportIssue: string;
      triggerSos: string;
      askAssistant: string;
    };
    disclosures: {
      technicalLimits: string;
      sosDisclaimer: string;
    };
  }
> = {
  en: {
    tagline: 'Your Safety. Your Trust. Your Community.',
    nav: {
      dashboard: 'Home',
      family: 'Family',
      map: 'Live Map',
      scene3d: '3D Safety Twin',
      journeys: 'Journeys',
      community: 'Community',
      sos: 'SOS',
      assistant: 'Assistant',
      notifications: 'Alerts',
      profile: 'Profile',
    },
    quickActions: {
      startJourney: 'Start Journey',
      familyMap: 'Family Map',
      open3dTwin: '3D Safety Twin',
      reportIssue: 'Report Issue',
      triggerSos: 'Emergency SOS',
      askAssistant: 'AI Assistant',
    },
    disclosures: {
      technicalLimits:
        'Technical disclosure: Location accuracy, live updates, and notifications depend on device GPS signal, browser permissions, battery state, and active internet connectivity.',
      sosDisclaimer:
        'TrustSphere notifies your trusted family circle and emergency contacts. It does not automatically dispatch police, ambulance, or emergency services — call 112 / 911 / 100 directly in life-threatening emergencies.',
    },
  },
  ta: {
    tagline: 'உங்கள் பாதுகாப்பு. உங்கள் நம்பிக்கை. உங்கள் சமூகம்.',
    nav: {
      dashboard: 'முகப்பு',
      family: 'குடும்பம்',
      map: 'நேரடி வரைபடம்',
      scene3d: '3D பாதுகாப்பு',
      journeys: 'பயணங்கள்',
      community: 'சமூகம்',
      sos: 'SOS அவசரம்',
      assistant: 'AI உதவியாளர்',
      notifications: 'அறிவிப்புகள்',
      profile: 'சுயவிவரம்',
    },
    quickActions: {
      startJourney: 'பயணம் தொடங்கு',
      familyMap: 'குடும்ப வரைபடம்',
      open3dTwin: '3D பாதுகாப்பு',
      reportIssue: 'புகார் அளி',
      triggerSos: 'அவசர SOS',
      askAssistant: 'AI உதவியாளர்',
    },
    disclosures: {
      technicalLimits:
        'தொழில்நுட்ப அறிவிப்பு: இருப்பிடத் துல்லியம், நேரடி புதுப்பிப்புகள் மற்றும் அறிவிப்புகள் சாதன GPS, உலாவி அனுமதிகள், பேட்டரி நிலை மற்றும் இணைய இணைப்பைப் பொறுத்தது.',
      sosDisclaimer:
        'TrustSphere உங்கள் நம்பகமான குடும்பத்தினருக்கும் அவசர தொடர்புகளுக்கும் மட்டுமே தகவல் அனுப்பும். இது காவல்துறை அல்லது ஆம்புலன்ஸை தானாக அனுப்பாது — உயிருக்கு ஆபத்தான நிலையில் 112 / 100 / 108 என்ற எண்ணை நேரடியாக அழைக்கவும்.',
    },
  },
};
