import { runExternalGoogleSearch } from './external-search.js';
import { isChainOrFranchise } from './search-discovery.js';

export type SocialDiscoveryCandidate = {
  source: 'social_discovery';
  platform: 'instagram' | 'facebook' | 'tiktok';
  company: string;
  profileUrl: string;
  snippet: string;
  discoveryScore: number;
  matchedSignals: string[];
};

type SocialDiscoveryInput = {
  industry: string;
  location: string;
  leadCount: number;
};

function bounded(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function extractCompany(title: string) {
  return title
    .replace(/\s*[|\-–]\s*(Instagram|Facebook|TikTok).*$/i, '')
    .replace(/\(@[^)]+\)/g, '')
    .trim();
}

function scoreSocialSnippet(snippet: string) {
  const text = snippet.toLowerCase();
  const matchedSignals: string[] = [];
  let score = 24;
  if (/followers|likes|views|reels|videos/.test(text)) {
    score += 18;
    matchedSignals.push('visible audience');
  }
  if (/menu|book|reserve|order|link in bio|call/.test(text)) {
    score += 16;
    matchedSignals.push('conversion cues on social');
  }
  if (/restaurant|cafe|services|official/.test(text)) {
    score += 12;
    matchedSignals.push('likely business profile');
  }
  return {
    discoveryScore: bounded(score),
    matchedSignals,
  };
}

async function fetchPlatform(platform: SocialDiscoveryCandidate['platform'], input: SocialDiscoveryInput) {
  const domain = platform === 'instagram'
    ? 'instagram.com'
    : platform === 'facebook'
      ? 'facebook.com'
      : 'tiktok.com';
  const query = `site:${domain} ${input.industry} ${input.location}`;
  const results = await runExternalGoogleSearch(query, input.leadCount);
  return results
    .filter((result) => result.link.includes(domain))
    .map((result) => {
      const scored = scoreSocialSnippet(result.snippet);
      return {
        source: 'social_discovery' as const,
        platform,
        company: extractCompany(result.title),
        profileUrl: result.link,
        snippet: result.snippet,
        discoveryScore: scored.discoveryScore,
        matchedSignals: scored.matchedSignals,
      };
    })
    .filter((item) => item.company && !isChainOrFranchise(item.company));
}

export async function discoverSocialBusinesses(input: SocialDiscoveryInput) {
  const [instagram, facebook, tiktok] = await Promise.all([
    fetchPlatform('instagram', input).catch(() => []),
    fetchPlatform('facebook', input).catch(() => []),
    fetchPlatform('tiktok', input).catch(() => []),
  ]);
  const byKey = new Map<string, SocialDiscoveryCandidate>();
  for (const item of [...instagram, ...facebook, ...tiktok]) {
    const key = item.company.toLowerCase().replace(/[^a-z0-9]/g, '');
    const existing = byKey.get(key);
    if (!existing || item.discoveryScore > existing.discoveryScore) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values()).slice(0, input.leadCount * 3);
}
