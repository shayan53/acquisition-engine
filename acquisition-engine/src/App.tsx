import { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPatch, apiPost } from './api';

type TabId = 'leads' | 'pipeline' | 'prep' | 'settings';
type LeadStage = 'New' | 'Researching' | 'Ready' | 'Contacted' | 'Meeting' | 'Pitched' | 'Closed';
type PrepStatus = 'queued' | 'ready' | 'generated';
type EnrichmentStatus = 'pending' | 'partial' | 'complete';
type CrmStatus = 'not-sent' | 'ready-to-sync' | 'synced';

type ActivityEntry = {
  id: string;
  type: 'created' | 'search_run' | 'enriched' | 'prep_generated' | 'contacted' | 'synced';
  text: string;
  createdAt: string;
};

type SavedSearch = {
  id: string;
  label: string;
  industry: string;
  location: string;
  businessName: string;
  count: number;
  createdAt: string;
  lastRunAt?: string;
};

type SearchRun = {
  id: string;
  searchJobId: string | null;
  status: string;
  rawQuery: Record<string, unknown> | null;
  leadsFound: number;
  leadsInserted: number;
  leadsSkipped: number;
  error: string | null;
  startedAt: string;
  completedAt: string | null;
};

type HealthDiagnostics = {
  services: {
    db: string;
    redis: string;
    anthropic: string;
    crm: string;
  };
  diagnostics?: {
    crm?: {
      configured: boolean;
      authMode: string;
      baseUrlConfigured: boolean;
      canReachCrm: boolean;
      pipelineOk: boolean;
      stageOk: boolean;
      message: string;
    };
  };
};

type Lead = {
  id: string;
  searchId?: string;
  ownerName: string;
  ownerTitle: string;
  company: string;
  industry: string;
  phone: string;
  website: string;
  address: string;
  rating: number;
  reviews: number;
  revenue: string;
  stage: LeadStage;
  notes: string;
  googleMapsUrl: string;
  linkedinSearch: string;
  apolloSearch: string;
  ownerEmail: string;
  instagramUrl: string;
  tiktokUrl: string;
  facebookUrl: string;
  linkedinUrl: string;
  socialsScraped: boolean;
  enrichmentStatus: EnrichmentStatus;
  prepStatus: PrepStatus;
  crmStatus: CrmStatus;
  prepSummary: string;
  outreachAngle: string;
  callScript?: string;
  pitch?: string;
  crmContactId?: string;
  crmOpportunityId?: string;
  createdAt: string;
  updatedAt: string;
  lastContactedAt?: string;
  activityLog: ActivityEntry[];
};

type ToastTone = 'ok' | 'warn';

const STAGES: LeadStage[] = ['New', 'Researching', 'Ready', 'Contacted', 'Meeting', 'Pitched', 'Closed'];
const STAGE_COLORS: Record<LeadStage, string> = {
  New: '#3b82f6',
  Researching: '#64748b',
  Ready: '#10b981',
  Contacted: '#8b5cf6',
  Meeting: '#f59e0b',
  Pitched: '#14b8a6',
  Closed: '#059669',
};

const STORAGE_KEYS = {
  leads: 'cc_acq_leads_v2',
  searches: 'cc_acq_saved_searches_v2',
  apiKey: 'cc_acq_anthropic_key_v2',
};

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function load<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage failures
  }
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function leadKey(company: string, location: string) {
  return `${normalize(company)}::${normalize(location)}`;
}

function domainOf(website: string, company: string) {
  if (!website || website === 'Not listed') return `${normalize(company) || 'business'}.com`;
  return website.replace(/https?:\/\/(www\.)?/i, '').split('/')[0] || `${normalize(company) || 'business'}.com`;
}

function extractFirstName(name: string) {
  return (name.split(' ')[0] || 'owner').toLowerCase().replace(/[^a-z]/g, '') || 'owner';
}

function derivePrep(lead: Pick<Lead, 'industry' | 'company' | 'revenue' | 'rating' | 'reviews'>) {
  const lowerIndustry = lead.industry.toLowerCase();
  const angle = lowerIndustry.includes('restaurant')
    ? 'margin leakage, menu engineering, repeat visit flow'
    : lowerIndustry.includes('hvac')
      ? 'lead response speed, close rate, pricing discipline'
      : lowerIndustry.includes('dental')
        ? 'case acceptance, recall flow, pricing confidence'
        : 'pricing, conversion, follow-up, and wasted spend';

  return {
    prepSummary: `${lead.company} looks like a viable SMB lead. Focus first on ${angle}. Revenue band is ${lead.revenue || 'unknown'}, with ${lead.reviews || 0} public reviews${lead.rating ? ` and a ${lead.rating} rating` : ''}.`,
    outreachAngle: `Lead with one concrete observation about ${angle} inside a ${lead.industry} business, then narrow to one first-step conversation.`,
  };
}

function buildDefaultEmail(lead: Lead) {
  const first = lead.ownerName.split(' ')[0] || 'there';
  return {
    subject: `${lead.company}`,
    body: `Hi ${first},

Quick question.

Is improving profit a focus inside ${lead.company} right now?

Shayan`,
  };
}

async function callAnthropic(apiKey: string, prompt: string, maxTokens = 1800) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || data?.error || 'Anthropic request failed');
  }
  return String(data?.content?.[0]?.text || '');
}

function normalizeSavedSearch(item: Partial<SavedSearch> & Record<string, unknown>): SavedSearch {
  return {
    id: String(item.id || uid()),
    label: String(item.label || `${String(item.industry || '')} in ${String(item.location || '')}`),
    industry: String(item.industry || ''),
    location: String(item.location || ''),
    businessName: String(item.businessName || ''),
    count: Number(item.count ?? item.leadCount ?? 10),
    createdAt: String(item.createdAt || new Date().toISOString()),
    lastRunAt: item.lastRunAt ? String(item.lastRunAt) : undefined,
  };
}

