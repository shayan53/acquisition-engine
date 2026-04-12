import { env } from '../config/env.js';
import { runAnthropicPrompt } from './anthropic.js';

export type SocialSignalPlatform = 'instagram' | 'facebook' | 'tiktok';

export type SocialSignal = {
  platform: SocialSignalPlatform;
  label: string;
  summary: string;
  evidence: string;
  severity: 'low' | 'medium' | 'high';
  confidence: number;
};

export type SocialSignalsSnapshot = {
  score: number;
  summary: string;
  bestPlatform: SocialSignalPlatform | 'none';
  signals: SocialSignal[];
  recommendedAngle: string;
  generatedAt: string;
};

type SocialEvidence = {
  platform: SocialSignalPlatform;
  url: string;
  title: string;
  textExcerpt: string;
  postMentions: number;
  ctaMentions: number;
  promoMentions: number;
  commentMentions: number;
  followerMentions: number;
  bookingMentions: number;
  loaded: boolean;
};

function stripHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extract(html: string, pattern: RegExp) {
  return html.match(pattern)?.[1]?.trim() || '';
}

function bounded(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

async function fetchSocialEvidence(platform: SocialSignalPlatform, url: string): Promise<SocialEvidence> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ClarityAcquisitionBot/1.0)',
      },
    });

    if (!response.ok) {
      throw new Error(`Social page returned ${response.status}`);
    }

    const html = await response.text();
    const text = stripHtml(html);

    return {
      platform,
      url,
      title: extract(html, /<title>([^<]+)<\/title>/i),
      textExcerpt: text.slice(0, 2200),
      postMentions: (text.match(/\b(post|reel|video|menu|service|story)\b/gi) || []).length,
      ctaMentions: (text.match(/\b(call|book|order|reserve|request|message|contact|link in bio)\b/gi) || []).length,
      promoMentions: (text.match(/\b(sale|special|promo|discount|offer|limited time|happy hour)\b/gi) || []).length,
      commentMentions: (text.match(/\b(comment|review|feedback|question|dm|message us)\b/gi) || []).length,
      followerMentions: (text.match(/\b(followers|following|likes|views)\b/gi) || []).length,
      bookingMentions: (text.match(/\b(book now|order online|reserve now|appointment|book today)\b/gi) || []).length,
      loaded: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function buildSignal(
  platform: SocialSignalPlatform,
  label: string,
  summary: string,
  evidence: string,
  severity: SocialSignal['severity'],
  confidence: number,
): SocialSignal {
  return { platform, label, summary, evidence, severity, confidence };
}

function deterministicSocialSignals(lead: Record<string, unknown>, evidence: SocialEvidence[]): SocialSignalsSnapshot {
  const signals: SocialSignal[] = [];
  const availablePlatforms = evidence.filter((item) => item.loaded);

  for (const item of availablePlatforms) {
    if (item.postMentions > 4 && item.ctaMentions <= 1) {
      signals.push(buildSignal(
        item.platform,
        'Attention may not be turning into action',
        `${item.platform} shows visible activity, but the path into booking, ordering, or contact looks light.`,
        `Detected ${item.postMentions} content/activity terms and only ${item.ctaMentions} action terms.`,
        'medium',
        0.76,
      ));
    }

    if (item.promoMentions >= 3 && item.bookingMentions === 0) {
      signals.push(buildSignal(
        item.platform,
        'Promotion-heavy social presence',
        `${item.platform} appears promo-heavy, which can signal discounting pressure without a clear conversion system behind it.`,
        `Detected ${item.promoMentions} promotion terms with no clear booking/order language.`,
        'medium',
        0.72,
      ));
    }

    if (item.commentMentions >= 2 && item.ctaMentions === 0) {
      signals.push(buildSignal(
        item.platform,
        'Engagement may be happening without a direct next step',
        `The page language suggests people engage or ask questions, but there is not much direct response or booking language.`,
        `Detected ${item.commentMentions} engagement terms and ${item.ctaMentions} action terms.`,
        'high',
        0.79,
      ));
    }
  }

  if (availablePlatforms.length >= 2) {
    signals.push(buildSignal(
      'instagram',
      'Multi-platform presence creates a follow-through test',
      `${String(lead.company || 'This business')} has enough social surface area that weak follow-through or weak offer clarity can hide in plain sight.`,
      `Detected active social links across ${availablePlatforms.map((item) => item.platform).join(', ')}.`,
      'low',
      0.68,
    ));
  }

  if (signals.length === 0) {
    signals.push(buildSignal(
      availablePlatforms[0]?.platform || 'instagram',
      'Social signal layer is present but inconclusive',
      'The profiles are usable for context and outreach personalization, but they do not yet show a clear friction pattern from lightweight scraping alone.',
      'No strong mismatch between activity language and action language was detected.',
      'low',
      0.55,
    ));
  }

  const bestSignal = signals
    .slice()
    .sort((a, b) => {
      const rank = { high: 3, medium: 2, low: 1 };
      return (rank[b.severity] - rank[a.severity]) || (b.confidence - a.confidence);
    })[0];

  const score = bounded(
    signals.reduce((sum, item) => {
      const severityWeight = item.severity === 'high' ? 24 : item.severity === 'medium' ? 16 : 8;
      return sum + (severityWeight * item.confidence);
    }, availablePlatforms.length > 0 ? 22 : 0),
  );

  return {
    score,
    summary: bestSignal.summary,
    bestPlatform: bestSignal?.platform || 'none',
    signals: signals.slice(0, 6),
    recommendedAngle: score >= 70
      ? `Lead with the gap between visible social attention and a stronger next step inside ${String(lead.company || 'the business')}.`
      : `Use social activity as context only, then pivot into margin, conversion, or follow-up.`,
    generatedAt: new Date().toISOString(),
  };
}

function parseJsonObject<T>(text: string): T | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as T;
  } catch {
    return null;
  }
}

