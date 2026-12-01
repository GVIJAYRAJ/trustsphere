import type { GmailMessagePreview, GoogleContactCandidate } from '../types/safecircle';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function fetchGoogleContacts(
  accessToken: string
): Promise<GoogleContactCandidate[]> {
  const url =
    'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,photos&pageSize=60&sortOrder=FIRST_NAME_ASCENDING';

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Contacts error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const connections = Array.isArray(data.connections) ? data.connections : [];

  return connections
    .map((person: any): GoogleContactCandidate | null => {
      const name = person.names?.[0]?.displayName?.trim() || '';
      const email = person.emailAddresses?.[0]?.value?.trim() || '';
      const phone = person.phoneNumbers?.[0]?.value?.trim() || '';
      const photoURL = person.photos?.[0]?.url || undefined;
      if (!name && !email && !phone) return null;
      return {
        resourceName: person.resourceName || `${name}-${email}`,
        name: name || email || phone,
        email,
        phone,
        photoURL,
      };
    })
    .filter((item: GoogleContactCandidate | null): item is GoogleContactCandidate => item !== null);
}

export async function sendGmailMessage(
  accessToken: string,
  params: {
    to: string[];
    subject: string;
    bodyText: string;
  }
): Promise<{ messageId: string }> {
  const recipients = params.to.map((e) => e.trim()).filter(Boolean);
  if (recipients.length === 0) {
    throw new Error('At least one valid recipient email address is required.');
  }

  const mime = [
    `To: ${recipients.join(', ')}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(params.subject)))}?=`,
    '',
    params.bodyText,
  ].join('\r\n');

  const raw = toBase64Url(mime);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail send failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  return { messageId: data.id || '' };
}

export async function fetchRecentSafeCircleEmails(
  accessToken: string
): Promise<GmailMessagePreview[]> {
  const listUrl =
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=6&q=' +
    encodeURIComponent('TrustSphere OR SafeCircle');
  const listRes = await fetch(listUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Gmail read failed (${listRes.status}): ${errText}`);
  }

  const listData = await listRes.json();
  const messages = Array.isArray(listData.messages) ? listData.messages : [];

  const details = await Promise.all(
    messages.slice(0, 6).map(async (m: { id: string; threadId: string }) => {
      const detailRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!detailRes.ok) return null;
      const detail = await detailRes.json();
      const headers: Array<{ name: string; value: string }> =
        detail.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

      return {
        id: detail.id,
        threadId: detail.threadId,
        subject: getHeader('Subject') || '(No Subject)',
        from: getHeader('From'),
        to: getHeader('To'),
        date: getHeader('Date'),
        snippet: detail.snippet || '',
      } as GmailMessagePreview;
    })
  );

  return details.filter((d): d is GmailMessagePreview => d !== null);
}