function App() {
  const [tab, setTab] = useState<TabId>('leads');
  const [apiKey, setApiKey] = useState('');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [count, setCount] = useState(10);
  const [searching, setSearching] = useState(false);
  const [searchLabel, setSearchLabel] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<string>('');
  const [stageFilter, setStageFilter] = useState<'All' | LeadStage>('All');
  const [crmFilter, setCrmFilter] = useState<'all' | CrmStatus>('all');
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [queueFilter, setQueueFilter] = useState<'all' | 'ready' | 'contacted'>('all');
  const [toast, setToast] = useState<{ tone: ToastTone; message: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiScript, setAiScript] = useState('');
  const [aiPitch, setAiPitch] = useState('');
  const [backendReady, setBackendReady] = useState(false);
  const [searchRuns, setSearchRuns] = useState<SearchRun[]>([]);
  const [health, setHealth] = useState<HealthDiagnostics | null>(null);

  useEffect(() => {
    setApiKey(load(STORAGE_KEYS.apiKey, ''));
    void hydrateFromBackend();
  }, []);
  useEffect(() => { save(STORAGE_KEYS.apiKey, apiKey); }, [apiKey]);

  async function hydrateFromBackend() {
    try {
      const [searchData, leadData, runData, healthData] = await Promise.all([
        apiGet<{ items: SavedSearch[] }>('/api/search-jobs'),
        apiGet<{ items: Lead[] }>('/api/leads'),
        apiGet<{ items: SearchRun[] }>('/api/search-runs'),
        apiGet<HealthDiagnostics>('/api/health'),
      ]);
      setSavedSearches((searchData.items || []).map((item) => normalizeSavedSearch(item as SavedSearch & Record<string, unknown>)));
      setLeads(leadData.items || []);
      setSearchRuns(runData.items || []);
      setHealth(healthData);
      setBackendReady(true);
    } catch {
      const fallbackSearches = load(STORAGE_KEYS.searches, [] as SavedSearch[]);
      const fallbackLeads = load(STORAGE_KEYS.leads, [] as Lead[]);
      setSavedSearches(fallbackSearches);
      setLeads(fallbackLeads);
      setSearchRuns([]);
      setHealth(null);
      setBackendReady(false);
    }
  }

  const selectedLead = useMemo(() => leads.find((lead) => lead.id === selectedLeadId) || null, [leads, selectedLeadId]);
  const prepQueue = useMemo(
    () => leads
      .filter((lead) => lead.stage !== 'Closed' && (lead.stage === 'Ready' || lead.prepStatus === 'ready' || lead.prepStatus === 'generated'))
      .sort((a, b) => Number(b.reviews || 0) - Number(a.reviews || 0)),
    [leads],
  );

  useEffect(() => {
    if (!selectedLeadId && prepQueue[0]) {
      setSelectedLeadId(prepQueue[0].id);
    }
  }, [prepQueue, selectedLeadId]);

  function showToast(message: string, tone: ToastTone = 'ok') {
    setToast({ tone, message });
    window.setTimeout(() => setToast(null), 2800);
  }

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied.`);
    } catch {
      showToast(`Could not copy ${label.toLowerCase()}.`, 'warn');
    }
  }

  function mergeLeads(incoming: Lead[]) {
    setLeads((current) => {
      const map = new Map(current.map((lead) => [leadKey(lead.company, lead.address), lead]));
      for (const lead of incoming) {
        const key = leadKey(lead.company, lead.address);
        const existing = map.get(key);
        map.set(key, existing ? {
          ...existing,
          ...lead,
          id: existing.id,
          notes: existing.notes || lead.notes,
          stage: existing.stage,
          lastContactedAt: existing.lastContactedAt,
          crmStatus: existing.crmStatus,
          activityLog: existing.activityLog,
          updatedAt: new Date().toISOString(),
        } : lead);
      }
      const merged = Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      void apiPost<{ items: Lead[] }>('/api/leads/bulk-upsert', { items: merged }).then((result) => {
        setLeads(result.items || merged);
      }).catch(() => {
        save(STORAGE_KEYS.leads, merged);
      });
      return merged;
    });
  }

  function appendActivity(lead: Lead, entry: Omit<ActivityEntry, 'id' | 'createdAt'>): Lead {
    return {
      ...lead,
      updatedAt: new Date().toISOString(),
      activityLog: [
        {
          id: uid(),
          createdAt: new Date().toISOString(),
          ...entry,
        },
        ...(lead.activityLog || []),
      ].slice(0, 12),
    };
  }

  async function saveCurrentSearch() {
    if (!industry.trim() || !location.trim()) {
      showToast('Add an industry and location first.', 'warn');
      return;
    }
    const item: SavedSearch = {
      id: uid(),
      label: searchLabel.trim() || `${industry.trim()} in ${location.trim()}`,
      industry: industry.trim(),
      location: location.trim(),
      businessName: businessName.trim(),
      count,
      createdAt: new Date().toISOString(),
    };
    try {
      const saved = normalizeSavedSearch(await apiPost<SavedSearch & Record<string, unknown>>('/api/search-jobs', item));
      setSavedSearches((current) => [saved, ...current]);
      showToast('Search saved.');
    } catch {
      setSavedSearches((current) => [item, ...current]);
      save(STORAGE_KEYS.searches, [item, ...savedSearches]);
      showToast('Search saved locally only.', 'warn');
    }
  }

  function applySearch(item: SavedSearch) {
    setIndustry(item.industry);
    setLocation(item.location);
    setBusinessName(item.businessName);
    setCount(item.count);
    setSearchLabel(item.label);
  }

  async function findLeads(searchOverride?: SavedSearch) {
    const useIndustry = searchOverride?.industry ?? industry;
    const useLocation = searchOverride?.location ?? location;
    const useBusinessName = searchOverride?.businessName ?? businessName;
    const useCount = searchOverride?.count ?? count;
    if (!useIndustry.trim() || !useLocation.trim()) {
      showToast('Please enter an industry and location.', 'warn');
      return;
    }
    setSearching(true);
    try {
      if (backendReady) {
        const searchPayload = {
          searchJobId: searchOverride?.id ?? null,
          industry: useIndustry.trim(),
          location: useLocation.trim(),
          businessName: useBusinessName.trim(),
          leadCount: useCount,
        };
        const result = await apiPost<{
          queued: boolean;
          runId: string;
          leadsFound: number;
          leadsInserted: number;
          leadsSkipped: number;
        }>('/api/search-jobs/run-once', searchPayload);

        const [leadData, runData] = await Promise.all([
          apiGet<{ items: Lead[] }>('/api/leads'),
          apiGet<{ items: SearchRun[] }>('/api/search-runs'),
        ]);
        setLeads(leadData.items || []);
        setSearchRuns(runData.items || []);
        setSelectedLeadId((current) => current || leadData.items?.[0]?.id || '');
        setTab('prep');

        if (searchOverride) {
          const completedAt = new Date().toISOString();
          setSavedSearches((current) => current.map((item) => item.id === searchOverride.id ? { ...item, lastRunAt: completedAt } : item));
        }

        showToast(`Found ${result.leadsFound} leads. ${result.leadsInserted} new, ${result.leadsSkipped} already in queue.`);
        return;
      }

      if (!apiKey.trim()) {
        showToast('Add your Anthropic API key in Settings before running search.', 'warn');
        setTab('settings');
        return;
      }

      const businessTarget = useBusinessName.trim()
        ? `Focus specifically on the business named "${useBusinessName.trim()}" or similar businesses with that name.`
        : `Find ${useCount} different independently owned businesses.`;

      const prompt = `List ${useCount} small to mid-size independently owned ${useIndustry} businesses in ${useLocation} with estimated annual revenue between $500K and $10M. ${businessTarget}

IMPORTANT RULES:
- NO large corporations, national chains, franchises, or publicly traded companies
- ONLY small independent or locally owned businesses
- ONLY businesses where you know the real owner or decision maker name
- Target businesses with estimated revenue between $500K and $10M only

Respond with ONLY a JSON array.

Format:
[
  {
    "company": "Business Name",
    "ownerName": "Owner Name",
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

      const text = await callAnthropic(apiKey, prompt, 5000);
      const match = text.match(/\[[\s\S]*\]/);
      if (!match) throw new Error('No leads returned. Try narrowing the search.');
      const parsed = JSON.parse(match[0]) as any[];

      const searchId = searchOverride?.id || uid();
      const now = new Date().toISOString();
      const newLeads: Lead[] = parsed
        .filter((entry) => entry.ownerName && entry.company)
        .map((entry) => {
          const website = entry.website || 'Not listed';
          const domain = domainOf(website, entry.company);
          const firstName = extractFirstName(entry.ownerName);
          const prep = derivePrep({
            industry: useIndustry,
            company: entry.company,
            revenue: entry.revenue || (entry.reviews > 300 ? '$3M–$7M' : entry.reviews > 100 ? '$1M–$3M' : '$500K–$1M'),
            rating: Number(entry.rating || 0),
            reviews: Number(entry.reviews || 0),
          });

          return {
            id: uid(),
            searchId,
            ownerName: entry.ownerName,
            ownerTitle: entry.ownerTitle || 'Owner',
            company: entry.company,
            industry: useIndustry,
            phone: entry.phone || 'Not listed',
            website,
            address: entry.address || useLocation,
            rating: Number(entry.rating || 0),
            reviews: Number(entry.reviews || 0),
            revenue: entry.revenue || (entry.reviews > 300 ? '$3M–$7M' : entry.reviews > 100 ? '$1M–$3M' : '$500K–$1M'),
            stage: 'Ready',
            notes: '',
            googleMapsUrl: `https://www.google.com/maps/search/${encodeURIComponent(`${entry.company} ${useLocation}`)}`,
            linkedinSearch: `https://www.google.com/search?q=site:linkedin.com+${encodeURIComponent(`${entry.ownerName} ${entry.company}`)}`,
            apolloSearch: `https://app.apollo.io/#/people?q_keywords=${encodeURIComponent(`${entry.ownerName} ${entry.company}`)}`,
            ownerEmail: entry.ownerEmail || `${firstName}@${domain}`,
            instagramUrl: '',
            tiktokUrl: '',
            facebookUrl: '',
            linkedinUrl: '',
            socialsScraped: false,
            enrichmentStatus: website !== 'Not listed' ? 'partial' : 'pending',
            prepStatus: 'ready',
            crmStatus: 'ready-to-sync',
            prepSummary: prep.prepSummary,
            outreachAngle: prep.outreachAngle,
            createdAt: now,
            updatedAt: now,
            activityLog: [
              {
                id: uid(),
                type: 'search_run',
                text: `Added from ${useIndustry} search in ${useLocation}.`,
                createdAt: now,
              },
            ],
          };
        });

      mergeLeads(newLeads);
      setSelectedLeadId((current) => current || newLeads[0]?.id || '');
      setTab('prep');

      if (searchOverride) {
        const nextSearches = savedSearches.map((item) => item.id === searchOverride.id ? { ...item, lastRunAt: now } : item);
        setSavedSearches(nextSearches);
        if (!backendReady) save(STORAGE_KEYS.searches, nextSearches);
      }
      showToast(`Loaded ${newLeads.length} leads into the queue.`);
    } catch (error: any) {
      showToast(error?.message || 'Search failed.', 'warn');
    } finally {
      setSearching(false);
    }
  }

  async function scrapeSocials(lead: Lead) {
    if (lead.website === 'Not listed') {
      showToast('No website found for this lead.', 'warn');
      return;
    }
    try {
      if (backendReady) {
        const result = await apiPost<{ lead: Lead | null; queued: boolean; error?: string }>(`/api/leads/${lead.id}/enrich`, {});
        if (result.error) {
          showToast(result.error, 'warn');
          return;
        }
        if (result.lead) {
          setLeads((current) => current.map((item) => item.id === lead.id ? result.lead as Lead : item));
          setSelectedLeadId(lead.id);
        }
        showToast('Social enrichment updated.');
        return;
      }

      const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(lead.website)}`;
      const res = await fetch(proxyUrl);
      const data = await res.json();
      const html: string = data.contents || '';

      const extract = (patterns: RegExp[]) => {
        for (const pattern of patterns) {
          const match = html.match(pattern);
          if (match?.[1]) return match[1];
        }
        return '';
      };

      const instagram = extract([/href="(https?:\/\/(?:www\.)?instagram\.com\/[^"]+)"/i, /instagram\.com\/([A-Za-z0-9_.]+)/i]);
      const tiktok = extract([/href="(https?:\/\/(?:www\.)?tiktok\.com\/[^"]+)"/i, /tiktok\.com\/@([A-Za-z0-9_.]+)/i]);
      const facebook = extract([/href="(https?:\/\/(?:www\.)?facebook\.com\/[^"]+)"/i, /facebook\.com\/([A-Za-z0-9_.]+)/i]);
      const linkedin = extract([/href="(https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[^"]+)"/i, /linkedin\.com\/(?:company|in)\/([A-Za-z0-9_-]+)/i]);

      const updated: Lead = {
        ...lead,
        instagramUrl: instagram ? (instagram.startsWith('http') ? instagram : `https://instagram.com/${instagram}`) : '',
        tiktokUrl: tiktok ? (tiktok.startsWith('http') ? tiktok : `https://tiktok.com/@${tiktok}`) : '',
        facebookUrl: facebook ? (facebook.startsWith('http') ? facebook : `https://facebook.com/${facebook}`) : '',
        linkedinUrl: linkedin ? (linkedin.startsWith('http') ? linkedin : `https://linkedin.com/company/${linkedin}`) : '',
        socialsScraped: true,
        enrichmentStatus: 'complete',
        updatedAt: new Date().toISOString(),
      };
      const nextLeads = leads.map((item) => item.id === lead.id ? appendActivity(updated, { type: 'enriched', text: 'Social profiles enriched from website.' }) : item);
      setLeads(nextLeads);
      if (backendReady) {
        void apiPost<{ items: Lead[] }>('/api/leads/bulk-upsert', { items: nextLeads }).then((result) => setLeads(result.items || nextLeads)).catch(() => {});
      } else {
        save(STORAGE_KEYS.leads, nextLeads);
      }
      setSelectedLeadId(updated.id);
      showToast('Social enrichment updated.');
    } catch {
      showToast('Could not scrape social links for this website.', 'warn');
    }
  }

  function updateLead(id: string, patch: Partial<Lead>) {
    setLeads((current) => {
      const nextLeads = current.map((lead) => lead.id === id ? { ...lead, ...patch, updatedAt: new Date().toISOString() } : lead);
      const nextLead = nextLeads.find((lead) => lead.id === id);
      if (nextLead && backendReady) {
        void apiPatch(`/api/leads/${id}`, nextLead).catch(() => {});
      } else {
        save(STORAGE_KEYS.leads, nextLeads);
      }
      return nextLeads;
    });
  }

  function markContacted(lead: Lead) {
    setLeads((current) => {
      const nextLeads = current.map((item) => item.id === lead.id
      ? appendActivity({ ...item, stage: 'Contacted', lastContactedAt: new Date().toISOString() }, { type: 'contacted', text: 'Marked contacted and moved into active outreach.' })
      : item);
      const updated = nextLeads.find((item) => item.id === lead.id);
      if (updated && backendReady) {
        void apiPatch(`/api/leads/${lead.id}`, updated).catch(() => {});
      } else {
        save(STORAGE_KEYS.leads, nextLeads);
      }
      return nextLeads;
    });
    showToast(`${lead.company} moved to Contacted.`);
  }

  function markSyncedToCrm(lead: Lead) {
    if (backendReady) {
      void apiPost<{ lead: Lead | null; crmContactId?: string; crmOpportunityId?: string }>(`/api/leads/${lead.id}/sync-crm`, {
        createOpportunity: true,
      }).then((result) => {
        if (result.lead) {
          setLeads((current) => current.map((item) => item.id === lead.id ? result.lead as Lead : item));
        }
        showToast(result.crmOpportunityId ? `${lead.company} synced to CRM with opportunity created.` : `${lead.company} synced to CRM.`);
      }).catch(async (error: any) => {
        try {
          const nextHealth = await apiGet<HealthDiagnostics>('/api/health');
          setHealth(nextHealth);
        } catch {
          // ignore
        }
        showToast(error?.message || 'CRM sync failed.', 'warn');
      });
      return;
    }

    setLeads((current) => {
      const nextLeads = current.map((item) => item.id === lead.id
      ? appendActivity({ ...item, crmStatus: 'synced' }, { type: 'synced', text: 'Marked as handed off to CRM.' })
      : item);
      save(STORAGE_KEYS.leads, nextLeads);
      return nextLeads;
    });
    showToast(`${lead.company} marked as synced to CRM locally.`);
  }

  async function bulkSyncToCrm() {
    if (selectedLeadIds.size === 0) return;
    setBulkSyncing(true);
    let succeeded = 0;
    let failed = 0;
    for (const id of Array.from(selectedLeadIds)) {
      const lead = leads.find((l) => l.id === id);
      if (!lead || lead.crmStatus === 'synced') continue;
      try {
        const result = await apiPost<{ lead: Lead | null }>(`/api/leads/${id}/sync-crm`, { createOpportunity: true });
        if (result.lead) {
          setLeads((current) => current.map((item) => item.id === id ? result.lead as Lead : item));
        }
        succeeded++;
      } catch {
        failed++;
      }
    }
    setBulkSyncing(false);
    setSelectedLeadIds(new Set());
    showToast(failed > 0 ? `${succeeded} synced, ${failed} failed.` : `${succeeded} leads synced to CRM.`);
  }

  async function generateAI(lead: Lead) {
    setAiBusy(true);
    try {
      if (backendReady) {
        const result = await apiPost<{ lead: Lead | null; callScript: string; pitch: string; queued: boolean }>(`/api/leads/${lead.id}/generate-prep`, {});
        if (result.lead) {
          setLeads((current) => current.map((item) => item.id === lead.id ? result.lead as Lead : item));
        }
        setAiScript(result.callScript || '');
        setAiPitch(result.pitch || '');
        showToast('Prep assets generated.');
        return;
      }

      if (!apiKey.trim()) {
        showToast('Add your Anthropic API key in Settings first.', 'warn');
        setTab('settings');
        return;
      }

      setAiScript('');
      setAiPitch('');
      const prompt = `You are Shayan Alimohammadi of Clarity Capital Consulting.

Company: ${lead.company}
Owner: ${lead.ownerName}, ${lead.ownerTitle}
Industry: ${lead.industry}
Location: ${lead.address}
Revenue band: ${lead.revenue}
Angle: ${lead.outreachAngle}

Write:
1. A 45-second founder-to-founder cold call script.
2. A concise founder-to-founder outreach pitch.

Rules:
- direct, valuable, concise
- no hype
- no buzzwords
- no generic compliments
- focus on likely margin leaks, wasted spend, follow-through, pricing, or conversion

Format exactly:
SCRIPT:
[script]

PITCH:
[pitch]`;

      const text = await callAnthropic(apiKey, prompt, 1500);
      const scriptMatch = text.match(/SCRIPT:\n([\s\S]*?)(?=\n\nPITCH:)/);
      const pitchMatch = text.match(/PITCH:\n([\s\S]*)$/);
      setAiScript(scriptMatch?.[1]?.trim() || text.trim());
      setAiPitch(pitchMatch?.[1]?.trim() || '');
      setLeads((current) => {
        const nextLeads = current.map((item) => item.id === lead.id
        ? appendActivity({ ...item, prepStatus: 'generated', crmStatus: item.crmStatus === 'not-sent' ? 'ready-to-sync' : item.crmStatus }, { type: 'prep_generated', text: 'Generated tailored call script and pitch.' })
        : item);
        const updated = nextLeads.find((item) => item.id === lead.id);
        if (updated && backendReady) {
          void apiPatch(`/api/leads/${lead.id}`, updated).catch(() => {});
        } else {
          save(STORAGE_KEYS.leads, nextLeads);
        }
        return nextLeads;
      });
    } catch (error: any) {
      showToast(error?.message || 'AI generation failed.', 'warn');
    } finally {
      setAiBusy(false);
    }
  }

  const dashboardStats = useMemo(() => ({
    total: leads.length,
    ready: leads.filter((lead) => lead.stage === 'Ready').length,
    contacted: leads.filter((lead) => lead.stage === 'Contacted').length,
    researching: leads.filter((lead) => lead.stage === 'Researching').length,
    synced: leads.filter((lead) => lead.crmStatus === 'synced').length,
  }), [leads]);

  const filteredLeads = useMemo(() => leads.filter((lead) => {
    if (stageFilter !== 'All' && lead.stage !== stageFilter) return false;
    if (crmFilter !== 'all' && lead.crmStatus !== crmFilter) return false;
    return true;
  }), [leads, stageFilter, crmFilter]);

  const workingQueue = useMemo(() => prepQueue.filter((lead) => {
    if (queueFilter === 'ready') return lead.stage === 'Ready';
    if (queueFilter === 'contacted') return lead.stage === 'Contacted';
    return true;
  }), [prepQueue, queueFilter]);

  const defaultEmail = selectedLead ? buildDefaultEmail(selectedLead) : null;
  const displayedScript = aiScript || selectedLead?.callScript || '';
  const displayedPitch = aiPitch || selectedLead?.pitch || '';

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#0a0f1e', color: '#e2e8f0', fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}>
      {toast ? (
        <div style={{
          position: 'fixed',
          top: 18,
          right: 18,
          zIndex: 999,
          padding: '12px 18px',
          borderRadius: 10,
          border: `1px solid ${toast.tone === 'ok' ? '#2563eb' : '#dc2626'}`,
          background: toast.tone === 'ok' ? '#172554' : '#3f1018',
          color: '#f8fafc',
          fontSize: 13,
        }}>
          {toast.message}
        </div>
      ) : null}

      <aside style={{ width: 240, background: '#060d1a', borderRight: '1px solid #1a2744', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '28px 20px 20px', borderBottom: '1px solid #1a2744' }}>
          <div style={{ fontSize: 9, letterSpacing: 4, color: '#3b82f6', textTransform: 'uppercase', marginBottom: 6, fontWeight: 600 }}>Clarity Capital</div>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#f8fafc', letterSpacing: '-0.3px' }}>Acquisition Engine</div>
          <div style={{ marginTop: 16, background: 'linear-gradient(135deg, #1e3a5f 0%, #0f2340 100%)', border: '1px solid #2a4a7f', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ fontSize: 9, letterSpacing: 2, color: '#4a7fc1', textTransform: 'uppercase', fontWeight: 600 }}>Ready Today</div>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#f8fafc', marginTop: 4, letterSpacing: '-1px' }}>{dashboardStats.ready}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>leads in queue</div>
          </div>
        </div>
        <nav style={{ padding: '10px 10px', flex: 1 }}>
          {[
            ['leads', '🔍', 'Lead Finder'],
            ['pipeline', '📊', 'Pipeline'],
            ['prep', '⚡', 'AI Prep Station'],
            ['settings', '⚙️', 'Settings'],
          ].map(([id, icon, label]) => (
            <button
              key={id}
              onClick={() => setTab(id as TabId)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                padding: '11px 14px',
                background: tab === id ? '#1a2f50' : 'transparent',
                border: 'none',
                borderRadius: 10,
                color: tab === id ? '#93c5fd' : '#64748b',
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: 13.5,
                fontWeight: tab === id ? 600 : 400,
                marginBottom: 2,
                transition: 'all 0.15s',
              }}
            >
              <span style={{ fontSize: 15 }}>{icon}</span>
              {label}
            </button>
          ))}
        </nav>
        <div style={{ padding: '14px 20px', borderTop: '1px solid #1a2744', fontSize: 11, color: '#334155' }}>
          {leads.length} leads · {savedSearches.length} searches
        </div>
      </aside>

      <main style={{ flex: 1, padding: 32, overflow: 'auto', background: '#0a0f1e' }}>
        {tab === 'leads' ? (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: '0 0 6px', fontSize: 22, color: '#f1f5f9' }}>Lead Finder</h2>
            <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>Search, save, dedupe, and prep leads for outreach.</p>
                <div style={{ marginTop: 8, fontSize: 12, color: backendReady ? '#34d399' : '#f59e0b' }}>
                  {backendReady ? 'Backend connected' : 'Running in local-only fallback mode'}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(100px, 1fr))', gap: 10, minWidth: 420 }}>
                {[
                  { label: 'Ready', value: dashboardStats.ready, color: '#10b981' },
                  { label: 'Researching', value: dashboardStats.researching, color: '#94a3b8' },
                  { label: 'Contacted', value: dashboardStats.contacted, color: '#8b5cf6' },
                  { label: 'CRM Synced', value: dashboardStats.synced, color: '#0ea5e9' },
                ].map((card) => (
                  <div key={card.label} style={{ background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: '14px 16px' }}>
                    <div style={{ fontSize: 9, letterSpacing: 2, color: '#4a6fa5', textTransform: 'uppercase', fontWeight: 600 }}>{card.label}</div>
                    <div style={{ marginTop: 8, color: card.color, fontSize: 26, fontWeight: 700, letterSpacing: '-0.5px' }}>{card.value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 24, background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 20 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.4fr 1.4fr 0.8fr auto auto', gap: 10 }}>
                <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Industry" style={inputStyle} />
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" style={inputStyle} />
                <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business name (optional)" style={inputStyle} />
                <select value={count} onChange={(e) => setCount(Number(e.target.value))} style={inputStyle}>
                  {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <button onClick={() => findLeads()} disabled={searching} style={primaryButton}>
                  {searching ? 'Searching...' : 'Find Leads'}
                </button>
                <button onClick={saveCurrentSearch} style={secondaryButton}>Save Search</button>
              </div>
              <div style={{ marginTop: 12 }}>
                <input value={searchLabel} onChange={(e) => setSearchLabel(e.target.value)} placeholder="Saved search label (optional)" style={{ ...inputStyle, width: '100%' }} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '320px minmax(0, 1fr)', gap: 20, marginTop: 24 }}>
              <section style={{ background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 18 }}>
                <div style={{ fontSize: 12, letterSpacing: 1.5, color: '#64748b', textTransform: 'uppercase', marginBottom: 12 }}>Saved Searches</div>
                {savedSearches.length === 0 ? (
                  <div style={{ color: '#475569', fontSize: 13 }}>No saved searches yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {savedSearches.map((item) => (
                      <div key={item.id} style={{ border: '1px solid #1a2f50', borderRadius: 10, padding: 12, background: '#070e1c' }}>
                        <div style={{ color: '#f8fafc', fontSize: 14, fontWeight: 'bold' }}>{item.label}</div>
                        <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 4 }}>{item.industry} · {item.location}</div>
                        <div style={{ color: '#475569', fontSize: 11, marginTop: 4 }}>
                          {item.lastRunAt ? `Last run ${new Date(item.lastRunAt).toLocaleString()}` : 'Never run'}
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                          <button onClick={() => applySearch(item)} style={chipButton}>Load</button>
                          <button onClick={() => findLeads(item)} style={chipButton}>Run</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                {backendReady ? (
                  <div style={{ background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 16, marginBottom: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 12, letterSpacing: 1.5, color: '#64748b', textTransform: 'uppercase' }}>Search Runs</div>
                        <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 4 }}>Recent backend search history and lead persistence results.</div>
                      </div>
                    </div>
                    {searchRuns.length === 0 ? (
                      <div style={{ color: '#475569', fontSize: 13, marginTop: 12 }}>No backend search runs yet.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                        {searchRuns.slice(0, 4).map((run) => (
                          <div key={run.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 10, border: '1px solid #1a2f50', background: '#070e1c' }}>
                            <div>
                              <div style={{ color: '#f8fafc', fontSize: 13 }}>
                                {String(run.rawQuery?.industry || 'Search')} in {String(run.rawQuery?.location || 'unknown location')}
                              </div>
                              <div style={{ color: '#64748b', fontSize: 11, marginTop: 4 }}>
                                {new Date(run.startedAt).toLocaleString()}
                                {run.rawQuery?.provider ? ` · ${String(run.rawQuery.provider)}` : ''}
                              </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ color: run.status === 'completed' ? '#34d399' : run.status === 'failed' ? '#f87171' : '#fbbf24', fontSize: 12, fontWeight: 'bold', textTransform: 'capitalize' }}>
                                {run.status}
                              </div>
                              <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 4 }}>
                                {run.leadsInserted} new · {run.leadsSkipped} existing
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
                  <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value as 'All' | LeadStage)} style={inputStyle}>
                    <option value="All">All stages</option>
                    {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
                  </select>
                  <select value={crmFilter} onChange={(e) => setCrmFilter(e.target.value as 'all' | CrmStatus)} style={inputStyle}>
                    <option value="all">All CRM states</option>
                    <option value="ready-to-sync">Ready to sync</option>
                    <option value="synced">Synced</option>
                    <option value="not-sent">Not sent</option>
                  </select>
                  <button
                    onClick={() => {
                      if (selectedLeadIds.size === filteredLeads.length) {
                        setSelectedLeadIds(new Set());
                      } else {
                        setSelectedLeadIds(new Set(filteredLeads.map((l) => l.id)));
                      }
                    }}
                    style={secondaryButton}
                  >
                    {selectedLeadIds.size === filteredLeads.length && filteredLeads.length > 0 ? 'Deselect All' : 'Select All'}
                  </button>
                  {selectedLeadIds.size > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', background: '#0f2340', border: '1px solid #2a4a7f', borderRadius: 10 }}>
                      <span style={{ fontSize: 13, color: '#93c5fd' }}>{selectedLeadIds.size} selected</span>
                      <button onClick={() => void bulkSyncToCrm()} disabled={bulkSyncing} style={primaryButton}>
                        {bulkSyncing ? 'Syncing...' : 'Sync to CRM'}
                      </button>
                      <button onClick={() => setSelectedLeadIds(new Set())} style={secondaryButton}>Clear</button>
                    </div>
                  )}
                </div>
                {filteredLeads.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '80px 0', color: '#475569' }}>
                    <div style={{ fontSize: 36, marginBottom: 10 }}>◈</div>
                    <div>No leads match the current filters.</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {filteredLeads.map((lead) => (
                      <div key={lead.id} style={{ background: selectedLeadIds.has(lead.id) ? '#0f2340' : '#0d1526', border: `1px solid ${selectedLeadIds.has(lead.id) ? '#2a4a7f' : '#1a2f50'}`, borderRadius: 12, padding: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                            <input
                              type="checkbox"
                              checked={selectedLeadIds.has(lead.id)}
                              onChange={(e) => {
                                setSelectedLeadIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(lead.id); else next.delete(lead.id);
                                  return next;
                                });
                              }}
                              style={{ marginTop: 3, accentColor: '#3b82f6', width: 16, height: 16, cursor: 'pointer', flexShrink: 0 }}
                            />
                            <div>
                            <div style={{ fontWeight: 'bold', color: '#f1f5f9', fontSize: 15 }}>{lead.ownerName}</div>
                            <div style={{ fontSize: 12, color: '#60a5fa' }}>{lead.ownerTitle} · {lead.company}</div>
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>{lead.address}</div>
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ color: '#10b981', fontWeight: 'bold', fontSize: 13 }}>{lead.revenue}</div>
                            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>{lead.enrichmentStatus} enrichment · {lead.prepStatus} prep</div>
                          </div>
                        </div>

                        <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <span style={tagStyle(STAGE_COLORS[lead.stage])}>{lead.stage}</span>
                          <span style={tagStyle('#334155')}>{lead.industry}</span>
                          <span style={tagStyle(lead.crmStatus === 'synced' ? '#0ea5e9' : lead.crmStatus === 'ready-to-sync' ? '#38bdf8' : '#64748b')}>
                            {lead.crmStatus === 'ready-to-sync' ? 'CRM ready' : lead.crmStatus}
                          </span>
                          {lead.rating ? <span style={tagStyle('#f59e0b')}>★ {lead.rating}</span> : null}
                          {lead.reviews ? <span style={tagStyle('#1e40af')}>{lead.reviews} reviews</span> : null}
                        </div>

                        <div style={{ marginTop: 12, fontSize: 13, color: '#cbd5e1' }}>{lead.prepSummary}</div>

                        {lead.crmStatus === 'synced' ? (
                          <div style={{ marginTop: 12, background: '#0f172a', border: '1px solid #1e3a5f', borderRadius: 10, padding: 12 }}>
                            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1.2 }}>CRM sync result</div>
                            <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <span style={tagStyle('#0ea5e9')}>contact {lead.crmContactId ? 'linked' : 'missing'}</span>
                              <span style={tagStyle(lead.crmOpportunityId ? '#10b981' : '#64748b')}>opportunity {lead.crmOpportunityId ? 'created' : 'not created'}</span>
                            </div>
                            <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
                              <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                                Contact ID: <span style={{ color: '#f8fafc' }}>{lead.crmContactId || 'Not available'}</span>
                              </div>
                              <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                                Opportunity ID: <span style={{ color: '#f8fafc' }}>{lead.crmOpportunityId || 'Not available'}</span>
                              </div>
                            </div>
                            <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {lead.crmContactId ? <button onClick={() => void copyValue(lead.crmContactId!, 'CRM contact ID')} style={chipButton}>Copy Contact ID</button> : null}
                              {lead.crmOpportunityId ? <button onClick={() => void copyValue(lead.crmOpportunityId!, 'CRM opportunity ID')} style={chipButton}>Copy Opportunity ID</button> : null}
                            </div>
                          </div>
                        ) : null}

                        <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button onClick={() => { setSelectedLeadId(lead.id); setTab('prep'); }} style={primaryButton}>Open Prep</button>
                          {!lead.socialsScraped && lead.website !== 'Not listed' ? <button onClick={() => scrapeSocials(lead)} style={secondaryButton}>Find Socials</button> : null}
                          {lead.crmStatus !== 'synced' ? <button onClick={() => markSyncedToCrm(lead)} style={secondaryButton}>Mark Synced to CRM</button> : null}
                          <a href={lead.apolloSearch} target="_blank" rel="noreferrer" style={linkButton}>Apollo</a>
                          <a href={lead.googleMapsUrl} target="_blank" rel="noreferrer" style={linkButton}>Maps</a>
                          <a href={`mailto:${lead.ownerEmail}`} style={linkButton}>Email</a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        ) : null}

        {tab === 'pipeline' ? (
          <div>
            {/* Bulk action bar */}
            {selectedLeadIds.size > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', background: '#0f2340', border: '1px solid #2a4a7f', borderRadius: 10, marginBottom: 16 }}>
                <span style={{ fontSize: 13, color: '#93c5fd', fontWeight: 600 }}>{selectedLeadIds.size} selected</span>
                <button onClick={() => void bulkSyncToCrm()} disabled={bulkSyncing} style={primaryButton}>
                  {bulkSyncing ? 'Syncing...' : 'Sync to CRM'}
                </button>
                <button onClick={() => setSelectedLeadIds(new Set())} style={secondaryButton}>Clear</button>
              </div>
            )}

            <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 16 }}>
              {STAGES.map((stage) => {
                const stageLeads = leads.filter((lead) => lead.stage === stage);
                const allSelected = stageLeads.length > 0 && stageLeads.every((l) => selectedLeadIds.has(l.id));
                return (
                  <div key={stage} style={{ minWidth: 200, flex: '0 0 200px' }}>
                    {/* Column header */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderBottom: `2px solid ${STAGE_COLORS[stage]}`, marginBottom: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={() => {
                            setSelectedLeadIds((prev) => {
                              const next = new Set(prev);
                              if (allSelected) stageLeads.forEach((l) => next.delete(l.id));
                              else stageLeads.forEach((l) => next.add(l.id));
                              return next;
                            });
                          }}
                          style={{ accentColor: '#3b82f6', width: 13, height: 13, cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#f1f5f9', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{stage}</span>
                      </div>
                      <span style={{ fontSize: 11, color: '#475569', background: '#1e293b', borderRadius: 10, padding: '1px 7px' }}>{stageLeads.length}</span>
                    </div>

                    {/* Cards */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {stageLeads.length === 0 ? (
                        <div style={{ fontSize: 11, color: '#334155', padding: '12px 4px', textAlign: 'center' }}>Empty</div>
                      ) : stageLeads.map((lead) => {
                        const selected = selectedLeadIds.has(lead.id);
                        return (
                          <div
                            key={lead.id}
                            style={{
                              background: selected ? '#0d1e38' : '#111827',
                              border: `1px solid ${selected ? '#3b82f6' : '#1e293b'}`,
                              borderLeft: `3px solid ${selected ? '#3b82f6' : STAGE_COLORS[stage]}`,
                              borderRadius: 8,
                              padding: '9px 10px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              cursor: 'pointer',
                            }}
                            onClick={() => {
                              setSelectedLeadIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(lead.id)) next.delete(lead.id); else next.add(lead.id);
                                return next;
                              });
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => {}}
                              onClick={(e) => e.stopPropagation()}
                              style={{ accentColor: '#3b82f6', width: 13, height: 13, cursor: 'pointer', flexShrink: 0 }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 12, color: '#f1f5f9', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lead.ownerName}</div>
                              <div style={{ fontSize: 11, color: '#60a5fa', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lead.company}</div>
                              <div style={{ fontSize: 10, color: '#475569', marginTop: 3 }}>{lead.revenue} · {lead.crmStatus === 'synced' ? <span style={{ color: '#34d399' }}>synced</span> : <span style={{ color: '#64748b' }}>not synced</span>}</div>
                            </div>
                            <button
                              onClick={(e) => { e.stopPropagation(); setSelectedLeadId(lead.id); setTab('prep'); }}
                              style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', fontSize: 14, padding: '2px 4px', flexShrink: 0 }}
                              title="Open prep"
                            >→</button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {tab === 'prep' ? (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: '0 0 6px', fontSize: 22, color: '#f1f5f9' }}>AI Prep Station</h2>
                <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>Review the next-ready lead, enrich it, and move it into outreach.</p>
              </div>
              <div style={{ minWidth: 360 }}>
                <label style={labelStyle}>Select lead</label>
                <select value={selectedLeadId} onChange={(e) => { setSelectedLeadId(e.target.value); setAiScript(''); setAiPitch(''); }} style={{ ...inputStyle, width: '100%' }}>
                  <option value="">-- Choose a lead --</option>
                  {workingQueue.map((lead) => <option key={lead.id} value={lead.id}>{lead.ownerName} — {lead.company}</option>)}
                </select>
              </div>
            </div>

            <div style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[
                ['all', `All queue (${prepQueue.length})`],
                ['ready', `Ready (${prepQueue.filter((lead) => lead.stage === 'Ready').length})`],
                ['contacted', `Contacted (${prepQueue.filter((lead) => lead.stage === 'Contacted').length})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setQueueFilter(id as 'all' | 'ready' | 'contacted')}
                  style={{
                    ...chipButton,
                    borderColor: queueFilter === id ? '#3b82f6' : '#334155',
                    color: queueFilter === id ? '#60a5fa' : '#cbd5e1',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {!selectedLead ? (
              <div style={{ textAlign: 'center', padding: '80px 0', color: '#475569' }}>
                Select a ready lead to review.
              </div>
            ) : (
              <div style={{ marginTop: 24, display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 20 }}>
                <div style={{ background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 22, fontWeight: 'bold', color: '#f8fafc' }}>{selectedLead.ownerName}</div>
                      <div style={{ fontSize: 13, color: '#60a5fa' }}>{selectedLead.ownerTitle} · {selectedLead.company}</div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{selectedLead.address}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                      <span style={tagStyle(STAGE_COLORS[selectedLead.stage])}>{selectedLead.stage}</span>
                      <span style={tagStyle('#0f766e')}>{selectedLead.enrichmentStatus} enrichment</span>
                    </div>
                  </div>

                  <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    {[
                      ['Revenue', selectedLead.revenue],
                      ['Phone', selectedLead.phone],
                      ['Website', selectedLead.website],
                      ['Email', selectedLead.ownerEmail],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <div style={labelStyle}>{label}</div>
                        <div style={{ fontSize: 14, color: '#e2e8f0', marginTop: 4 }}>{value}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ marginTop: 20 }}>
                    <div style={labelStyle}>Prep summary</div>
                    <div style={{ marginTop: 8, fontSize: 14, color: '#cbd5e1', lineHeight: 1.7 }}>{selectedLead.prepSummary}</div>
                  </div>

                  <div style={{ marginTop: 20 }}>
                    <div style={labelStyle}>Recommended outreach angle</div>
                    <div style={{ marginTop: 8, fontSize: 14, color: '#cbd5e1', lineHeight: 1.7 }}>{selectedLead.outreachAngle}</div>
                  </div>

                  <div style={{ marginTop: 20 }}>
                    <div style={labelStyle}>CRM sync result</div>
                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <span style={tagStyle(selectedLead.crmStatus === 'synced' ? '#0ea5e9' : selectedLead.crmStatus === 'ready-to-sync' ? '#38bdf8' : '#64748b')}>
                        {selectedLead.crmStatus === 'ready-to-sync' ? 'CRM ready' : selectedLead.crmStatus}
                      </span>
                      <span style={tagStyle(selectedLead.crmContactId ? '#0ea5e9' : '#64748b')}>contact {selectedLead.crmContactId ? 'linked' : 'missing'}</span>
                      <span style={tagStyle(selectedLead.crmOpportunityId ? '#10b981' : '#64748b')}>opportunity {selectedLead.crmOpportunityId ? 'created' : 'not created'}</span>
                    </div>
                    <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
                      <div style={{ fontSize: 13, color: '#cbd5e1' }}>
                        Contact ID: <span style={{ color: '#f8fafc' }}>{selectedLead.crmContactId || 'Not available yet'}</span>
                      </div>
                      <div style={{ fontSize: 13, color: '#cbd5e1' }}>
                        Opportunity ID: <span style={{ color: '#f8fafc' }}>{selectedLead.crmOpportunityId || 'Not available yet'}</span>
                      </div>
                    </div>
                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {selectedLead.crmContactId ? <button onClick={() => void copyValue(selectedLead.crmContactId!, 'CRM contact ID')} style={chipButton}>Copy Contact ID</button> : null}
                      {selectedLead.crmOpportunityId ? <button onClick={() => void copyValue(selectedLead.crmOpportunityId!, 'CRM opportunity ID')} style={chipButton}>Copy Opportunity ID</button> : null}
                    </div>
                  </div>

                  <div style={{ marginTop: 20 }}>
                    <div style={labelStyle}>Notes</div>
                    <textarea
                      value={selectedLead.notes}
                      onChange={(e) => updateLead(selectedLead.id, { notes: e.target.value })}
                      style={{ ...inputStyle, width: '100%', minHeight: 96, resize: 'vertical' }}
                    />
                  </div>

                  <div style={{ marginTop: 18, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => generateAI(selectedLead)} disabled={aiBusy} style={primaryButton}>
                      {aiBusy ? 'Generating…' : 'Generate Call Script + Pitch'}
                    </button>
                    {!selectedLead.socialsScraped && selectedLead.website !== 'Not listed' ? <button onClick={() => scrapeSocials(selectedLead)} style={secondaryButton}>Find Socials</button> : null}
                    <button onClick={() => markContacted(selectedLead)} style={secondaryButton}>Mark Contacted</button>
                    {selectedLead.crmStatus !== 'synced' ? <button onClick={() => markSyncedToCrm(selectedLead)} style={secondaryButton}>Mark Synced to CRM</button> : null}
                    <a href={selectedLead.apolloSearch} target="_blank" rel="noreferrer" style={linkButton}>Apollo</a>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div style={{ background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 20 }}>
                    <div style={labelStyle}>Default outreach email</div>
                    <div style={{ marginTop: 10, fontSize: 12, color: '#94a3b8' }}>Subject</div>
                    <div style={{ color: '#f8fafc', marginTop: 4 }}>{defaultEmail?.subject}</div>
                    <pre style={{ whiteSpace: 'pre-wrap', margin: '12px 0 0', fontSize: 13, color: '#e2e8f0', lineHeight: 1.7 }}>{defaultEmail?.body}</pre>
                    <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                      <button onClick={() => { if (defaultEmail) { navigator.clipboard.writeText(defaultEmail.body); showToast('Email copied.'); } }} style={chipButton}>Copy</button>
                      <a href={`mailto:${selectedLead.ownerEmail}?subject=${encodeURIComponent(defaultEmail?.subject || '')}&body=${encodeURIComponent(defaultEmail?.body || '')}`} style={linkButton}>Open Email App</a>
                    </div>
                  </div>

                  <div style={{ background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 20 }}>
                    <div style={labelStyle}>AI assets</div>
                    {!displayedScript ? (
                      <div style={{ marginTop: 12, color: '#475569', fontSize: 13 }}>Generate the call script and pitch when you want something more tailored than the default prep package.</div>
                    ) : (
                      <>
                        <div style={{ marginTop: 10, fontSize: 11, color: '#60a5fa', letterSpacing: 1.2, textTransform: 'uppercase' }}>Cold call script</div>
                        <pre style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0', fontSize: 13, color: '#e2e8f0', lineHeight: 1.7 }}>{displayedScript}</pre>
                        {displayedPitch ? (
                          <>
                            <div style={{ marginTop: 16, fontSize: 11, color: '#60a5fa', letterSpacing: 1.2, textTransform: 'uppercase' }}>Pitch</div>
                            <pre style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0', fontSize: 13, color: '#e2e8f0', lineHeight: 1.7 }}>{displayedPitch}</pre>
                          </>
                        ) : null}
                      </>
                    )}
                  </div>

                  <div style={{ background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 20 }}>
                    <div style={labelStyle}>Lead activity</div>
                    <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {selectedLead.activityLog.length === 0 ? (
                        <div style={{ color: '#475569', fontSize: 13 }}>No activity yet.</div>
                      ) : selectedLead.activityLog.map((entry) => (
                        <div key={entry.id} style={{ borderLeft: '2px solid #334155', paddingLeft: 12 }}>
                          <div style={{ fontSize: 12, color: '#f8fafc' }}>{entry.text}</div>
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>{new Date(entry.createdAt).toLocaleString()}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {tab === 'settings' ? (
          <div style={{ maxWidth: 760 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 22, color: '#f1f5f9' }}>Settings</h2>
            <p style={{ margin: '0 0 24px', color: '#64748b', fontSize: 14 }}>
              The best mode now is backend-powered search with browser fallback only when the backend is unavailable.
            </p>
            <div style={{ background: '#1e293b', border: '1px solid #7f1d1d', borderRadius: 12, padding: 18, color: '#fecaca', fontSize: 13, lineHeight: 1.7 }}>
              Real automation still requires the backend. The browser API key path should now be treated as fallback-only while you finish moving search, prep, and sync server-side.
            </div>
            <div style={{ marginTop: 20, background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 20 }}>
              <div style={labelStyle}>Backend health</div>
              <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(120px, 1fr))', gap: 10 }}>
                {[
                  ['DB', health?.services.db || (backendReady ? 'configured' : 'unknown')],
                  ['Redis', health?.services.redis || (backendReady ? 'missing' : 'unknown')],
                  ['Anthropic', health?.services.anthropic || (backendReady ? 'missing' : 'unknown')],
                  ['CRM', health?.services.crm || (backendReady ? 'missing' : 'unknown')],
                ].map(([label, value]) => (
                  <div key={label} style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: 12 }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.2, color: '#64748b', textTransform: 'uppercase' }}>{label}</div>
                    <div style={{ marginTop: 6, color: value === 'configured' ? '#34d399' : value === 'unknown' ? '#94a3b8' : '#f59e0b', fontSize: 13, fontWeight: 'bold' }}>{value}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 16, background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: 14 }}>
                <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1.2 }}>CRM sync diagnostics</div>
                <div style={{ marginTop: 8, color: '#e2e8f0', fontSize: 13, lineHeight: 1.6 }}>
                  {health?.diagnostics?.crm?.message || (backendReady ? 'No CRM diagnostics available yet.' : 'Backend is not connected.')}
                </div>
                {health?.diagnostics?.crm ? (
                  <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span style={tagStyle(health.diagnostics.crm.baseUrlConfigured ? '#0ea5e9' : '#64748b')}>base URL {health.diagnostics.crm.baseUrlConfigured ? 'set' : 'missing'}</span>
                    <span style={tagStyle(health.diagnostics.crm.authMode !== 'missing' ? '#0ea5e9' : '#64748b')}>auth {health.diagnostics.crm.authMode}</span>
                    <span style={tagStyle(health.diagnostics.crm.canReachCrm ? '#10b981' : '#64748b')}>reachability {health.diagnostics.crm.canReachCrm ? 'ok' : 'blocked'}</span>
                    <span style={tagStyle(health.diagnostics.crm.pipelineOk ? '#10b981' : '#64748b')}>pipeline {health.diagnostics.crm.pipelineOk ? 'ok' : 'missing'}</span>
                    <span style={tagStyle(health.diagnostics.crm.stageOk ? '#10b981' : '#64748b')}>stage {health.diagnostics.crm.stageOk ? 'ok' : 'missing'}</span>
                  </div>
                ) : null}
              </div>
            </div>

            <div style={{ marginTop: 20, background: '#0d1526', border: '1px solid #1a2f50', borderRadius: 12, padding: 20 }}>
              <div style={labelStyle}>Anthropic API key</div>
              <input
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Enter your Anthropic API key"
                style={{ ...inputStyle, width: '100%', marginTop: 8 }}
              />
              <div style={{ marginTop: 10, color: '#94a3b8', fontSize: 12 }}>
                Stored only in your browser via localStorage in this MVP.
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '10px 14px',
  background: '#0d1526',
  border: '1px solid #1e3a5f',
  borderRadius: 10,
  color: '#e2e8f0',
  fontSize: 14,
  boxSizing: 'border-box',
  outline: 'none',
  fontFamily: "'Inter', system-ui, sans-serif",
};

const primaryButton: React.CSSProperties = {
  padding: '10px 18px',
  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
  border: 'none',
  borderRadius: 10,
  color: 'white',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 600,
  letterSpacing: '0.2px',
  fontFamily: "'Inter', system-ui, sans-serif",
};

const secondaryButton: React.CSSProperties = {
  padding: '10px 16px',
  background: '#0d1526',
  border: '1px solid #1e3a5f',
  borderRadius: 10,
  color: '#94a3b8',
  cursor: 'pointer',
  fontSize: 13,
  fontFamily: "'Inter', system-ui, sans-serif",
};

const chipButton: React.CSSProperties = {
  padding: '6px 12px',
  background: '#0d1526',
  border: '1px solid #1e3a5f',
  borderRadius: 8,
  color: '#94a3b8',
  cursor: 'pointer',
  fontSize: 12,
  fontFamily: "'Inter', system-ui, sans-serif",
};

const linkButton: React.CSSProperties = {
  padding: '10px 16px',
  background: '#0d1526',
  border: '1px solid #1e3a5f',
  borderRadius: 10,
  color: '#64748b',
  textDecoration: 'none',
  fontSize: 13,
  display: 'inline-flex',
  alignItems: 'center',
  fontFamily: "'Inter', system-ui, sans-serif",
};

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  color: '#4a6fa5',
  letterSpacing: 1.8,
  textTransform: 'uppercase',
  fontWeight: 600,
};

function tagStyle(color: string): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '4px 10px',
    borderRadius: 999,
    background: `${color}18`,
    color,
    fontSize: 11,
    fontWeight: 500,
    border: `1px solid ${color}30`,
  };
}

export default App;
