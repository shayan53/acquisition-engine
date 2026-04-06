import { env } from '../config/env.js';
import { runAnthropicPrompt } from './anthropic.js';

export type LeadEnrichmentResult = {
  instagramUrl: string;
  tiktokUrl: string;
  facebookUrl: string;
  linkedinUrl: string;
  socialsScraped: boolean;
  enrichmentStatus: 'pending' | 'partial' | 'complete';
  ownerName?: string;
  ownerTitle?: string;
  ownerEmail?: string;
  contactConfidence?: 'low' | 'medium' | 'high';
  websiteTitle?: string;
  pageSummary?: string;
};

type DecisionMakerGuess = {
  ownerName?: string;
  ownerTitle?: string;
  ownerEmail?: string;
  confidence?: 'low' | 'medium' | 'high';
};

function extractFromHtml(html: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }
  return '';
}

function normalizeSocialUrl(value: string, platform: 'instagram' | 'tiktok' | 'facebook' | 'linkedin') {
  if (!value) return '';
  if (value.startsWith('http')) return value;

  if (platform === 'instagram') return `https://instagram.com/${value}`;
  if (platform === 'tiktok') return `https://tiktok.com/@${value}`;
  if (platform === 'facebook') return `https://facebook.com/${value}`;
  return `https://linkedin.com/company/${value}`;
}

function stripHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function unique<T>(items: T[]) {
  return Array.from(new Set(items));
}

function extractEmails(html: string) {
  const raw = html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
  return unique(raw.map((email) => email.toLowerCase()));
}

function chooseBestEmail(emails: string[]) {
  if (emails.length === 0) return '';

  const genericPrefixes = ['info', 'hello', 'support', 'contact', 'admin', 'office', 'team', 'sales'];
  const sorted = [...emails].sort((a, b) => {
    const aPrefix = a.split('@')[0] || '';
    const bPrefix = b.split('@')[0] || '';
    const aGeneric = genericPrefixes.some((prefix) => aPrefix.startsWith(prefix));
    const bGeneric = genericPrefixes.some((prefix) => bPrefix.startsWith(prefix));
    if (aGeneric === bGeneric) return a.localeCompare(b);
    return aGeneric ? 1 : -1;
  });

  return sorted[0] || '';
}

