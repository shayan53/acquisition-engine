import { env } from '../config/env.js';
import { generateLeadPrep, runAnthropicPrompt } from './anthropic.js';

export type SearchInput = {
  industry: string;
  location: string;
  radiusMiles?: number | null;
  businessName?: string | null;
  leadCount: number;
};

// National chains and franchises — not viable acquisition/consulting targets
const CHAIN_BLOCKLIST = [
  "mcdonald's","mcdonalds","burger king","subway","starbucks","dunkin","chick-fil-a",
  "taco bell","wendy's","domino's","pizza hut","papa john's","kfc","popeyes","chipotle",
  "panera","five guys","in-n-out","jack in the box","carl's jr","del taco","el pollo loco",
  "little caesars","wingstop","raising cane's","shake shack","smashburger","arby's","sonic",
  "hardee's","whataburger","panda express","jersey mike's","jimmy john's","firehouse subs",
  "buffalo wild wings","hooters","denny's","ihop","waffle house","applebee's","chili's",
  "tgi friday","olive garden","red lobster","red robin","outback steakhouse","cheesecake factory",
  "pf chang","cracker barrel","golden corral","dave & buster","chuck e. cheese","texas roadhouse",
  "longhorn steakhouse","ruth's chris","morton's","california pizza kitchen","bonefish grill",
  "peet's coffee","coffee bean","dutch bros","7 brew","caribou coffee","tim hortons","krispy kreme",
  "autozone","o'reilly","napa auto","advance auto","jiffy lube","valvoline","midas","meineke",
  "firestone","pep boys","take 5 oil","maaco","aamco","goodyear","les schwab","discount tire",
  "caliber collision","service king","safelite",
  "walmart","target","costco","sam's club","home depot","lowe's","cvs","walgreens","rite aid",
  "7-eleven","circle k","wawa","trader joe's","whole foods","safeway","kroger","ralphs",
  "albertsons","vons","sprouts","aldi","publix","wegmans","meijer","heb","winco",
  "dollar tree","dollar general","family dollar","five below","ross","tj maxx","marshalls",
  "burlington","big lots","nordstrom","macy's","jcpenney","kohl's","bloomingdale's",
  "bed bath","best buy","staples","office depot","petco","petsmart","michaels","hobby lobby",
  "sephora","ulta","bath & body works","victoria's secret","lush","the body shop","aveda",
  "great clips","sport clips","supercuts","cost cutters","fantastic sam","hair cuttery",
  "floyd's barbershop","european wax center","drybar",
  "h&m","zara","forever 21","gap","old navy","banana republic","j.crew","uniqlo","express",
  "hollister","abercrombie","american eagle","urban outfitters","anthropologie","hot topic",
  "foot locker","dsw","famous footwear","journeys",
  "h&r block","jackson hewitt","liberty tax",
  "planet fitness","la fitness","24 hour fitness","anytime fitness","gold's gym","equinox",
  "crunch fitness","orange theory","orangetheory","f45","pure barre","cyclebar","solidcore",
  "lifetime fitness","snap fitness","blink fitness",
  "marriott","hilton","hyatt","sheraton","westin","courtyard","hampton inn","holiday inn",
  "best western","comfort inn","days inn","super 8","motel 6","four seasons","ritz-carlton",
  "fedex","ups store","usps","the ups store","at&t","verizon","t-mobile","sprint",
  "apple store","microsoft store","gamestop","mattress firm","sleep number","ashley furniture",
  "rooms to go","kmart","sears",
];

const CHAIN_REVIEW_THRESHOLD = 800;

export function isChainOrFranchise(name: string, reviews = 0): boolean {
  const lower = name.toLowerCase();
  if (reviews > CHAIN_REVIEW_THRESHOLD) return true;
  if (/\b(franchise|locations?|nationwide|national|corporate)\b/i.test(lower)) return true;
  if (/[#]\s*\d{3,}/.test(lower) || /\bstore\s+\d+\b/.test(lower)) return true;
  if (/\b(inside|at)\s+(target|walmart|kohl'?s|macy'?s|jcpenney|penney'?s)\b/i.test(lower)) return true;
  if (/\bmall\b/i.test(lower) && /\b(sephora|ulta|zara|h&m|uniqlo|foot locker)\b/i.test(lower)) return true;
  return CHAIN_BLOCKLIST.some(chain => lower.includes(chain));
}

export function keepIndependentBusinesses<T extends { company: string; reviews?: number }>(items: T[]) {
  return items.filter((item) => !isChainOrFranchise(String(item.company || ''), Number(item.reviews || 0)));
}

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
  // Cap at 15 to stay within token limits — larger batches truncate the JSON response
  const safeCount = Math.min(input.leadCount, 15);
  const businessTarget = input.businessName?.trim()
    ? `Focus specifically on the business named "${input.businessName.trim()}" or similar businesses with that name.`
    : `Find ${safeCount} different independently owned businesses.`;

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

  // Use higher token limit to prevent response truncation on larger batches
  const text = await runAnthropicPrompt(prompt, 8000);
  // Strip markdown code fences if present
  const cleaned = text.replace(/```[a-z]*\n?/gi, '').trim();
  const match = cleaned.match(/\[[\s\S]*\]/);
  if (!match) {
    throw new Error('No search results were returned.');
  }

  const parsed = JSON.parse(match[0]) as DiscoveredBusiness[];
  return keepIndependentBusinesses(parsed
    .map((item) => normalizeBusiness(item, 'anthropic', input.location))
    .filter(Boolean) as DiscoveredBusiness[]);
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
  return keepIndependentBusinesses(results
    .filter((place: Record<string, unknown>) => {
      const name = String(place.name || '');
      const reviews = place.user_ratings_total == null ? 0 : Number(place.user_ratings_total);
      return !isChainOrFranchise(name, reviews);
    })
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
    .filter(Boolean) as DiscoveredBusiness[]);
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
  return keepIndependentBusinesses(results
    .filter((place: Record<string, unknown>) => {
      const name = String(place.title || '');
      const reviews = place.reviews == null ? 0 : Number(place.reviews);
      return !isChainOrFranchise(name, reviews);
    })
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
    .filter(Boolean) as DiscoveredBusiness[]);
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
