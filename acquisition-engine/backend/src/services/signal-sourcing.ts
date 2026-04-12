import { buildDedupeKey } from './dedupe.js';
import type { DiscoveredBusiness, SearchInput } from './search-discovery.js';
import type { WebsiteAuditSnapshot } from './website-audit.js';
import { generateWebsiteAudit } from './website-audit.js';

export type SignalSourceType = 'website_scrape' | 'review_pattern' | 'contact_path';

export type SignalScanFilters = SearchInput & {
  minReviews?: number;
  minRating?: number;
  requireWebsite?: boolean;
  requireOwnerEmail?: boolean;
  excludeExistingQueue?: boolean;
  maxWebsiteAuditScore?: number;
  minOpportunityScore?: number;
  includeWebsiteSignals?: boolean;
  includeReviewSignals?: boolean;
};

export type SignalSourceEvidence = {
  sourceType: SignalSourceType;
  label: string;
  summary: string;
  confidence: number;
  url?: string;
};

export type SignalScanPreview = {
  company: string;
  ownerName: string;
  website?: string;
  rating?: number;
  reviews?: number;
  revenue?: string;
  opportunityScore: number;
  painScore: number;
  fitScore: number;
  contactScore: number;
  timingScore: number;
  matchedReasons: string[];
  suppressionReasons: string[];
  sourceSignals: SignalSourceEvidence[];
  websiteAudit?: WebsiteAuditSnapshot;
};

export type SignalScanResult = {
  scanned: number;
  accepted: number;
  suppressed: number;
  acceptedItems: Array<DiscoveredBusiness & SignalScanPreview>;
  suppressedItems: Array<DiscoveredBusiness & SignalScanPreview>;
  topSuppressionReasons: Array<{ reason: string; count: number }>;
};