function parseJsonObject(text: string) {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function inferDecisionMaker(input: {
  company: string;
  website: string;
  pageText: string;
  pageTitle: string;
  emailCandidates: string[];
  currentOwnerName?: string;
  currentOwnerTitle?: string;
  currentOwnerEmail?: string;
}) {
  if (!env.anthropicApiKey) {
    return null;
  }

  const prompt = `You are helping Clarity Capital Consulting enrich a lead record.

Company: ${input.company}
Website: ${input.website}
Existing owner name: ${input.currentOwnerName || 'unknown'}
Existing owner title: ${input.currentOwnerTitle || 'unknown'}
Existing owner email: ${input.currentOwnerEmail || 'unknown'}
Page title: ${input.pageTitle || 'unknown'}
Email candidates found on site: ${input.emailCandidates.join(', ') || 'none'}

Website text excerpt:
${input.pageText.slice(0, 3500)}

Task:
- Infer the most likely real owner, founder, operator, or decision maker name if the site text supports it
- Infer the most likely title
- Pick the best email candidate if one looks like a decision-maker email
- If the evidence is weak, keep the answer conservative

Return ONLY valid JSON in this format:
{
  "ownerName": "string",
  "ownerTitle": "string",
  "ownerEmail": "string",
  "confidence": "low|medium|high"
}`;

  const text = await runAnthropicPrompt(prompt, 600);
  const parsed = parseJsonObject(text);
  if (!parsed) return null;

  return {
    ownerName: parsed.ownerName ? String(parsed.ownerName) : undefined,
    ownerTitle: parsed.ownerTitle ? String(parsed.ownerTitle) : undefined,
    ownerEmail: parsed.ownerEmail ? String(parsed.ownerEmail).toLowerCase() : undefined,
    confidence: parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
      ? parsed.confidence
      : undefined,
  } satisfies DecisionMakerGuess;
}

export async function enrichLeadFromWebsite(input: {
  company: string;
  website: string;
  currentOwnerName?: string;
  currentOwnerTitle?: string;
  currentOwnerEmail?: string;
}): Promise<LeadEnrichmentResult> {
  if (!input.website || input.website === 'Not listed') {
    return {
      instagramUrl: '',
      tiktokUrl: '',
      facebookUrl: '',
      linkedinUrl: '',
      socialsScraped: false,
      enrichmentStatus: 'pending',
    };
  }

  const response = await fetch(input.website, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; ClarityAcquisitionBot/1.0)',
    },
  });

  if (!response.ok) {
    throw new Error(`Could not load website (${response.status}).`);
  }

  const html = await response.text();
  const pageText = stripHtml(html);
  const pageTitle = extractFromHtml(html, [/<title>([^<]+)<\/title>/i]);

  const instagram = extractFromHtml(html, [
    /href="(https?:\/\/(?:www\.)?instagram\.com\/[^"]+)"/i,
    /instagram\.com\/([A-Za-z0-9_.]+)/i,
  ]);
  const tiktok = extractFromHtml(html, [
    /href="(https?:\/\/(?:www\.)?tiktok\.com\/[^"]+)"/i,
    /tiktok\.com\/@([A-Za-z0-9_.]+)/i,
  ]);
  const facebook = extractFromHtml(html, [
    /href="(https?:\/\/(?:www\.)?facebook\.com\/[^"]+)"/i,
    /facebook\.com\/([A-Za-z0-9_.]+)/i,
  ]);
  const linkedin = extractFromHtml(html, [
    /href="(https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[^"]+)"/i,
    /linkedin\.com\/(?:company|in)\/([A-Za-z0-9_-]+)/i,
  ]);

  const instagramUrl = normalizeSocialUrl(instagram, 'instagram');
  const tiktokUrl = normalizeSocialUrl(tiktok, 'tiktok');
  const facebookUrl = normalizeSocialUrl(facebook, 'facebook');
  const linkedinUrl = normalizeSocialUrl(linkedin, 'linkedin');
  const emails = extractEmails(html);
  const bestEmail = chooseBestEmail(emails);

  const inferred = await inferDecisionMaker({
    company: input.company,
    website: input.website,
    pageText,
    pageTitle,
    emailCandidates: emails.slice(0, 8),
    currentOwnerName: input.currentOwnerName,
    currentOwnerTitle: input.currentOwnerTitle,
    currentOwnerEmail: input.currentOwnerEmail,
  }).catch(() => null);

  const ownerName = inferred?.ownerName && inferred.ownerName !== 'Owner / Operator'
    ? inferred.ownerName
    : input.currentOwnerName;
  const ownerTitle = inferred?.ownerTitle || input.currentOwnerTitle;
  const ownerEmail = inferred?.ownerEmail || bestEmail || input.currentOwnerEmail;

  const foundAny = Boolean(instagramUrl || tiktokUrl || facebookUrl || linkedinUrl || ownerEmail || ownerName);

  return {
    instagramUrl,
    tiktokUrl,
    facebookUrl,
    linkedinUrl,
    socialsScraped: Boolean(instagramUrl || tiktokUrl || facebookUrl || linkedinUrl),
    enrichmentStatus: foundAny ? 'complete' : 'partial',
    ownerName: ownerName && ownerName !== 'Owner / Operator' ? ownerName : undefined,
    ownerTitle,
    ownerEmail,
    contactConfidence: inferred?.confidence || (bestEmail ? 'medium' : 'low'),
    websiteTitle: pageTitle || undefined,
    pageSummary: pageText.slice(0, 280) || undefined,
  };
}