async function enhanceWithAi(lead: Record<string, unknown>, evidence: SocialEvidence[], snapshot: SocialSignalsSnapshot) {
  if (!env.anthropicApiKey) return snapshot;

  const prompt = `You are a founder-to-founder sales intelligence assistant for Clarity Capital Consulting.

Review this lightweight social evidence and improve the signal summary without inventing facts.

Company: ${String(lead.company || '')}
Industry: ${String(lead.industry || '')}
Revenue band: ${String(lead.revenue || lead.revenueBand || 'unknown')}

Evidence:
${JSON.stringify(evidence, null, 2)}

Current snapshot:
${JSON.stringify(snapshot, null, 2)}

Rules:
- keep it direct and concise
- no hype
- no fake compliments
- frame friction as a potential opportunity, not certainty
- only use Instagram, Facebook, or TikTok if evidence supports it

Return ONLY valid JSON matching the current snapshot shape.`;

  const text = await runAnthropicPrompt(prompt, 1200);
  const parsed = parseJsonObject<SocialSignalsSnapshot>(text);
  if (!parsed?.signals?.length) return snapshot;

  return {
    ...snapshot,
    ...parsed,
    score: bounded(Number(parsed.score ?? snapshot.score)),
    generatedAt: new Date().toISOString(),
    signals: Array.isArray(parsed.signals) ? parsed.signals.slice(0, 6) : snapshot.signals,
  };
}

export async function generateSocialSignals(lead: Record<string, unknown>): Promise<SocialSignalsSnapshot> {
  const sources = [
    ['instagram', String(lead.instagramUrl || '')],
    ['facebook', String(lead.facebookUrl || '')],
    ['tiktok', String(lead.tiktokUrl || '')],
  ] as Array<[SocialSignalPlatform, string]>;
  const availableSources = sources.filter(([, url]) => Boolean(url));

  if (!availableSources.length) {
    return {
      score: 0,
      summary: 'No public Instagram, Facebook, or TikTok links are saved on this lead yet.',
      bestPlatform: 'none',
      signals: [],
      recommendedAngle: 'Find socials first if you want extra brand and engagement context before outreach.',
      generatedAt: new Date().toISOString(),
    };
  }

  const evidence = (
    await Promise.all(
      availableSources.map(async ([platform, url]) => {
        try {
          return await fetchSocialEvidence(platform, url);
        } catch {
          return {
            platform,
            url,
            title: '',
            textExcerpt: '',
            postMentions: 0,
            ctaMentions: 0,
            promoMentions: 0,
            commentMentions: 0,
            followerMentions: 0,
            bookingMentions: 0,
            loaded: false,
          } satisfies SocialEvidence;
        }
      }),
    )
  ).filter((item) => item.loaded);

  if (!evidence.length) {
    return {
      score: 12,
      summary: 'Social links are saved, but the pages did not expose enough public content for reliable scraping.',
      bestPlatform: availableSources[0]?.[0] || 'none',
      signals: [
        {
          platform: availableSources[0]?.[0] || 'instagram',
          label: 'Profiles exist but content is thin',
          summary: 'Use the social profiles as brand context, but do not rely on them as the main outreach angle yet.',
          evidence: 'The public pages did not expose enough content for reliable scoring.',
          severity: 'low',
          confidence: 0.58,
        },
      ],
      recommendedAngle: 'Use social presence as credibility context, then lean on website and review signals first.',
      generatedAt: new Date().toISOString(),
    };
  }

  const deterministic = deterministicSocialSignals(lead, evidence);
  return enhanceWithAi(lead, evidence, deterministic).catch(() => deterministic);
}
