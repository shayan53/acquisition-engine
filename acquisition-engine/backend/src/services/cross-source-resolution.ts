import type { DiscoveredBusiness } from './search-discovery.js';
import type { MarketplaceBusinessCandidate } from './marketplace-source.js';
import type { QuoraIntentCandidate } from './quora-intent-source.js';
import type { RedditIntentCandidate } from './reddit-intent-source.js';
import type { SocialDiscoveryCandidate } from './social-discovery-source.js';

type IntentCandidate = RedditIntentCandidate | QuoraIntentCandidate;

export type CrossSourceResolvedLead = {
  company: string;
  ownerName: string;
  ownerTitle?: string;
  website?: string;
  address?: string;
  phone?: string;
  rating?: number;
  reviews?: number;
  revenue?: string;
  ownerEmail?: string;
  matchScore: number;
  entityConfidence: number;
  entityEvidence: string[];
  matchedReasons: string[];
  redditIntent?: RedditIntentCandidate;
  quoraIntent?: QuoraIntentCandidate;
  marketplace?: MarketplaceBusinessCandidate;
  socialDiscovery?: SocialDiscoveryCandidate;
};

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokenSet(value: string) {
  return new Set(normalize(value).split(' ').filter((token) => token.length > 2));
}

function overlap(a: Set<string>, b: Set<string>) {
  let count = 0;
  for (const item of a) {
    if (b.has(item)) count++;
  }
  return count;
}

function scoreBusinessMatch(company: string, business: DiscoveredBusiness, location: string) {
  const companyTokens = tokenSet(company);
  const businessTokens = tokenSet(`${business.company} ${business.website || ''} ${business.address || ''}`);
  const locationTokens = tokenSet(location);
  let score = Math.min(overlap(companyTokens, businessTokens) * 12, 36);
  const reasons: string[] = [];

  if (normalize(company).includes(normalize(business.company)) || normalize(business.company).includes(normalize(company))) {
    score += 24;
    reasons.push('company name overlap');
  }
  if (overlap(locationTokens, tokenSet(String(business.address || ''))) > 0) {
    score += 10;
    reasons.push('location overlap');
  }
  if (business.website) {
    score += 6;
    reasons.push('website present');
  }
  if (business.ownerEmail || business.phone) {
    score += 8;
    reasons.push('contact path present');
  }
  return { score, reasons };
}

function attachIntent(candidate: IntentCandidate, lead: CrossSourceResolvedLead) {
  if (candidate.source === 'reddit') {
    lead.redditIntent = candidate;
  } else {
    lead.quoraIntent = candidate;
  }
}

export function resolveCrossSourceLeads(input: {
  businesses: DiscoveredBusiness[];
  redditCandidates?: RedditIntentCandidate[];
  quoraCandidates?: QuoraIntentCandidate[];
  marketplaceCandidates?: MarketplaceBusinessCandidate[];
  socialCandidates?: SocialDiscoveryCandidate[];
  location: string;
  leadCount: number;
}) {
  const byBusinessKey = new Map<string, CrossSourceResolvedLead>();

  for (const business of input.businesses) {
    const key = normalize(business.company);
    byBusinessKey.set(key, {
      company: business.company,
      ownerName: business.ownerName,
      ownerTitle: business.ownerTitle,
      website: business.website,
      address: business.address,
      phone: business.phone,
      rating: business.rating,
      reviews: business.reviews,
      revenue: business.revenue,
      ownerEmail: business.ownerEmail,
      matchScore: 0,
      entityConfidence: 0,
      entityEvidence: [],
      matchedReasons: [],
    });
  }

  const intentCandidates: IntentCandidate[] = [
    ...(input.redditCandidates || []),
    ...(input.quoraCandidates || []),
  ];

  for (const candidate of intentCandidates) {
    const text = candidate.source === 'reddit'
      ? `${candidate.title} ${candidate.body}`
      : `${candidate.title} ${candidate.snippet}`;

    let bestKey = '';
    let bestScore = 0;
    let bestReasons: string[] = [];

    for (const business of input.businesses) {
      const scored = scoreBusinessMatch(text, business, input.location);
      if (scored.score > bestScore) {
        bestKey = normalize(business.company);
        bestScore = scored.score + candidate.intentScore;
        bestReasons = scored.reasons;
      }
    }

    if (bestKey && bestScore >= 30) {
      const current = byBusinessKey.get(bestKey);
      if (current) {
        attachIntent(candidate, current);
        current.matchScore += bestScore;
        current.entityConfidence = Math.max(current.entityConfidence, Math.max(0, Math.min(bestScore, 100)));
        current.entityEvidence = Array.from(new Set([...current.entityEvidence, ...bestReasons, `${candidate.source} intent resolved`]));
        current.matchedReasons = Array.from(new Set([...current.matchedReasons, ...bestReasons, `${candidate.source} intent matched`]));
      }
    }
  }

  for (const marketplace of input.marketplaceCandidates || []) {
    const key = normalize(marketplace.company);
    const current = byBusinessKey.get(key);
    if (current) {
      current.marketplace = marketplace;
      current.matchScore += marketplace.deliverySignalScore;
      current.entityConfidence = Math.max(current.entityConfidence, Math.max(0, Math.min(marketplace.deliverySignalScore, 100)));
      current.entityEvidence = Array.from(new Set([...current.entityEvidence, 'marketplace listing matched']));
      current.matchedReasons = Array.from(new Set([...current.matchedReasons, ...marketplace.matchedSignals, `${marketplace.platform} matched`]));
    }
  }

  for (const social of input.socialCandidates || []) {
    const key = normalize(social.company);
    const current = byBusinessKey.get(key);
    if (current) {
      current.socialDiscovery = social;
      current.matchScore += social.discoveryScore;
      current.entityConfidence = Math.max(current.entityConfidence, Math.max(0, Math.min(social.discoveryScore, 100)));
      current.entityEvidence = Array.from(new Set([...current.entityEvidence, 'social profile matched']));
      current.matchedReasons = Array.from(new Set([...current.matchedReasons, ...social.matchedSignals, `${social.platform} profile matched`]));
    }
  }

  // Return all discovered businesses, sorted so cross-source matched ones appear first.
  // Businesses with no secondary source match still get included — they were qualified by
  // the main search provider and are valid leads, just without extra intel attached.
  return Array.from(byBusinessKey.values())
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, input.leadCount);
}
