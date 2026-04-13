import { runExternalGoogleSearch } from './external-search.js';
import { isChainOrFranchise } from './search-discovery.js';

export type MarketplaceBusinessCandidate = {
  source: 'marketplace';
  platform: 'doordash' | 'ubereats' | 'postmates';
  company: string;
  url: string;
  snippet: string;
  deliverySignalScore: number;
  matchedSignals: string[];
};

type MarketplaceSearchInput = {
  industry: string;
  location: string;
  leadCount: number;
};

function bounded(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function extractCompany(title: string) {
  return title
    .replace(/\s*[|\-–]\s*(DoorDash|Uber Eats|Postmates).*$/i, '')
    .replace(/\s+Delivery.*$/i, '')
    .trim();
}

function scoreMarketplace(snippet: string) {
  const text = snippet.toLowerCase();
  const signals: string[] = [];
  let score = 26;
  if (/delivery|pickup|order online/.test(text)) {
    score += 16;
    signals.push('owned vs marketplace demand check');
  }
  if (/fees|minimum|service charge|delivery charge/.test(text)) {
    score += 18;
    signals.push('possible fee pressure');
  }
  if (/popular|best|top rated|trending/.test(text)) {
    score += 12;
    signals.push('visible demand on marketplace');
  }
  if (/menu|hours|offers|deals/.test(text)) {
    score += 10;
    signals.push('active marketplace merchandising');
  }
  return {
    deliverySignalScore: bounded(score),
    matchedSignals: signals,
  };
}

async function fetchPlatform(platform: MarketplaceBusinessCandidate['platform'], input: MarketplaceSearchInput) {
  const domain = platform === 'doordash'
    ? 'doordash.com/store'
    : platform === 'ubereats'
      ? 'ubereats.com/store'
      : 'postmates.com/store';
  const query = `site:${domain} ${input.industry} ${input.location}`;
  const results = await runExternalGoogleSearch(query, input.leadCount);
  return results
    .filter((result) => result.link.includes(domain))
    .map((result) => {
      const scored = scoreMarketplace(result.snippet);
      return {
        source: 'marketplace' as const,
        platform,
        company: extractCompany(result.title),
        url: result.link,
        snippet: result.snippet,
        deliverySignalScore: scored.deliverySignalScore,
        matchedSignals: scored.matchedSignals,
      };
    })
    .filter((item) => item.company && !isChainOrFranchise(item.company));
}

export async function discoverMarketplaceBusinesses(input: MarketplaceSearchInput) {
  const [doordash, ubereats, postmates] = await Promise.all([
    fetchPlatform('doordash', input).catch(() => []),
    fetchPlatform('ubereats', input).catch(() => []),
    fetchPlatform('postmates', input).catch(() => []),
  ]);
  const byKey = new Map<string, MarketplaceBusinessCandidate>();
  for (const item of [...doordash, ...ubereats, ...postmates]) {
    const key = item.company.toLowerCase().replace(/[^a-z0-9]/g, '');
    const existing = byKey.get(key);
    if (!existing || item.deliverySignalScore > existing.deliverySignalScore) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values()).slice(0, input.leadCount * 3);
}