function bounded(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function hasTargetRevenue(item: DiscoveredBusiness) {
  const revenue = String(item.revenue || '');
  return Boolean(revenue && (revenue.includes('500K') || revenue.includes('1M') || revenue.includes('3M') || revenue.includes('7M') || revenue.includes('10M')));
}

function buildReviewSignals(item: DiscoveredBusiness) {
  const signals: SignalSourceEvidence[] = [];
  const reviews = Number(item.reviews || 0);
  const rating = Number(item.rating || 0);

  if (reviews >= 80 && rating >= 4.1) {
    signals.push({
      sourceType: 'review_pattern',
      label: 'Demand exists',
      summary: `${item.company} has ${reviews} public reviews and a ${rating.toFixed(1)} rating, which suggests visible demand worth monetizing better.`,
      confidence: 0.81,
    });
  }

  if (reviews >= 150 && rating >= 4.3) {
    signals.push({
      sourceType: 'review_pattern',
      label: 'Strong reputation may be under-monetized',
      summary: `Public review volume is high enough that even modest conversion or pricing friction could be meaningful.`,
      confidence: 0.76,
    });
  }

  return signals;
}

function buildContactSignals(item: DiscoveredBusiness) {
  const signals: SignalSourceEvidence[] = [];
  if (item.website) {
    signals.push({
      sourceType: 'contact_path',
      label: 'Website available for scraping',
      summary: 'A live website is available, which makes signal extraction and outreach personalization more reliable.',
      confidence: 0.74,
      url: item.website,
    });
  }
  if (item.ownerEmail) {
    signals.push({
      sourceType: 'contact_path',
      label: 'Reachable owner path',
      summary: 'A decision-maker email is already present, which reduces follow-up friction.',
      confidence: 0.78,
    });
  }
  return signals;
}

function scoreCandidate(
  item: DiscoveredBusiness,
  filters: SignalScanFilters,
  existingLeadPresent: boolean,
  websiteAudit?: WebsiteAuditSnapshot,
) {
  const matchedReasons: string[] = [];
  const suppressionReasons: string[] = [];
  const sourceSignals = [
    ...buildContactSignals(item),
    ...(filters.includeReviewSignals === false ? [] : buildReviewSignals(item)),
  ];

  const rating = Number(item.rating || 0);
  const reviews = Number(item.reviews || 0);
  const hasWebsite = Boolean(item.website);
  const hasOwnerEmail = Boolean(item.ownerEmail);

  if ((filters.requireWebsite ?? true) && !hasWebsite) {
    suppressionReasons.push('missing website');
  }
  if ((filters.requireOwnerEmail ?? false) && !hasOwnerEmail) {
    suppressionReasons.push('missing owner email');
  }
  if ((filters.excludeExistingQueue ?? true) && existingLeadPresent) {
    suppressionReasons.push('already in acquisition queue');
  }
  if (reviews < Number(filters.minReviews ?? 50)) {
    suppressionReasons.push('review volume below threshold');
  }
  if (rating > 0 && rating < Number(filters.minRating ?? 4)) {
    suppressionReasons.push('rating below threshold');
  }

  let painScore = 28;
  if (websiteAudit) {
    sourceSignals.push({
      sourceType: 'website_scrape',
      label: websiteAudit.score < 70 ? 'Website conversion friction' : 'Website basics in place',
      summary: websiteAudit.summary,
      confidence: 0.84,
      url: item.website,
    });
    if (websiteAudit.score <= Number(filters.maxWebsiteAuditScore ?? 72)) {
      matchedReasons.push(`website score ${websiteAudit.score}/100`);
      painScore += bounded(80 - websiteAudit.score, 0, 40);
    } else {
      suppressionReasons.push('website score too healthy for this scan');
    }
    if (websiteAudit.findings.some((finding) => finding.severity === 'high')) {
      matchedReasons.push('high-severity website friction');
      painScore += 12;
    }
  }

  if (reviews >= Number(filters.minReviews ?? 50)) {
    matchedReasons.push(`public demand (${reviews} reviews)`);
    painScore += reviews >= 150 ? 14 : 8;
  }

  const fitScore = bounded(
    (String(filters.industry || '').trim() ? 35 : 0)
    + (String(filters.location || '').trim() ? 25 : 0)
    + (hasTargetRevenue(item) ? 20 : 8)
    + (item.ownerTitle?.toLowerCase().includes('owner') ? 20 : 10),
  );

  const contactScore = bounded(
    (hasWebsite ? 35 : 0)
    + (item.phone ? 25 : 0)
    + (hasOwnerEmail ? 30 : 0)
    + (item.ownerName ? 10 : 0),
  );

  const timingScore = bounded(
    (reviews >= 100 ? 35 : reviews >= 50 ? 22 : 10)
    + (rating >= 4.2 ? 25 : rating >= 3.8 ? 15 : 8)
    + (websiteAudit && websiteAudit.score < 70 ? 30 : 12)
    + (existingLeadPresent ? 0 : 10),
  );

  painScore = bounded(painScore);
  const opportunityScore = bounded((painScore * 0.4) + (fitScore * 0.25) + (contactScore * 0.2) + (timingScore * 0.15));

  if (opportunityScore < Number(filters.minOpportunityScore ?? 62)) {
    suppressionReasons.push('opportunity score below threshold');
  } else {
    matchedReasons.push(`opportunity score ${opportunityScore}`);
  }

  return {
    opportunityScore,
    painScore,
    fitScore,
    contactScore,
    timingScore,
    matchedReasons,
    suppressionReasons,
    sourceSignals,
  };
}

async function maybeAuditWebsite(item: DiscoveredBusiness, filters: SignalScanFilters) {
  if (filters.includeWebsiteSignals === false) return undefined;
  if (!item.website) return undefined;
  return generateWebsiteAudit({
    company: item.company,
    industry: '',
    website: item.website,
    rating: item.rating,
    reviews: item.reviews,
    revenueBand: item.revenue,
  }).catch(() => undefined);
}

export async function runSignalScan(
  discovered: DiscoveredBusiness[],
  existingLeads: Array<Record<string, unknown>>,
  filters: SignalScanFilters,
): Promise<SignalScanResult> {
  const existingKeys = new Set(
    existingLeads.map((lead) => buildDedupeKey(String(lead.company || ''), String(lead.address || ''))),
  );

  const acceptedItems: Array<DiscoveredBusiness & SignalScanPreview> = [];
  const suppressedItems: Array<DiscoveredBusiness & SignalScanPreview> = [];

  for (const item of discovered) {
    const dedupeKey = buildDedupeKey(item.company, item.address || filters.location);
    const websiteAudit = await maybeAuditWebsite(item, filters);
    const scored = scoreCandidate(item, filters, existingKeys.has(dedupeKey), websiteAudit);
    const preview: DiscoveredBusiness & SignalScanPreview = {
      ...item,
      ...scored,
      websiteAudit,
    };
    if (scored.suppressionReasons.length > 0) {
      suppressedItems.push(preview);
    } else {
      acceptedItems.push(preview);
    }
  }

  const suppressionCounts = new Map<string, number>();
  for (const item of suppressedItems) {
    for (const reason of item.suppressionReasons) {
      suppressionCounts.set(reason, (suppressionCounts.get(reason) || 0) + 1);
    }
  }

  return {
    scanned: discovered.length,
    accepted: acceptedItems.length,
    suppressed: suppressedItems.length,
    acceptedItems: acceptedItems.sort((a, b) => b.opportunityScore - a.opportunityScore),
    suppressedItems: suppressedItems.sort((a, b) => b.opportunityScore - a.opportunityScore),
    topSuppressionReasons: Array.from(suppressionCounts.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
  };
}
