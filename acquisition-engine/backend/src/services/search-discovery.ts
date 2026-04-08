import { env } from '../config/env.js';
import { generateLeadPrep } from './anthropic.js';

export type SearchInput = {
  industry: string;
  location: string;
  radiusMiles?: number | null;
  businessName?: string | null;
  leadCount: number;
};

export type DiscoveredBusiness = {
  company: string;
  ownerName: string;
  ownerTitle?: string;
  phone?: string;
  website?: string;
  address?: string;
  rating?: number;
  reviews?: number;
  revenue?: string;
  ownerEmail?: string;
  sourceProvider?: string;
};

type SearchProvider = 'google_places' | 'serpapi' | 'anthropic';

function resolveSearchProvider(): SearchProvider {
  const configured = String(env.searchProvider || '').trim().toLowerCase();

  if (configured === 'google_places' && env.googlePlacesApiKey) {
    return 'google_places';
  }
  if (configured === 'serpapi' && env.serpApiKey) {
    return 'serpapi';
  }
  if (configured === 'anthropic' && env.anthropicApiKey) {
    return 'anthropic';
  }
  if (env.googlePlacesApiKey) {
    return 'google_places';
  }
  if (env.serpApiKey) {
    return 'serpapi';
  }
  return 'anthropic';
}

function estimateRevenue(reviews: number) {
  if (reviews > 300) return '$3M–$7M';
  if (reviews > 100) return '$1M–$3M';
  return '$500K–$1M';
}

function normalizeBusiness(item: Partial<DiscoveredBusiness>, provider: SearchProvider, location: string): DiscoveredBusiness | null {
  const company = String(item.company || '').trim();
  if (!company) return null;

  const reviews = Number(item.reviews || 0);
  return {
    company,
    ownerName: String(item.ownerName || 'Owner / Operator'),
    ownerTitle: String(item.ownerTitle || 'Owner'),
    phone: item.phone ? String(item.phone) : undefined,
    website: item.website ? String(item.website) : undefined,
    address: item.address ? String(item.address) : location,
    rating: item.rating == null ? undefined : Number(item.rating),
    reviews,
    revenue: item.revenue ? String(item.revenue) : estimateRevenue(reviews),
    ownerEmail: item.ownerEmail ? String(item.ownerEmail) : undefined,
    sourceProvider: provider,
  };
}

async function discoverWithAnthropic(input: SearchInput) {
  const businessTarget = input.businessName?.trim()
    ? `Focus specifically on the business named "${input.businessName.trim()}" or similar businesses with that name.`
    : `Find ${input.leadCount} different independently owned businesses.`;

  const prompt = `Generate a list of ${input.leadCount} plausible small independently owned ${input.industry} businesses in ${input.location} for sales prospecting research. ${businessTarget}

These are representative examples for outreach research — use realistic but illustrative data.

Rules:
- Small independent or locally owned businesses only, no chains or franchises
- Revenue range $500K–$10M
- Use realistic-sounding business names, owner names, addresses, and phone numbers for ${input.location}
- Owner email should follow the pattern firstname@domain.com based on the website domain

Respond with ONLY a valid JSON array, no explanation, no markdown, no code fences.

[
  {
    "company": "Business Name",
    "ownerName": "First Last",
    "ownerTitle": "Owner",
    "phone": "(305) 555-1234",
    "website": "https://business.com",
    "address": "Street, City, State ZIP",
    "rating": 4.7,
    "reviews": 203,
    "revenue": "$1M–$3M",
    "ownerEmail": "owner@business.com"
  }
]`;

  const text = await generateLeadPrep(prompt);
  // Strip markdown code fences if present
  const cleaned = text.replace(/```[a-z]*\n?/gi, '').trim();
  console.error('[search-discovery] raw response:', JSON.stringify(text.slice(0, 300)));
  const match = cleaned.match(/\[[\s\S]*\]/);
  if (!match) {
    console.error('[search-discovery] no JSON array found in cleaned text:', JSON.stringify(cleaned.slice(0, 300)));
    throw new Error('No search results were returned.');
  }

  const parsed = JSON.parse(match[0]) as DiscoveredBusiness[];
  return parsed
    .map((item) => normalizeBusiness(item, 'anthropic', input.location))
    .filter(Boolean) as DiscoveredBusiness[];
}

async function discoverWithGooglePlaces(input: SearchInput) {
  const query = input.businessName?.trim()
    ? `${input.businessName.trim()} ${input.location}`
    : `${input.industry} in ${input.location}`;

  const url = new URL('https://maps.googleapis.com/maps/api/place/textsearch/json');
  url.searchParams.set('query', query);
  url.searchParams.set('key', env.googlePlacesApiKey);

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'ClarityAcquisitionEngine/1.0',
    },
  });
  const data = await response.json();

  if (!response.ok || data.status === 'REQUEST_DENIED' || data.status === 'INVALID_REQUEST') {
    throw new Error(data?.error_message || `Google Places request failed (${data?.status || response.status}).`);
  }

  const results = Array.isArray(data.results) ? data.results : [];
  return results
    .slice(0, input.leadCount)
    .map((place: Record<string, unknown>) =>
      normalizeBusiness(
        {
          company: String(place.name || ''),
          ownerName: 'Owner / Operator',
          ownerTitle: 'Owner',
          phone: place.formatted_phone_number ? String(place.formatted_phone_number) : undefined,
          website: undefined,
          address: place.formatted_address ? String(place.formatted_address) : undefined,
          rating: place.rating == null ? undefined : Number(place.rating),
          reviews: place.user_ratings_total == null ? undefined : Number(place.user_ratings_total),
        },
        'google_places',
        input.location,
      ),
    )
    .filter(Boolean) as DiscoveredBusiness[];
}

async function discoverWithSerpApi(input: SearchInput) {
  const query = input.businessName?.trim()
    ? `${input.businessName.trim()} ${input.location}`
    : `${input.industry} ${input.location}`;

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_local');
  url.searchParams.set('q', query);
  url.searchParams.set('api_key', env.serpApiKey);

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'ClarityAcquisitionEngine/1.0',
    },
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data?.error || `SerpApi request failed (${response.status}).`);
  }

  const results = Array.isArray(data.local_results) ? data.local_results : [];
  return results
    .slice(0, input.leadCount)
    .map((place: Record<string, unknown>) =>
      normalizeBusiness(
        {
          company: String(place.title || ''),
          ownerName: 'Owner / Operator',
          ownerTitle: 'Owner',
          phone: place.phone ? String(place.phone) : undefined,
          website: place.website ? String(place.website) : undefined,
          address: place.address ? String(place.address) : undefined,
          rating: place.rating == null ? undefined : Number(place.rating),
          reviews: place.reviews == null ? undefined : Number(place.reviews),
        },
        'serpapi',
        input.location,
      ),
    )
    .filter(Boolean) as DiscoveredBusiness[];
}

export async function discoverBusinesses(input: SearchInput) {
  const provider = resolveSearchProvider();

  if (provider === 'google_places') {
    return discoverWithGooglePlaces(input);
  }
  if (provider === 'serpapi') {
    return discoverWithSerpApi(input);
  }
  return discoverWithAnthropic(input);
}

export function getActiveSearchProvider() {
  return resolveSearchProvider();
}
