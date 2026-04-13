import { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPatch, apiPost } from './api';

type TabId = 'leads' | 'pipeline' | 'prep' | 'settings';
type LeadStage = 'New' | 'Researching' | 'Ready' | 'Contacted' | 'Meeting' | 'Pitched' | 'Closed';
type PrepStatus = 'queued' | 'ready' | 'generated';
type EnrichmentStatus = 'pending' | 'partial' | 'complete';
type CrmStatus = 'review-needed' | 'approved-to-sync' | 'ready-to-sync' | 'synced' | 'rejected';

type ActivityEntry = {
  id: string;
  type: 'created' | 'search_run' | 'enriched' | 'prep_generated' | 'contacted' | 'synced' | 'website_audit' | 'profit_leak' | 'sequence_angles' | 'research_brief' | 'social_signals';
  text: string;
  createdAt: string;
};

type WebsiteAuditFinding = {
  category: string;
  label: string;
  evidence: string;
  severity: 'low' | 'medium' | 'high';
  confidence: number;
};

type WebsiteAuditSnapshot = {
  score: number;
  summary: string;
  findings: WebsiteAuditFinding[];
  leadCaptureScore: number;
  ctaClarityScore: number;
  trustSignalScore: number;
  bookingFrictionScore: number;
  bestFix: string;
  firstQuestion: string;
  generatedAt: string;
};

type ProfitLeakSignal = {
  type: string;
  label: string;
  evidence: string;
  businessImpact: string;
  severity: 'low' | 'medium' | 'high';
  confidence: number;
  firstQuestion: string;
  outreachAngle: string;
  generatedAt?: string;
};

type SequenceAngle = {
  key: string;
  title: string;
  oneLine: string;
  whyThisFits: string;
  opener: string;
  firstQuestion: string;
  confidence: number;
  generatedAt?: string;
};

type BusinessResearchBrief = {
  overview: string;
  businessModel: string;
  likelyConstraints: string[];
  whyContactNow: string;
  bestFirstQuestion: string;
  callPrepNotes: string[];
  suggestedNextStep: string;
  confidence: number;
  generatedAt: string;
};

type SignalSourceEvidence = {
  sourceType: 'website_scrape' | 'review_pattern' | 'contact_path';
  label: string;
  summary: string;
  confidence: number;
  url?: string;
};

type SignalScanRecord = {
  opportunityScore: number;
  painScore: number;
  fitScore: number;
  contactScore: number;
  timingScore: number;
  matchedReasons: string[];
  sourceSignals: SignalSourceEvidence[];
  scannedAt: string;
};

type SocialSignalPlatform = 'instagram' | 'facebook' | 'tiktok';

type SocialSignal = {
  platform: SocialSignalPlatform;
  label: string;
  summary: string;
  evidence: string;
  severity: 'low' | 'medium' | 'high';
  confidence: number;
};

type SocialSignalsSnapshot = {
  score: number;
  summary: string;
  bestPlatform: SocialSignalPlatform | 'none';
  signals: SocialSignal[];
  recommendedAngle: string;
  generatedAt: string;
};

type SignalScanPreview = {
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
  independentBusinessScore: number;
  independentBusinessReasons: string[];
  matchedReasons: string[];
  suppressionReasons: string[];
  sourceSignals: SignalSourceEvidence[];
};

type SignalScanSummary = {
  scanned: number;
  accepted: number;
  suppressed: number;
  acceptedItems: SignalScanPreview[];
  suppressedItems: SignalScanPreview[];
  topSuppressionReasons: Array<{ reason: string; count: number }>;
};

type RedditIntentRecord = {
  postId: string;
  subreddit: string;
  title: string;
  permalink: string;
  painSignals: string[];
  painSummary: string;
  intentScore: number;
  intentConfidence: number;
  matchScore: number;
  entityConfidence?: number;
  entityEvidence?: string[];
  matchedReasons: string[];
  createdAt: string;
};

type RedditIntentSummary = {
  scanned: number;
  resolved: number;
  unresolved: number;
  topMatches: Array<{
    company: string;
    subreddit: string;
    intentScore: number;
    matchScore: number;
    title: string;
    permalink: string;
    matchedReasons: string[];
  }>;
};

type QuoraIntentRecord = {
  questionId: string;
  title: string;
  snippet: string;
  url: string;
  painSignals: string[];
  painSummary: string;
  intentScore: number;
  confidence: number;
};

type CrossSourceIntel = {
  matchScore: number;
  entityConfidence?: number;
  entityEvidence?: string[];
  matchedReasons: string[];
  marketplace: {
    platform: 'doordash' | 'ubereats' | 'postmates';
    company: string;
    url: string;
    snippet: string;
    deliverySignalScore: number;
    matchedSignals: string[];
  } | null;
  socialDiscovery: {
    platform: 'instagram' | 'facebook' | 'tiktok';
    company: string;
    profileUrl: string;
    snippet: string;
    discoveryScore: number;
    matchedSignals: string[];
  } | null;
  resolvedAt: string;
};

type CrossSourceSummary = {
  scanned: number;
  resolved: number;
  topMatches: Array<{
    company: string;
    matchScore: number;
    matchedReasons: string[];
    hasReddit: boolean;
    hasQuora: boolean;
    hasMarketplace: boolean;
    hasSocialDiscovery: boolean;
  }>;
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
  websiteAudit?: WebsiteAuditSnapshot;
  websiteAuditScore?: number;
  profitLeakSignals?: ProfitLeakSignal[];
  primaryProfitLeak?: ProfitLeakSignal;
  profitLeakConfidence?: number;
  sequenceAngles?: SequenceAngle[];
  selectedSequenceAngle?: SequenceAngle;
  selectedSequenceAngleKey?: string;
  businessResearchBrief?: BusinessResearchBrief;
  signalScan?: SignalScanRecord;
  socialSignals?: SocialSignalsSnapshot;
  redditIntent?: RedditIntentRecord;
  quoraIntent?: QuoraIntentRecord;
  crossSourceIntel?: CrossSourceIntel;
  callScript?: string;
  pitch?: string;
  crmContactId?: string;
  crmOpportunityId?: string;
  reviewStatusReason?: string;
  reviewStatusNotes?: string;
  createdAt: string;
  updatedAt: string;
  lastContactedAt?: string;
  activityLog: ActivityEntry[];
};

type ToastTone = 'ok' | 'warn';

const STAGES: LeadStage[] = ['New', 'Researching', 'Ready', 'Contacted', 'Meeting', 'Pitched', 'Closed'];
const STAGE_COLORS: Record<LeadStage, string> = {
  New: '#2f6df6',
  Researching: '#6f84a3',
  Ready: '#16c784',
  Contacted: '#9b59b6',
  Meeting: '#f5a524',
  Pitched: '#14b8a6',
  Closed: '#16c784',
};

const STORAGE_KEYS = {
  leads: 'cc_acq_leads_v2',
  searches: 'cc_acq_saved_searches_v2',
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

function crmStatusLabel(status: CrmStatus) {
  if (status === 'synced') return '✓ Synced';
  if (status === 'approved-to-sync' || status === 'ready-to-sync') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  return 'Needs review';
}

function crmStatusTone(status: CrmStatus) {
  if (status === 'synced') return 'green';
  if (status === 'approved-to-sync' || status === 'ready-to-sync') return 'blue';
  if (status === 'rejected') return 'red';
  return 'amber';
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
  const [leads, setLeads] = useState<Lead[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [count, setCount] = useState(10);
  const [searching, setSearching] = useState(false);
  const [signalScanning, setSignalScanning] = useState(false);
  const [searchLabel, setSearchLabel] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<string>('');
  const [stageFilter, setStageFilter] = useState<'All' | LeadStage>('All');
  const [crmFilter, setCrmFilter] = useState<'all' | CrmStatus>('all');
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [queueFilter, setQueueFilter] = useState<'all' | 'ready' | 'contacted'>('all');
  const [toast, setToast] = useState<{ tone: ToastTone; message: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [intelBusy, setIntelBusy] = useState<string | null>(null);
  const [aiScript, setAiScript] = useState('');
  const [aiPitch, setAiPitch] = useState('');
  const [backendReady, setBackendReady] = useState(false);
  const [searchRuns, setSearchRuns] = useState<SearchRun[]>([]);
  const [health, setHealth] = useState<HealthDiagnostics | null>(null);
  const [signalFilters, setSignalFilters] = useState({
    minReviews: 80,
    minRating: 4.1,
    maxWebsiteAuditScore: 72,
    minOpportunityScore: 62,
    requireWebsite: true,
    requireOwnerEmail: false,
    excludeExistingQueue: true,
  });
  const [signalSummary, setSignalSummary] = useState<SignalScanSummary | null>(null);
  const [redditScanning, setRedditScanning] = useState(false);
  const [redditSummary, setRedditSummary] = useState<RedditIntentSummary | null>(null);
  const [crossSourceScanning, setCrossSourceScanning] = useState(false);
  const [crossSourceSummary, setCrossSourceSummary] = useState<CrossSourceSummary | null>(null);
  const [reviewReasonFilter, setReviewReasonFilter] = useState<'all' | 'chain' | 'bad-fit' | 'weak-contact' | 'low-confidence' | 'other'>('all');

  useEffect(() => {
    void hydrateFromBackend();
  }, []);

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

  function parseGeneratedAt(value?: string) {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  function latestIntelDate(lead: Lead) {
    const dates = [
      parseGeneratedAt(lead.websiteAudit?.generatedAt),
      parseGeneratedAt(lead.primaryProfitLeak?.generatedAt),
      parseGeneratedAt(lead.selectedSequenceAngle?.generatedAt),
      parseGeneratedAt(lead.businessResearchBrief?.generatedAt),
    ].filter(Boolean) as Date[];
    if (!dates.length) return null;
    return new Date(Math.max(...dates.map((date) => date.getTime())));
  }

  function needsIntelRefresh(lead: Lead) {
    const latest = latestIntelDate(lead);
    if (!latest) return true;
    return (Date.now() - latest.getTime()) / 86400000 > 30;
  }

  function intelRefreshMessage(lead: Lead) {
    if (!latestIntelDate(lead)) return `${lead.company} has no saved sales intelligence yet. Sync anyway?`;
    return `${lead.company}'s sales intelligence is over 30 days old or missing generated dates. Sync anyway?`;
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

      showToast('Backend connection is required for AI-powered search. Keep ANTHROPIC_API_KEY on the backend only.', 'warn');
      setTab('settings');
      return;
    } catch (error: any) {
      showToast(error?.message || 'Search failed.', 'warn');
    } finally {
      setSearching(false);
    }
  }

  async function runSignalScan(searchOverride?: SavedSearch) {
    const useIndustry = searchOverride?.industry ?? industry;
    const useLocation = searchOverride?.location ?? location;
    const useBusinessName = searchOverride?.businessName ?? businessName;
    const useCount = searchOverride?.count ?? count;

    if (!useIndustry.trim() || !useLocation.trim()) {
      showToast('Please enter an industry and location.', 'warn');
      return;
    }
    if (!backendReady) {
      showToast('Connect the backend before running signal scans.', 'warn');
      setTab('settings');
      return;
    }

    setSignalScanning(true);
    try {
      const result = await apiPost<{
        summary: SignalScanSummary;
        leadsInserted: number;
        leadsSkipped: number;
      }>('/api/search-jobs/run-signal-scan', {
        industry: useIndustry.trim(),
        location: useLocation.trim(),
        businessName: useBusinessName.trim(),
        leadCount: useCount,
        ...signalFilters,
        includeWebsiteSignals: true,
        includeReviewSignals: true,
      });

      const [leadData, runData] = await Promise.all([
        apiGet<{ items: Lead[] }>('/api/leads'),
        apiGet<{ items: SearchRun[] }>('/api/search-runs'),
      ]);
      setLeads(leadData.items || []);
      setSearchRuns(runData.items || []);
      setSignalSummary(result.summary || null);
      setSelectedLeadId((current) => current || leadData.items?.[0]?.id || '');
      setTab('leads');
      showToast(`Signal scan saved ${result.leadsInserted} qualified leads and suppressed ${result.leadsSkipped}.`);
    } catch (error: any) {
      showToast(error?.message || 'Signal scan failed.', 'warn');
    } finally {
      setSignalScanning(false);
    }
  }

  async function runRedditIntentScan(searchOverride?: SavedSearch) {
    const useIndustry = searchOverride?.industry ?? industry;
    const useLocation = searchOverride?.location ?? location;
    const useBusinessName = searchOverride?.businessName ?? businessName;
    const useCount = searchOverride?.count ?? count;

    if (!useIndustry.trim() || !useLocation.trim()) {
      showToast('Please enter an industry and location.', 'warn');
      return;
    }
    if (!backendReady) {
      showToast('Connect the backend before running Reddit scans.', 'warn');
      setTab('settings');
      return;
    }

    setRedditScanning(true);
    try {
      const result = await apiPost<{
        summary: RedditIntentSummary;
        leadsInserted: number;
        leadsSkipped: number;
      }>('/api/search-jobs/run-reddit-intent', {
        industry: useIndustry.trim(),
        location: useLocation.trim(),
        businessName: useBusinessName.trim(),
        leadCount: useCount,
      });

      const [leadData, runData] = await Promise.all([
        apiGet<{ items: Lead[] }>('/api/leads'),
        apiGet<{ items: SearchRun[] }>('/api/search-runs'),
      ]);
      setLeads(leadData.items || []);
      setSearchRuns(runData.items || []);
      setRedditSummary(result.summary || null);
      setSelectedLeadId((current) => current || leadData.items?.[0]?.id || '');
      showToast(`Reddit scan resolved ${result.leadsInserted} business matches and skipped ${result.leadsSkipped}.`);
    } catch (error: any) {
      showToast(error?.message || 'Reddit intent scan failed.', 'warn');
    } finally {
      setRedditScanning(false);
    }
  }

  async function runCrossSourceScan(searchOverride?: SavedSearch) {
    const useIndustry = searchOverride?.industry ?? industry;
    const useLocation = searchOverride?.location ?? location;
    const useBusinessName = searchOverride?.businessName ?? businessName;
    const useCount = searchOverride?.count ?? count;

    if (!useIndustry.trim() || !useLocation.trim()) {
      showToast('Please enter an industry and location.', 'warn');
      return;
    }
    if (!backendReady) {
      showToast('Connect the backend before running cross-source scans.', 'warn');
      setTab('settings');
      return;
    }

    setCrossSourceScanning(true);
    try {
      const result = await apiPost<{
        summary: CrossSourceSummary;
        leadsInserted: number;
        leadsSkipped: number;
      }>('/api/search-jobs/run-cross-source-scan', {
        industry: useIndustry.trim(),
        location: useLocation.trim(),
        businessName: useBusinessName.trim(),
        leadCount: useCount,
      });

      const [leadData, runData] = await Promise.all([
        apiGet<{ items: Lead[] }>('/api/leads'),
        apiGet<{ items: SearchRun[] }>('/api/search-runs'),
      ]);
      setLeads(leadData.items || []);
      setSearchRuns(runData.items || []);
      setCrossSourceSummary(result.summary || null);
      setSelectedLeadId((current) => current || leadData.items?.[0]?.id || '');
      showToast(`Cross-source scan merged ${result.leadsInserted} leads across unconventional sources.`);
    } catch (error: any) {
      showToast(error?.message || 'Cross-source scan failed.', 'warn');
    } finally {
      setCrossSourceScanning(false);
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

  function approveLeadForCrm(lead: Lead) {
    updateLead(lead.id, appendActivity({ ...lead, crmStatus: 'approved-to-sync' }, { type: 'synced', text: 'Approved for CRM sync after operator review.' }));
    showToast(`${lead.company} approved for CRM sync.`);
  }

  function classifyReviewReason(lead: Lead): Lead['reviewStatusReason'] {
    const scanReasons = lead.signalScan?.matchedReasons || [];
    const independentReasons = lead.signalScan && 'independentBusinessReasons' in (lead.signalScan as Record<string, unknown>)
      ? ((lead.signalScan as unknown as { independentBusinessReasons?: string[] }).independentBusinessReasons || [])
      : [];
    const lower = [...scanReasons, ...independentReasons, lead.notes || ''].join(' ').toLowerCase();
    if (/chain|franchise|corporate/.test(lower)) return 'chain';
    if (/contact|email|phone/.test(lower)) return 'weak-contact';
    if (/confidence|unclear|match/.test(lower)) return 'low-confidence';
    if (/fit|industry|geo|location/.test(lower)) return 'bad-fit';
    return 'other';
  }

  function rejectLeadForCrm(lead: Lead) {
    const suggested: NonNullable<Lead['reviewStatusReason']> = classifyReviewReason(lead) || 'other';
    const validReasons: NonNullable<Lead['reviewStatusReason']>[] = ['chain', 'bad-fit', 'weak-contact', 'low-confidence', 'other'];
    const input = window.prompt(
      `Reject ${lead.company} for CRM sync.\nEnter one reason: chain, bad-fit, weak-contact, low-confidence, other`,
      suggested,
    );
    if (input == null) return;
    const normalized = input.trim().toLowerCase();
    const reason = validReasons.find((value) => value === normalized) || suggested;
    updateLead(
      lead.id,
      appendActivity(
        { ...lead, crmStatus: 'rejected', reviewStatusReason: reason },
        { type: 'synced', text: `Rejected from CRM sync during operator review (${reason}).` },
      ),
    );
    showToast(`${lead.company} removed from CRM sync queue.`);
  }

  function canSyncLead(lead: Lead) {
    return lead.crmStatus === 'approved-to-sync' || lead.crmStatus === 'ready-to-sync';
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
    if (!canSyncLead(lead)) {
      showToast('Approve this lead for CRM first.', 'warn');
      return;
    }
    if (needsIntelRefresh(lead) && !window.confirm(intelRefreshMessage(lead))) {
      showToast('Sync paused. Refresh intelligence first.', 'warn');
      return;
    }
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
      if (!canSyncLead(lead)) {
        failed++;
        continue;
      }
      if (needsIntelRefresh(lead) && !window.confirm(intelRefreshMessage(lead))) {
        failed++;
        continue;
      }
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

  function bulkApproveForCrm() {
    if (selectedLeadIds.size === 0) return;
    setLeads((current) => {
      const nextLeads = current.map((lead) =>
        selectedLeadIds.has(lead.id) && lead.crmStatus !== 'synced'
          ? appendActivity({ ...lead, crmStatus: 'approved-to-sync' }, { type: 'synced', text: 'Approved for CRM sync in bulk review.' })
          : lead,
      );
      if (backendReady) {
        nextLeads.filter((lead) => selectedLeadIds.has(lead.id)).forEach((lead) => {
          void apiPatch(`/api/leads/${lead.id}`, lead).catch(() => {});
        });
      } else {
        save(STORAGE_KEYS.leads, nextLeads);
      }
      return nextLeads;
    });
    showToast(`${selectedLeadIds.size} leads approved for CRM sync.`);
  }

  function bulkRejectForCrm() {
    if (selectedLeadIds.size === 0) return;
    setLeads((current) => {
      const nextLeads = current.map((lead) =>
        selectedLeadIds.has(lead.id) && lead.crmStatus !== 'synced'
          ? appendActivity({ ...lead, crmStatus: 'rejected', reviewStatusReason: classifyReviewReason(lead) }, { type: 'synced', text: `Rejected from CRM sync in bulk review (${classifyReviewReason(lead)}).` })
          : lead,
      );
      if (backendReady) {
        nextLeads.filter((lead) => selectedLeadIds.has(lead.id)).forEach((lead) => {
          void apiPatch(`/api/leads/${lead.id}`, lead).catch(() => {});
        });
      } else {
        save(STORAGE_KEYS.leads, nextLeads);
      }
      return nextLeads;
    });
    showToast(`${selectedLeadIds.size} leads rejected from CRM sync.`);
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

      showToast('AI prep requires the backend so your Anthropic key stays server-side.', 'warn');
      setTab('settings');
      return;
    } catch (error: any) {
      showToast(error?.message || 'AI generation failed.', 'warn');
    } finally {
      setAiBusy(false);
    }
  }

  async function runLeadIntelligence<T extends { lead: Lead | null }>(lead: Lead, endpoint: string, busyLabel: string, successMessage: string) {
    if (!backendReady) {
      showToast('Connect the backend before running sales intelligence.', 'warn');
      setTab('settings');
      return null;
    }

    setIntelBusy(busyLabel);
    try {
      const result = await apiPost<T>(`/api/leads/${lead.id}/${endpoint}`, {});
      if (result.lead) {
        setLeads((current) => current.map((item) => item.id === lead.id ? result.lead as Lead : item));
        setSelectedLeadId(lead.id);
      }
      showToast(successMessage);
      return result;
    } catch (error: any) {
      showToast(error?.message || 'Sales intelligence failed.', 'warn');
      return null;
    } finally {
      setIntelBusy(null);
    }
  }

  function runWebsiteAudit(lead: Lead) {
    return runLeadIntelligence<{ lead: Lead | null; websiteAudit: WebsiteAuditSnapshot }>(
      lead,
      'audit-website',
      'website-audit',
      'Website audit saved.',
    );
  }

  function runProfitLeakSignals(lead: Lead) {
    return runLeadIntelligence<{ lead: Lead | null; primaryProfitLeak: ProfitLeakSignal; profitLeakSignals: ProfitLeakSignal[] }>(
      lead,
      'profit-leak-signals',
      'profit-leak',
      'Profit leak signals saved.',
    );
  }

  function runSocialSignals(lead: Lead) {
    return runLeadIntelligence<{ lead: Lead | null; socialSignals: SocialSignalsSnapshot }>(
      lead,
      'social-signals',
      'social-signals',
      'Social signal layer saved.',
    );
  }

  function runSequenceAngles(lead: Lead) {
    return runLeadIntelligence<{ lead: Lead | null; sequenceAngles: SequenceAngle[]; selectedSequenceAngle: SequenceAngle }>(
      lead,
      'sequence-angles',
      'sequence-angles',
      'Sequence angles generated.',
    );
  }

  function runResearchBrief(lead: Lead) {
    return runLeadIntelligence<{ lead: Lead | null; businessResearchBrief: BusinessResearchBrief }>(
      lead,
      'research-brief',
      'research-brief',
      'Research brief saved.',
    );
  }

  async function selectSequenceAngle(lead: Lead, angle: SequenceAngle) {
    const patch = {
      selectedSequenceAngle: angle,
      selectedSequenceAngleKey: angle.key,
      outreachAngle: angle.oneLine,
    };

    if (backendReady) {
      try {
        const result = await apiPatch<{ lead: Lead | null }>(`/api/leads/${lead.id}/selected-angle`, {
          selectedSequenceAngleKey: angle.key,
        });
        if (result.lead) {
          setLeads((current) => current.map((item) => item.id === lead.id ? result.lead as Lead : item));
        }
        showToast('Sequence angle selected.');
        return;
      } catch (error: any) {
        showToast(error?.message || 'Could not save selected angle.', 'warn');
      }
    }

    updateLead(lead.id, patch);
    showToast('Sequence angle selected locally.');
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
    if (reviewReasonFilter !== 'all' && lead.reviewStatusReason !== reviewReasonFilter) return false;
    return true;
  }), [leads, stageFilter, crmFilter, reviewReasonFilter]);

  const workingQueue = useMemo(() => prepQueue.filter((lead) => {
    if (queueFilter === 'ready') return lead.stage === 'Ready';
    if (queueFilter === 'contacted') return lead.stage === 'Contacted';
    return true;
  }), [prepQueue, queueFilter]);

  const defaultEmail = selectedLead ? buildDefaultEmail(selectedLead) : null;
  const displayedScript = aiScript || selectedLead?.callScript || '';
  const displayedPitch = aiPitch || selectedLead?.pitch || '';

  const prepQueue2 = prepQueue; // alias for filter counts

  async function bulkEnrich() {
    if (!backendReady) { showToast('Backend required for bulk enrich.', 'warn'); return; }
    setBulkSyncing(true);
    let done = 0;
    for (const id of Array.from(selectedLeadIds)) {
      const lead = leads.find((l) => l.id === id);
      if (!lead || lead.website === 'Not listed') continue;
      try {
        const result = await apiPost<{ lead: Lead | null; queued: boolean }>(`/api/leads/${lead.id}/enrich`, {});
        if (result.lead) setLeads((current) => current.map((item) => item.id === id ? result.lead as Lead : item));
        done++;
      } catch {}
    }
    setBulkSyncing(false);
    setSelectedLeadIds(new Set());
    showToast(`Enrich queued for ${done} leads.`);
  }

  function bulkMarkContacted() {
    const ids = Array.from(selectedLeadIds);
    ids.forEach((id) => {
      const lead = leads.find((l) => l.id === id);
      if (lead && lead.stage !== 'Contacted') markContacted(lead);
    });
    setSelectedLeadIds(new Set());
  }

  async function bulkGeneratePrep() {
    if (!backendReady) { showToast('Backend required for bulk prep.', 'warn'); return; }
    setBulkSyncing(true);
    let done = 0;
    for (const id of Array.from(selectedLeadIds)) {
      const lead = leads.find((l) => l.id === id);
      if (!lead) continue;
      try {
        const result = await apiPost<{ lead: Lead | null; callScript: string; pitch: string }>(`/api/leads/${lead.id}/generate-prep`, {});
        if (result.lead) setLeads((current) => current.map((item) => item.id === id ? result.lead as Lead : item));
        done++;
      } catch {}
    }
    setBulkSyncing(false);
    setSelectedLeadIds(new Set());
    showToast(`Prep generated for ${done} leads.`);
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#08111f', color: '#eef4ff', fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}>
      {toast ? (
        <div style={{
          position: 'fixed', top: 18, right: 18, zIndex: 999,
          padding: '11px 18px', borderRadius: 10,
          border: `1px solid ${toast.tone === 'ok' ? '#28466f' : '#7b3539'}`,
          background: toast.tone === 'ok' ? '#0d1e38' : '#2d1318',
          color: '#eef4ff', fontSize: 13, boxShadow: '0 6px 20px rgba(0,0,0,0.4)',
        }}>
          {toast.message}
        </div>
      ) : null}

      {/* Sidebar */}
      <aside style={{ width: 192, flexShrink: 0, background: '#060c18', borderRight: '1px solid #1b2b45', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '22px 16px 16px', borderBottom: '1px solid #1b2b45' }}>
          <div style={{ fontSize: 9, letterSpacing: 4, color: '#2f6df6', textTransform: 'uppercase', marginBottom: 5, fontWeight: 600 }}>Clarity Capital</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#eef4ff', letterSpacing: '-0.3px' }}>Acquisition Engine</div>
          <div style={{ marginTop: 12, background: '#0d1726', border: '1px solid #1b2b45', borderRadius: 8, padding: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 9, letterSpacing: 1.5, color: '#6f84a3', textTransform: 'uppercase', fontWeight: 600 }}>Ready</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#16c784', marginTop: 2 }}>{dashboardStats.ready}</div>
            </div>
            <div style={{ fontSize: 11, color: '#2f3c50', textAlign: 'right' }}>{leads.length}<br />total</div>
          </div>
        </div>
        <nav style={{ padding: '8px', flex: 1 }}>
          {([
            ['leads', 'Lead Finder'],
            ['pipeline', 'Pipeline'],
            ['prep', 'AI Prep'],
            ['settings', 'Settings'],
          ] as [TabId, string][]).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              style={{
                display: 'flex', alignItems: 'center',
                width: '100%', padding: '10px 12px',
                background: tab === id ? '#12365f' : 'transparent',
                border: `1px solid ${tab === id ? '#28466f' : 'transparent'}`,
                borderRadius: 8,
                color: tab === id ? '#67a2ff' : '#6f84a3',
                cursor: 'pointer', textAlign: 'left', fontSize: 13,
                fontWeight: tab === id ? 600 : 400, marginBottom: 2,
                fontFamily: "'Inter', system-ui, sans-serif",
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <div style={{ padding: '10px 16px', borderTop: '1px solid #1b2b45', fontSize: 11, color: '#2f3c50' }}>
          {leads.length} leads · {savedSearches.length} searches
        </div>
      </aside>

      <main style={{ flex: 1, padding: '16px', overflow: 'auto', background: '#08111f', minWidth: 0 }}>

        {/* ── LEAD FINDER ─────────────────────────── */}
        {tab === 'leads' ? (
          <div>

            {/* ── Header ── */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14, marginBottom: 14, flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#eef4ff' }}>Lead Finder</h2>
                  <span style={{
                    fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 6,
                    color: backendReady ? '#16c784' : '#f5a524',
                    background: backendReady ? '#0b2e22' : '#2e1e08',
                    border: `1px solid ${backendReady ? '#1b5e40' : '#6b4510'}`,
                  }}>{backendReady ? '● connected' : '● offline'}</span>
                </div>
                <div style={{ fontSize: 12, color: '#2f3c50', marginTop: 3 }}>{leads.length} total leads · {dashboardStats.ready} ready for outreach</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {([
                  ['Ready', dashboardStats.ready, '#16c784', '#0b2e22', '#1b5e40'],
                  ['Contacted', dashboardStats.contacted, '#9b59b6', '#1e1240', '#4a2a80'],
                  ['Synced', dashboardStats.synced, '#2f6df6', '#0d1e38', '#1e3a6e'],
                  ['Total', dashboardStats.total, '#4a5c6e', '#080f1c', '#1b2b45'],
                ] as [string, number, string, string, string][]).map(([label, value, fg, bg, border]) => (
                  <div key={label} style={{ background: bg, border: `1px solid ${border}`, borderRadius: 8, padding: '7px 14px', textAlign: 'center', minWidth: 54 }}>
                    <div style={{ fontSize: 9, letterSpacing: 1.3, color: fg, textTransform: 'uppercase', fontWeight: 700, opacity: 0.7 }}>{label}</div>
                    <div style={{ marginTop: 3, color: fg, fontSize: 19, fontWeight: 700, lineHeight: 1 }}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Search area ── */}
            <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 11, padding: '13px 14px', marginBottom: 10 }}>
              <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#2f3c50', textTransform: 'uppercase', fontWeight: 600, marginBottom: 9 }}>Find New Leads</div>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Industry (e.g. restaurants)" style={{ ...inputStyle, flex: '2 1 160px', padding: '8px 11px', fontSize: 13, background: '#070e1b', border: '1px solid #1a2b40' }} />
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location (e.g. Los Angeles)" style={{ ...inputStyle, flex: '2 1 140px', padding: '8px 11px', fontSize: 13, background: '#070e1b', border: '1px solid #1a2b40' }} />
                <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business name (optional)" style={{ ...inputStyle, flex: '2 1 150px', padding: '8px 11px', fontSize: 13, background: '#070e1b', border: '1px solid #1a2b40' }} />
                <select value={count} onChange={(e) => setCount(Number(e.target.value))} style={{ ...inputStyle, flex: '0 0 68px', padding: '8px', fontSize: 13, background: '#070e1b', border: '1px solid #1a2b40' }}>
                  {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <button onClick={() => findLeads()} disabled={searching} style={{ ...primaryButton, flex: '0 0 auto', padding: '8px 20px', fontSize: 13 }}>
                  {searching ? 'Searching…' : 'Find Leads'}
                </button>
                <button onClick={saveCurrentSearch} style={{ ...secondaryButton, flex: '0 0 auto', padding: '8px 13px', fontSize: 13, background: '#070e1b' }}>Save Search</button>
              </div>
              {savedSearches.length > 0 && (
                <div style={{ marginTop: 10, display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid #0e1a2a', paddingTop: 10 }}>
                  <span style={{ fontSize: 10, color: '#243044', letterSpacing: 1, textTransform: 'uppercase', fontWeight: 600, flexShrink: 0 }}>Saved searches</span>
                  {savedSearches.map((item) => (
                    <div key={item.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 0, background: '#070e1b', border: '1px solid #1a2b40', borderRadius: 6, overflow: 'hidden' }}>
                      <span style={{ fontSize: 11.5, color: '#7a95b8', padding: '4px 9px' }}>{item.label}</span>
                      <button onClick={() => applySearch(item)} style={{ background: 'none', border: 'none', borderLeft: '1px solid #1a2b40', color: '#4a5c6e', cursor: 'pointer', fontSize: 11, padding: '4px 8px' }}>load</button>
                      <button onClick={() => findLeads(item)} style={{ background: 'none', border: 'none', borderLeft: '1px solid #1a2b40', color: '#2f6df6', cursor: 'pointer', fontSize: 11, padding: '4px 8px', fontWeight: 600 }}>run ›</button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ background: '#071530', border: '1px solid #1e3a5f', borderRadius: 11, padding: '13px 14px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a8adf', textTransform: 'uppercase', fontWeight: 700, marginBottom: 5 }}>Signal Scan</div>
                  <div style={{ fontSize: 13, color: '#c8ddf8', fontWeight: 600 }}>Scrape websites, score visible friction, and only keep leads that clear your filters.</div>
                  <div style={{ fontSize: 11.5, color: '#6a8aaa', marginTop: 4, lineHeight: 1.5 }}>
                    This first pass uses website scraping plus review-pattern signals. Marketplace and public-intent sources can plug into the same scoring layer next.
                  </div>
                </div>
                <button onClick={() => void runSignalScan()} disabled={signalScanning} style={{ ...primaryButton, padding: '8px 18px', fontSize: 13, flexShrink: 0 }}>
                  {signalScanning ? 'Scanning…' : 'Run Signal Scan'}
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(120px, 1fr))', gap: 8, marginBottom: 10 }}>
                <div>
                  <div style={miniLabelStyle}>Min reviews</div>
                  <input type="number" value={signalFilters.minReviews} onChange={(e) => setSignalFilters((current) => ({ ...current, minReviews: Number(e.target.value) || 0 }))} style={{ ...inputStyle, padding: '7px 10px', fontSize: 12, background: '#08111f' }} />
                </div>
                <div>
                  <div style={miniLabelStyle}>Min rating</div>
                  <input type="number" step="0.1" value={signalFilters.minRating} onChange={(e) => setSignalFilters((current) => ({ ...current, minRating: Number(e.target.value) || 0 }))} style={{ ...inputStyle, padding: '7px 10px', fontSize: 12, background: '#08111f' }} />
                </div>
                <div>
                  <div style={miniLabelStyle}>Max website score</div>
                  <input type="number" value={signalFilters.maxWebsiteAuditScore} onChange={(e) => setSignalFilters((current) => ({ ...current, maxWebsiteAuditScore: Number(e.target.value) || 0 }))} style={{ ...inputStyle, padding: '7px 10px', fontSize: 12, background: '#08111f' }} />
                </div>
                <div>
                  <div style={miniLabelStyle}>Min opportunity score</div>
                  <input type="number" value={signalFilters.minOpportunityScore} onChange={(e) => setSignalFilters((current) => ({ ...current, minOpportunityScore: Number(e.target.value) || 0 }))} style={{ ...inputStyle, padding: '7px 10px', fontSize: 12, background: '#08111f' }} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {([
                  ['requireWebsite', 'Require website'],
                  ['requireOwnerEmail', 'Require owner email'],
                  ['excludeExistingQueue', 'Skip leads already in queue'],
                ] as Array<['requireWebsite' | 'requireOwnerEmail' | 'excludeExistingQueue', string]>).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setSignalFilters((current) => ({ ...current, [key]: !current[key] }))}
                    style={{
                      ...chipButton,
                      background: signalFilters[key] ? '#0d2648' : '#08111f',
                      borderColor: signalFilters[key] ? '#2f6df6' : '#1e2b3d',
                      color: signalFilters[key] ? '#9ec5ff' : '#5d7594',
                    }}
                  >
                    {signalFilters[key] ? '✓' : '○'} {label}
                  </button>
                ))}
              </div>

              {signalSummary ? (
                <div style={{ marginTop: 12, borderTop: '1px solid #10223b', paddingTop: 12, display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 10 }}>
                  <div style={{ background: '#08111f', border: '1px solid #11253f', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                      {([
                        ['Scanned', signalSummary.scanned, '#9fb0c9'],
                        ['Accepted', signalSummary.accepted, '#16c784'],
                        ['Suppressed', signalSummary.suppressed, '#f5a524'],
                      ] as Array<[string, number, string]>).map(([label, value, color]) => (
                        <div key={label} style={{ padding: '10px 12px', borderRight: label === 'Suppressed' ? 'none' : '1px solid #11253f' }}>
                          <div style={{ fontSize: 10, color: '#4a5c6e', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700 }}>{label}</div>
                          <div style={{ fontSize: 24, color, fontWeight: 800, marginTop: 3 }}>{value}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ borderTop: '1px solid #11253f', padding: '10px 12px' }}>
                      <div style={{ fontSize: 10, color: '#4a5c6e', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700, marginBottom: 8 }}>Top accepted leads</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {signalSummary.acceptedItems.slice(0, 3).map((item) => (
                          <div key={`${item.company}-${item.ownerName}`} style={{ background: '#091523', border: '1px solid #11253f', borderRadius: 8, padding: '9px 10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
                              <div>
                                <div style={{ fontSize: 13, color: '#ddeeff', fontWeight: 700 }}>{item.ownerName || item.company}</div>
                                <div style={{ fontSize: 11.5, color: '#4a7abf' }}>{item.company}</div>
                              </div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                <span style={pill(item.opportunityScore >= 75 ? 'green' : item.opportunityScore >= 62 ? 'amber' : 'neutral')}>score {item.opportunityScore}</span>
                                <span style={pill(item.independentBusinessScore >= 75 ? 'green' : item.independentBusinessScore >= 55 ? 'amber' : 'neutral')}>independent {item.independentBusinessScore}</span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 5 }}>
                              {item.matchedReasons.slice(0, 3).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                            </div>
                            <div style={{ fontSize: 11.5, color: '#6a8aaa', lineHeight: 1.45 }}>
                              {item.sourceSignals[0]?.summary || 'Qualified by stacked signal filters.'}
                            </div>
                            <div style={{ marginTop: 6, display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                              {item.independentBusinessReasons.slice(0, 2).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ background: '#08111f', border: '1px solid #11253f', borderRadius: 10, padding: '10px 12px' }}>
                    <div style={{ fontSize: 10, color: '#4a5c6e', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700, marginBottom: 8 }}>Suppression reasons</div>
                    {signalSummary.topSuppressionReasons.length ? (
                      <>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                          {signalSummary.topSuppressionReasons.map((item) => (
                            <div key={item.reason} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, background: '#091523', border: '1px solid #11253f', borderRadius: 8, padding: '8px 10px' }}>
                              <span style={{ fontSize: 12, color: '#b9cde8' }}>{item.reason}</span>
                              <span style={{ fontSize: 12, color: '#f5a524', fontWeight: 700 }}>{item.count}</span>
                            </div>
                          ))}
                        </div>
                        {signalSummary.suppressedItems.length ? (
                          <div style={{ marginTop: 10 }}>
                            <div style={{ fontSize: 10, color: '#4a5c6e', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700, marginBottom: 8 }}>Top suppressed leads</div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              {signalSummary.suppressedItems.slice(0, 3).map((item) => (
                                <div key={`${item.company}-${item.ownerName}-suppressed`} style={{ background: '#091523', border: '1px solid #11253f', borderRadius: 8, padding: '9px 10px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
                                    <div>
                                      <div style={{ fontSize: 13, color: '#ddeeff', fontWeight: 700 }}>{item.ownerName || item.company}</div>
                                      <div style={{ fontSize: 11.5, color: '#4a7abf' }}>{item.company}</div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                      <span style={pill('amber')}>score {item.opportunityScore}</span>
                                      <span style={pill(item.independentBusinessScore >= 55 ? 'amber' : 'neutral')}>independent {item.independentBusinessScore}</span>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 5 }}>
                                    {item.suppressionReasons.slice(0, 3).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                                  </div>
                                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                    {item.independentBusinessReasons.slice(0, 2).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <div style={{ fontSize: 12, color: '#6a8aaa', lineHeight: 1.5 }}>No suppression reasons yet. Run a scan to see why candidates were filtered out.</div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <div style={{ background: '#111022', border: '1px solid #33235f', borderRadius: 11, padding: '13px 14px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#a98cff', textTransform: 'uppercase', fontWeight: 700, marginBottom: 5 }}>Reddit Intent Scan</div>
                  <div style={{ fontSize: 13, color: '#e3dbff', fontWeight: 600 }}>Find public pain posts, then resolve them back to real businesses before they ever hit the queue.</div>
                  <div style={{ fontSize: 11.5, color: '#8a7bbb', marginTop: 4, lineHeight: 1.5 }}>
                    This is the first true unconventional source adapter. It pulls Reddit pain-language and matches it against discovered local businesses.
                  </div>
                </div>
                <button onClick={() => void runRedditIntentScan()} disabled={redditScanning} style={{ ...primaryButton, padding: '8px 18px', fontSize: 13, flexShrink: 0, background: '#6d4df7' }}>
                  {redditScanning ? 'Scanning Reddit…' : 'Run Reddit Scan'}
                </button>
              </div>

              {redditSummary ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: 10 }}>
                  <div style={{ background: '#0f0d1d', border: '1px solid #2d2250', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                      {([
                        ['Scanned', redditSummary.scanned, '#d6c9ff'],
                        ['Resolved', redditSummary.resolved, '#16c784'],
                        ['Unresolved', redditSummary.unresolved, '#f5a524'],
                      ] as Array<[string, number, string]>).map(([label, value, color]) => (
                        <div key={label} style={{ padding: '10px 12px', borderRight: label === 'Unresolved' ? 'none' : '1px solid #2d2250' }}>
                          <div style={{ fontSize: 10, color: '#7e71a8', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700 }}>{label}</div>
                          <div style={{ fontSize: 24, color, fontWeight: 800, marginTop: 3 }}>{value}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ borderTop: '1px solid #2d2250', padding: '10px 12px' }}>
                      <div style={{ fontSize: 10, color: '#7e71a8', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700, marginBottom: 8 }}>Top resolved pain posts</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {redditSummary.topMatches.slice(0, 3).map((item) => (
                          <div key={`${item.company}-${item.permalink}`} style={{ background: '#130f24', border: '1px solid #2d2250', borderRadius: 8, padding: '9px 10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
                              <div>
                                <div style={{ fontSize: 13, color: '#efe9ff', fontWeight: 700 }}>{item.company}</div>
                                <div style={{ fontSize: 11.5, color: '#a98cff' }}>r/{item.subreddit}</div>
                              </div>
                              <span style={pill(item.matchScore >= 60 ? 'green' : item.matchScore >= 40 ? 'amber' : 'neutral')}>match {item.matchScore}</span>
                            </div>
                            <div style={{ fontSize: 11.5, color: '#c5b9ee', lineHeight: 1.45, marginBottom: 5 }}>{item.title}</div>
                            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                              {item.matchedReasons.slice(0, 3).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ background: '#0f0d1d', border: '1px solid #2d2250', borderRadius: 10, padding: '10px 12px' }}>
                    <div style={{ fontSize: 10, color: '#7e71a8', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700, marginBottom: 8 }}>How resolution works</div>
                    <div style={{ fontSize: 12, color: '#c5b9ee', lineHeight: 1.6 }}>
                      We do not save raw Reddit posts as leads. The post has to resolve back to a likely business using company mention, token overlap, and location overlap before it gets added to the queue.
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <div style={{ background: '#102019', border: '1px solid #274a3a', borderRadius: 11, padding: '13px 14px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#5fd79e', textTransform: 'uppercase', fontWeight: 700, marginBottom: 5 }}>Cross-Source Scan</div>
                  <div style={{ fontSize: 13, color: '#d8ffea', fontWeight: 600 }}>Merge Quora, Reddit, DoorDash, Uber Eats, Postmates, Instagram, Facebook, and TikTok into one cleaner lead record.</div>
                  <div style={{ fontSize: 11.5, color: '#86b69b', marginTop: 4, lineHeight: 1.5 }}>
                    This is the broader resolver. It searches multiple public source layers, matches them to businesses, and writes one merged lead instead of fragmenting the queue.
                  </div>
                </div>
                <button onClick={() => void runCrossSourceScan()} disabled={crossSourceScanning} style={{ ...primaryButton, padding: '8px 18px', fontSize: 13, flexShrink: 0, background: '#1ea672' }}>
                  {crossSourceScanning ? 'Merging Sources…' : 'Run Cross-Source Scan'}
                </button>
              </div>

              {crossSourceSummary ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: 10 }}>
                  <div style={{ background: '#0d1712', border: '1px solid #274a3a', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)' }}>
                      {([
                        ['Scanned', crossSourceSummary.scanned, '#d7fce5'],
                        ['Resolved', crossSourceSummary.resolved, '#16c784'],
                      ] as Array<[string, number, string]>).map(([label, value, color]) => (
                        <div key={label} style={{ padding: '10px 12px', borderRight: label === 'Resolved' ? 'none' : '1px solid #274a3a' }}>
                          <div style={{ fontSize: 10, color: '#6a9b7d', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700 }}>{label}</div>
                          <div style={{ fontSize: 24, color, fontWeight: 800, marginTop: 3 }}>{value}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ borderTop: '1px solid #274a3a', padding: '10px 12px' }}>
                      <div style={{ fontSize: 10, color: '#6a9b7d', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700, marginBottom: 8 }}>Top merged leads</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {crossSourceSummary.topMatches.slice(0, 3).map((item) => (
                          <div key={item.company} style={{ background: '#111c16', border: '1px solid #274a3a', borderRadius: 8, padding: '9px 10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
                              <div style={{ fontSize: 13, color: '#effff6', fontWeight: 700 }}>{item.company}</div>
                              <span style={pill(item.matchScore >= 80 ? 'green' : item.matchScore >= 50 ? 'amber' : 'neutral')}>match {item.matchScore}</span>
                            </div>
                            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 5 }}>
                              {item.hasReddit ? <span style={pill('neutral')}>Reddit</span> : null}
                              {item.hasQuora ? <span style={pill('neutral')}>Quora</span> : null}
                              {item.hasMarketplace ? <span style={pill('neutral')}>Marketplace</span> : null}
                              {item.hasSocialDiscovery ? <span style={pill('neutral')}>Social</span> : null}
                            </div>
                            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                              {item.matchedReasons.slice(0, 3).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ background: '#0d1712', border: '1px solid #274a3a', borderRadius: 10, padding: '10px 12px' }}>
                    <div style={{ fontSize: 10, color: '#6a9b7d', textTransform: 'uppercase', letterSpacing: 1.1, fontWeight: 700, marginBottom: 8 }}>What this includes</div>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      {['Reddit intent', 'Quora intent', 'DoorDash', 'Uber Eats', 'Postmates', 'Instagram', 'Facebook', 'TikTok'].map((item) => (
                        <span key={item} style={pill('neutral')}>{item}</span>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* ── Recent runs ── */}
            {backendReady && searchRuns.length > 0 && (
              <div style={{ marginBottom: 10, background: '#070e1b', border: '1px solid #1a2b40', borderRadius: 9 }}>
                <div style={{ padding: '7px 13px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 10, color: '#243044', letterSpacing: 1.2, textTransform: 'uppercase', fontWeight: 600 }}>Recent Searches</span>
                  <span style={{ fontSize: 10.5, color: '#2f3c50' }}>— click any row to re-populate the form</span>
                </div>
                <div style={{ display: 'flex', gap: 0, overflowX: 'auto', padding: '6px 8px 8px' }}>
                  {searchRuns.slice(0, 6).map((run, idx) => {
                    const ok = run.status === 'completed';
                    const failed = run.status === 'failed';
                    const dotColor = ok ? '#16c784' : failed ? '#ef5350' : '#f5a524';
                    return (
                      <div
                        key={run.id}
                        onClick={() => { if (run.rawQuery?.industry) setIndustry(String(run.rawQuery.industry)); if (run.rawQuery?.location) setLocation(String(run.rawQuery.location)); }}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0,
                          padding: '6px 11px', borderRadius: 7, cursor: 'pointer', marginRight: 4,
                          background: 'transparent', border: '1px solid transparent',
                        }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = '#0b1422'; (e.currentTarget as HTMLDivElement).style.borderColor = '#1a2b40'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'transparent'; (e.currentTarget as HTMLDivElement).style.borderColor = 'transparent'; }}
                      >
                        <span style={{ fontSize: 9, color: dotColor }}>●</span>
                        <span style={{ fontSize: 12, color: '#9fb0c9', fontWeight: 500 }}>
                          {String(run.rawQuery?.industry || '?')} / {String(run.rawQuery?.location || '?')}
                        </span>
                        {run.rawQuery?.provider ? (
                          <span style={{ fontSize: 10, color: '#4a5c6e', background: '#0d1726', border: '1px solid #1b2b45', padding: '1px 6px', borderRadius: 4 }}>{String(run.rawQuery.provider)}</span>
                        ) : null}
                        <span style={{ fontSize: 11, color: ok ? '#16c784' : '#4a5c6e', fontWeight: 700 }}>
                          {ok ? `+${run.leadsInserted}` : failed ? 'failed' : 'running'}
                        </span>
                        {run.leadsSkipped > 0 ? <span style={{ fontSize: 10.5, color: '#2f3c50' }}>{run.leadsSkipped} skipped</span> : null}
                        {idx < Math.min(searchRuns.length, 6) - 1 && <span style={{ color: '#1a2b40', marginLeft: 4 }}>|</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── Bulk action bar ── */}
            {selectedLeadIds.size > 0 && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 0,
                marginBottom: 10, borderRadius: 10, overflow: 'hidden',
                border: '1px solid #1e3a6e', background: '#0a1830',
              }}>
                <div style={{ padding: '10px 16px', borderRight: '1px solid #1e3a6e', flexShrink: 0 }}>
                  <span style={{ fontSize: 13, color: '#eef4ff', fontWeight: 700 }}>{selectedLeadIds.size}</span>
                  <span style={{ fontSize: 12, color: '#4a6a9f', marginLeft: 5 }}>selected</span>
                </div>
                <div style={{ display: 'flex', gap: 6, padding: '8px 12px', flex: 1, flexWrap: 'wrap' }}>
                  <button onClick={() => void bulkEnrich()} disabled={bulkSyncing} style={{ ...bulkBtn, background: '#0d1e38', borderColor: '#1e3a6e', color: '#7abaff' }}>
                    {bulkSyncing ? '…' : 'Enrich'}
                  </button>
                  <button onClick={() => void bulkGeneratePrep()} disabled={bulkSyncing} style={{ ...bulkBtn, background: '#0d1e38', borderColor: '#1e3a6e', color: '#7abaff' }}>
                    {bulkSyncing ? '…' : 'Generate Prep'}
                  </button>
                  <button onClick={bulkApproveForCrm} disabled={bulkSyncing} style={{ ...bulkBtn, background: '#102233', borderColor: '#24508a', color: '#8cc1ff' }}>
                    Approve for CRM
                  </button>
                  <button onClick={bulkRejectForCrm} disabled={bulkSyncing} style={{ ...bulkBtn, background: '#301419', borderColor: '#7b3539', color: '#ff9ca3' }}>
                    Reject
                  </button>
                  <button onClick={() => void bulkSyncToCrm()} disabled={bulkSyncing} style={{ ...bulkBtn, background: '#0d1e38', borderColor: '#1e3a6e', color: '#7abaff' }}>
                    {bulkSyncing ? 'Syncing…' : 'Sync to CRM'}
                  </button>
                  <button onClick={bulkMarkContacted} disabled={bulkSyncing} style={{ ...bulkBtn, background: '#0d1e38', borderColor: '#1e3a6e', color: '#7abaff' }}>Mark Contacted</button>
                </div>
                <button onClick={() => setSelectedLeadIds(new Set())} style={{ padding: '10px 14px', background: 'none', border: 'none', borderLeft: '1px solid #1e3a6e', color: '#2f3c50', cursor: 'pointer', fontSize: 13, flexShrink: 0, fontFamily: "'Inter', system-ui, sans-serif" }}>✕</button>
              </div>
            )}

            {/* ── Filter bar ── */}
            <div style={{ display: 'flex', gap: 7, marginBottom: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value as 'All' | LeadStage)} style={{ ...inputStyle, padding: '6px 10px', fontSize: 12, background: '#070e1b', border: '1px solid #1a2b40' }}>
                <option value="All">All stages</option>
                {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={crmFilter} onChange={(e) => setCrmFilter(e.target.value as 'all' | CrmStatus)} style={{ ...inputStyle, padding: '6px 10px', fontSize: 12, background: '#070e1b', border: '1px solid #1a2b40' }}>
                <option value="all">All CRM states</option>
                <option value="review-needed">Needs review</option>
                <option value="approved-to-sync">Approved</option>
                <option value="ready-to-sync">CRM ready</option>
                <option value="synced">Synced</option>
                <option value="rejected">Rejected</option>
              </select>
              <select value={reviewReasonFilter} onChange={(e) => setReviewReasonFilter(e.target.value as typeof reviewReasonFilter)} style={{ ...inputStyle, padding: '6px 10px', fontSize: 12, background: '#070e1b', border: '1px solid #1a2b40' }}>
                <option value="all">All review reasons</option>
                <option value="chain">Chain / franchise</option>
                <option value="bad-fit">Bad fit</option>
                <option value="weak-contact">Weak contact path</option>
                <option value="low-confidence">Low confidence</option>
                <option value="other">Other</option>
              </select>
              {crmFilter === 'review-needed' ? (
                <span style={{ ...pill('amber'), marginLeft: 2 }}>Review queue active</span>
              ) : null}
              <button
                onClick={() => {
                  if (selectedLeadIds.size === filteredLeads.length && filteredLeads.length > 0) setSelectedLeadIds(new Set());
                  else setSelectedLeadIds(new Set(filteredLeads.map((l) => l.id)));
                }}
                style={{ ...chipButton, padding: '6px 12px', fontSize: 12, background: '#070e1b', border: '1px solid #1a2b40' }}
              >
                {selectedLeadIds.size === filteredLeads.length && filteredLeads.length > 0 ? 'Deselect All' : 'Select All'}
              </button>
              <span style={{ marginLeft: 'auto', fontSize: 11.5, color: '#2f3c50' }}>{filteredLeads.length} leads</span>
            </div>

            {/* ── Table ── */}
            {filteredLeads.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: '#4a5c6e', background: '#0b1422', border: '1px dashed #1a2b40', borderRadius: 10 }}>
                <div style={{ fontSize: 24, marginBottom: 10, opacity: 0.3 }}>🔍</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#4a5c6e' }}>No leads match the current filters</div>
                <div style={{ fontSize: 12, color: '#243044', marginTop: 4 }}>Try adjusting the stage or CRM filter above</div>
              </div>
            ) : (
              <div style={{ border: '1px solid #1a2b40', borderRadius: 10, overflow: 'hidden' }}>
                {/* Table header */}
                <div style={{ display: 'grid', gridTemplateColumns: '28px 1.4fr 95px 90px minmax(140px, 1.2fr) 160px auto', padding: '6px 13px', background: '#060c17', borderBottom: '1px solid #1a2b40', alignItems: 'center', gap: 0 }}>
                  <div />
                  <div style={thStyle}>Owner / Company</div>
                  <div style={thStyle}>Industry</div>
                  <div style={thStyle}>Revenue</div>
                  <div style={thStyle}>Outreach Angle</div>
                  <div style={thStyle}>Stage / CRM</div>
                  <div style={{ ...thStyle, textAlign: 'right' }}>Actions</div>
                </div>
                {filteredLeads.map((lead, i) => {
                  const selected = selectedLeadIds.has(lead.id);
                  const stageColor = STAGE_COLORS[lead.stage];
                  return (
                    <div
                      key={lead.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '28px 1.4fr 95px 90px minmax(140px, 1.2fr) 160px auto',
                        alignItems: 'center',
                        padding: '9px 13px',
                        background: selected ? '#0a1d38' : i % 2 === 0 ? '#0b1422' : '#09111e',
                        borderLeft: `3px solid ${selected ? '#2f6df6' : stageColor}`,
                        borderBottom: i < filteredLeads.length - 1 ? '1px solid #0e1a2a' : 'none',
                      }}
                    >
                      {/* Checkbox */}
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(e) => {
                          setSelectedLeadIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(lead.id); else next.delete(lead.id);
                            return next;
                          });
                        }}
                        style={{ accentColor: '#2f6df6', width: 13, height: 13, cursor: 'pointer' }}
                      />

                      {/* Identity */}
                      <div style={{ paddingRight: 10, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: '#ddeeff', fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.3 }}>
                          {lead.ownerName || lead.company || '—'}
                        </div>
                        {lead.ownerName && lead.company ? (
                          <div style={{ fontSize: 11.5, color: '#3d6a9f', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {lead.company}
                          </div>
                        ) : null}
                        {lead.rating ? (
                          <div style={{ fontSize: 10.5, color: '#7a6030', marginTop: 1 }}>★ {lead.rating}</div>
                        ) : null}
                      </div>

                      {/* Industry */}
                      <div style={{ fontSize: 11.5, color: '#4a5c6e', paddingRight: 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {lead.industry || '—'}
                      </div>

                      {/* Revenue */}
                      <div style={{ fontSize: 13, color: '#16c784', fontWeight: 700, whiteSpace: 'nowrap', letterSpacing: '-0.2px' }}>
                        {lead.revenue || <span style={{ color: '#243044', fontWeight: 400, fontSize: 11 }}>—</span>}
                      </div>

                      {/* Angle */}
                      <div style={{ paddingRight: 8, minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, color: '#6a8aaa', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.5 }}>
                          {lead.selectedSequenceAngle?.oneLine || lead.primaryProfitLeak?.outreachAngle || lead.outreachAngle || <span style={{ color: '#1e2d3f', fontStyle: 'italic' }}>No angle — run prep to generate</span>}
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                          {lead.websiteAudit ? (
                            <span style={pill(lead.websiteAudit.score >= 75 ? 'green' : lead.websiteAudit.score >= 55 ? 'amber' : 'red')}>audit {lead.websiteAudit.score}</span>
                          ) : null}
                          {lead.primaryProfitLeak ? (
                            <span style={pill('neutral')}>{lead.primaryProfitLeak.label}</span>
                          ) : null}
                        </div>
                      </div>

                      {/* Stage + CRM pills */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={pill(lead.stage === 'Ready' || lead.stage === 'Closed' ? 'green' : lead.stage === 'Meeting' || lead.stage === 'Pitched' ? 'amber' : lead.stage === 'Contacted' ? 'blue' : 'neutral')}>{lead.stage}</span>
                        <span style={pill(crmStatusTone(lead.crmStatus))}>{crmStatusLabel(lead.crmStatus)}</span>
                        {lead.reviewStatusReason ? <span style={pill('neutral')}>{lead.reviewStatusReason}</span> : null}
                      </div>

                      {/* Actions */}
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center', justifyContent: 'flex-end' }}>
                        <button onClick={() => { setSelectedLeadId(lead.id); setTab('prep'); }} style={rowActionBtn}>Prep →</button>
                        {lead.crmStatus !== 'synced' && lead.crmStatus !== 'approved-to-sync' && lead.crmStatus !== 'ready-to-sync' ? <button onClick={() => approveLeadForCrm(lead)} style={rowActionBtn}>Approve</button> : null}
                        {lead.crmStatus !== 'synced' && lead.crmStatus !== 'rejected' ? <button onClick={() => rejectLeadForCrm(lead)} style={{ ...rowActionBtn, color: '#ff9ca3', borderColor: '#7b3539' }}>Reject</button> : null}
                        {lead.crmStatus !== 'synced' ? <button onClick={() => markSyncedToCrm(lead)} style={rowActionBtn}>Sync</button> : null}
                        <a href={lead.apolloSearch} target="_blank" rel="noreferrer" style={rowLinkBtn}>Apollo ↗</a>
                        <a href={lead.googleMapsUrl} target="_blank" rel="noreferrer" style={rowLinkBtn}>Maps ↗</a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* ── PIPELINE ────────────────────────────── */}
        {tab === 'pipeline' ? (
          <div>
            {/* Header row */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#eef4ff' }}>Pipeline</h2>
                <div style={{ fontSize: 12, color: '#4a5c6e', marginTop: 3 }}>{leads.length} leads across {STAGES.filter(s => leads.some(l => l.stage === s)).length} stages</div>
              </div>
              {selectedLeadIds.size > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', background: '#0d1e38', border: '1px solid #28466f', borderRadius: 10 }}>
                  <span style={{ fontSize: 12, color: '#eef4ff', fontWeight: 600 }}>{selectedLeadIds.size} selected</span>
                  <div style={{ width: 1, height: 14, background: '#1b2b45' }} />
                  <button onClick={bulkApproveForCrm} style={bulkBtn}>Approve</button>
                  <button onClick={bulkRejectForCrm} style={{ ...bulkBtn, color: '#ff9ca3', borderColor: '#7b3539' }}>Reject</button>
                  <button onClick={() => void bulkSyncToCrm()} disabled={bulkSyncing} style={bulkBtn}>{bulkSyncing ? 'Syncing…' : 'Sync to CRM'}</button>
                  <button onClick={bulkMarkContacted} style={bulkBtn}>Mark Contacted</button>
                  <button onClick={() => setSelectedLeadIds(new Set())} style={{ ...bulkBtn, color: '#4a5c6e', borderColor: 'transparent' }}>✕ Clear</button>
                </div>
              )}
            </div>

            {/* Board */}
            <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 16, alignItems: 'flex-start' }}>
              {STAGES.map((stage) => {
                const stageLeads = leads.filter((l) => l.stage === stage);
                const syncedCount = stageLeads.filter((l) => l.crmStatus === 'synced').length;
                const unsyncedCount = stageLeads.length - syncedCount;
                const allSelected = stageLeads.length > 0 && stageLeads.every((l) => selectedLeadIds.has(l.id));
                const stageColor = STAGE_COLORS[stage];
                const stageEmptyHints: Record<LeadStage, string> = {
                  New: 'Run a search to find leads',
                  Researching: 'Leads move here during enrichment',
                  Ready: 'Enriched leads waiting for outreach',
                  Contacted: 'Leads you\'ve reached out to',
                  Meeting: 'Leads that booked a call',
                  Pitched: 'Leads that have heard the offer',
                  Closed: 'Won deals land here',
                };
                return (
                  <div key={stage} style={{ minWidth: 244, flex: '0 0 244px', background: '#09141f', border: '1px solid #1b2b45', borderRadius: 12, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    {/* Stage header */}
                    <div style={{ borderTop: `3px solid ${stageColor}`, background: '#070e1b', padding: '11px 12px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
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
                            style={{ accentColor: stageColor, width: 12, height: 12, cursor: 'pointer' }}
                          />
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#c8d8ee', textTransform: 'uppercase', letterSpacing: '1.2px' }}>{stage}</span>
                        </div>
                        <span style={{
                          fontSize: 11.5, fontWeight: 700,
                          color: stageLeads.length > 0 ? stageColor : '#2f3c50',
                          background: stageLeads.length > 0 ? `${stageColor}1a` : 'transparent',
                          border: `1px solid ${stageLeads.length > 0 ? `${stageColor}35` : '#1b2b45'}`,
                          borderRadius: 20, padding: '1px 9px',
                        }}>{stageLeads.length}</span>
                      </div>
                      {stageLeads.length > 0 ? (
                        <div style={{ display: 'flex', gap: 8 }}>
                          {syncedCount > 0 && <span style={{ fontSize: 10.5, color: '#16c784', display: 'flex', alignItems: 'center', gap: 3 }}><span style={{ fontSize: 8 }}>●</span>{syncedCount} synced</span>}
                          {unsyncedCount > 0 && <span style={{ fontSize: 10.5, color: '#4a5c6e', display: 'flex', alignItems: 'center', gap: 3 }}><span style={{ fontSize: 8 }}>●</span>{unsyncedCount} unsynced</span>}
                        </div>
                      ) : (
                        <div style={{ fontSize: 10.5, color: '#2f3c50' }}>{stageEmptyHints[stage]}</div>
                      )}
                    </div>

                    {/* Cards */}
                    <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                      {stageLeads.length === 0 ? (
                        <div style={{
                          margin: '4px 0', padding: '20px 12px', textAlign: 'center',
                          border: '1px dashed #1b2b45', borderRadius: 10,
                        }}>
                          <div style={{ fontSize: 18, marginBottom: 6 }}>
                            {stage === 'New' ? '🔍' : stage === 'Ready' ? '✅' : stage === 'Contacted' ? '📬' : stage === 'Meeting' ? '📅' : stage === 'Closed' ? '🏆' : '—'}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#2f3c50', fontWeight: 500 }}>Empty</div>
                        </div>
                      ) : stageLeads.map((lead) => {
                        const selected = selectedLeadIds.has(lead.id);
                        return (
                          <div
                            key={lead.id}
                            onClick={() => {
                              setSelectedLeadIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(lead.id)) next.delete(lead.id); else next.add(lead.id);
                                return next;
                              });
                            }}
                            style={{
                              background: selected ? '#0c1d36' : '#0b1422',
                              border: `1px solid ${selected ? '#2f6df6' : '#1a2b40'}`,
                              borderLeft: `3px solid ${selected ? '#2f6df6' : stageColor}`,
                              borderRadius: 9,
                              padding: '11px 11px 10px',
                              cursor: 'pointer',
                              transition: 'border-color 0.12s',
                            }}
                          >
                            {/* Owner + prep button */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6, marginBottom: 2 }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: 13, color: '#ddeeff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.3 }}>
                                  {lead.ownerName || '—'}
                                </div>
                                <div style={{ fontSize: 11.5, color: '#4a7abf', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {lead.company || '—'}
                                </div>
                              </div>
                              <button
                                onClick={(e) => { e.stopPropagation(); setSelectedLeadId(lead.id); setTab('prep'); }}
                                style={{
                                  background: 'none', border: '1px solid #1e3050', borderRadius: 6,
                                  color: '#4a7abf', cursor: 'pointer', fontSize: 12, padding: '3px 8px',
                                  flexShrink: 0, fontWeight: 600,
                                }}
                              >Prep →</button>
                            </div>

                            {/* Divider */}
                            <div style={{ height: 1, background: '#111d2e', margin: '9px 0' }} />

                            {/* Revenue + CRM */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 }}>
                              <span style={{ fontSize: 13, color: '#16c784', fontWeight: 700, letterSpacing: '-0.3px' }}>
                                {lead.revenue || <span style={{ color: '#2f3c50', fontWeight: 400, fontSize: 11 }}>No revenue</span>}
                              </span>
                              <span style={{
                                fontSize: 10.5, fontWeight: 600, padding: '2px 7px', borderRadius: 20,
                                color: crmStatusTone(lead.crmStatus) === 'green' ? '#16c784' : crmStatusTone(lead.crmStatus) === 'blue' ? '#2f6df6' : crmStatusTone(lead.crmStatus) === 'red' ? '#ff9ca3' : '#f5b44b',
                                background: crmStatusTone(lead.crmStatus) === 'green' ? '#16c78418' : crmStatusTone(lead.crmStatus) === 'blue' ? '#2f6df618' : crmStatusTone(lead.crmStatus) === 'red' ? '#ff9ca318' : '#f5b44b18',
                                border: `1px solid ${crmStatusTone(lead.crmStatus) === 'green' ? '#16c78430' : crmStatusTone(lead.crmStatus) === 'blue' ? '#2f6df630' : crmStatusTone(lead.crmStatus) === 'red' ? '#ff9ca330' : '#7a5319'}`,
                              }}>
                                {crmStatusLabel(lead.crmStatus)}
                              </span>
                            </div>

                            {/* Angle */}
                            {lead.outreachAngle ? (
                              <div style={{ fontSize: 11, color: '#7a95b8', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                {lead.outreachAngle}
                              </div>
                            ) : lead.prepSummary ? (
                              <div style={{ fontSize: 11, color: '#7a95b8', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                {lead.prepSummary}
                              </div>
                            ) : (
                              <div style={{ fontSize: 10.5, color: '#243044', fontStyle: 'italic' }}>No angle — generate prep to fill</div>
                            )}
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

        {/* ── AI PREP STATION ─────────────────────── */}
        {tab === 'prep' ? (
          <div>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 12, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: '0 0 3px', fontSize: 18, fontWeight: 700, color: '#eef4ff' }}>AI Prep Station</h2>
                <p style={{ margin: 0, color: '#4a5c6e', fontSize: 12 }}>Review the next-ready lead and move it into outreach.</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  {([
                    ['all', `All (${prepQueue2.length})`],
                    ['ready', `Ready (${prepQueue2.filter((l) => l.stage === 'Ready').length})`],
                    ['contacted', `Contacted (${prepQueue2.filter((l) => l.stage === 'Contacted').length})`],
                  ] as [string, string][]).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setQueueFilter(id as 'all' | 'ready' | 'contacted')}
                      style={{
                        padding: '5px 12px', borderRadius: 7,
                        border: `1px solid ${queueFilter === id ? '#28466f' : '#1b2b45'}`,
                        background: queueFilter === id ? '#101d32' : 'transparent',
                        color: queueFilter === id ? '#67a2ff' : '#4a5c6e',
                        cursor: 'pointer', fontSize: 12, fontWeight: queueFilter === id ? 600 : 400,
                        fontFamily: "'Inter', system-ui, sans-serif",
                      }}
                    >{label}</button>
                  ))}
                </div>
                <select value={selectedLeadId} onChange={(e) => { setSelectedLeadId(e.target.value); setAiScript(''); setAiPitch(''); }} style={{ ...inputStyle, fontSize: 12, padding: '6px 10px', minWidth: 240 }}>
                  <option value="">— Select a lead —</option>
                  {workingQueue.map((lead) => <option key={lead.id} value={lead.id}>{lead.ownerName || lead.company} — {lead.company}</option>)}
                </select>
              </div>
            </div>

            {!selectedLead ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '70px 0', background: '#0b1422', border: '1px dashed #1b2b45', borderRadius: 12 }}>
                <div style={{ fontSize: 28, marginBottom: 12, opacity: 0.4 }}>⚡</div>
                <div style={{ fontWeight: 600, fontSize: 14, color: '#9fb0c9' }}>No lead selected</div>
                <div style={{ fontSize: 12, color: '#2f3c50', marginTop: 5 }}>Pick a lead from the dropdown above to start prep</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 12, alignItems: 'start' }}>

                {/* ── LEFT COLUMN ── */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

                  {/* Lead identity block */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '14px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 17, fontWeight: 700, color: '#ddeeff', lineHeight: 1.2 }}>{selectedLead.ownerName || selectedLead.company}</div>
                        <div style={{ fontSize: 12.5, color: '#4a7abf', marginTop: 3 }}>
                          {[selectedLead.ownerTitle, selectedLead.company].filter(Boolean).join(' · ')}
                        </div>
                        {selectedLead.address ? <div style={{ fontSize: 11.5, color: '#2f3c50', marginTop: 3 }}>{selectedLead.address}</div> : null}
                      </div>
                      <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                        <span style={pill(selectedLead.stage === 'Ready' ? 'green' : selectedLead.stage === 'Contacted' ? 'blue' : 'neutral')}>{selectedLead.stage}</span>
                        <span style={pill('neutral')}>{selectedLead.enrichmentStatus}</span>
                      </div>
                    </div>
                    {/* Inline facts row */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '5px 12px', borderTop: '1px solid #111d2e', paddingTop: 10 }}>
                      {([
                        ['Revenue', selectedLead.revenue, '#16c784'],
                        ['Phone', selectedLead.phone, '#c8d8ee'],
                        ['Email', selectedLead.ownerEmail, '#c8d8ee'],
                        ['Website', selectedLead.website, '#c8d8ee'],
                      ] as [string, string, string][]).map(([label, value, color]) => (
                        <div key={label} style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
                          <span style={{ fontSize: 10, letterSpacing: 1, color: '#2f3c50', textTransform: 'uppercase', fontWeight: 600, flexShrink: 0, width: 52 }}>{label}</span>
                          <span style={{ fontSize: 12.5, color: value ? color : '#2f3c50', wordBreak: 'break-all' }}>{value || '—'}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Prep summary */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600, marginBottom: 7 }}>Prep Summary</div>
                    <div style={{ fontSize: 13, color: '#b0c4de', lineHeight: 1.65 }}>{selectedLead.prepSummary || <span style={{ color: '#2f3c50', fontStyle: 'italic' }}>No summary yet — generate prep to fill.</span>}</div>
                  </div>

                  {selectedLead.redditIntent ? (
                    <div style={{ background: '#1a1231', border: '1px solid #3d2c72', borderRadius: 10, padding: '12px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                        <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#b29cff', textTransform: 'uppercase', fontWeight: 700 }}>Reddit Intent Match</div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span style={pill(selectedLead.redditIntent.matchScore >= 60 ? 'green' : selectedLead.redditIntent.matchScore >= 40 ? 'amber' : 'neutral')}>match {selectedLead.redditIntent.matchScore}</span>
                          <span style={pill('blue')}>intent {selectedLead.redditIntent.intentScore}</span>
                          {selectedLead.redditIntent.entityConfidence != null ? <span style={pill('neutral')}>entity {selectedLead.redditIntent.entityConfidence}</span> : null}
                        </div>
                      </div>
                      <div style={{ fontSize: 12.5, color: '#efe9ff', fontWeight: 600, lineHeight: 1.5 }}>{selectedLead.redditIntent.title}</div>
                      <div style={{ fontSize: 11.5, color: '#bbaee4', marginTop: 4, lineHeight: 1.55 }}>{selectedLead.redditIntent.painSummary}</div>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                        <span style={pill('neutral')}>r/{selectedLead.redditIntent.subreddit}</span>
                        {selectedLead.redditIntent.painSignals.slice(0, 4).map((signal) => <span key={signal} style={pill('neutral')}>{signal}</span>)}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                        {selectedLead.redditIntent.matchedReasons.slice(0, 3).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                        <a href={selectedLead.redditIntent.permalink} target="_blank" rel="noreferrer" style={linkButton}>Open Reddit Post ↗</a>
                      </div>
                      {selectedLead.redditIntent.entityEvidence?.length ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                          {selectedLead.redditIntent.entityEvidence.slice(0, 3).map((evidence) => <span key={evidence} style={pill('neutral')}>{evidence}</span>)}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {selectedLead.crossSourceIntel ? (
                    <div style={{ background: '#102019', border: '1px solid #274a3a', borderRadius: 10, padding: '12px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                        <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#7ce0a8', textTransform: 'uppercase', fontWeight: 700 }}>Cross-Source Intel</div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span style={pill(selectedLead.crossSourceIntel.matchScore >= 80 ? 'green' : selectedLead.crossSourceIntel.matchScore >= 50 ? 'amber' : 'neutral')}>
                            match {selectedLead.crossSourceIntel.matchScore}
                          </span>
                          {selectedLead.crossSourceIntel.entityConfidence != null ? <span style={pill('neutral')}>entity {selectedLead.crossSourceIntel.entityConfidence}</span> : null}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                        {selectedLead.crossSourceIntel.matchedReasons.slice(0, 5).map((reason) => <span key={reason} style={pill('neutral')}>{reason}</span>)}
                      </div>
                      {selectedLead.crossSourceIntel.entityEvidence?.length ? (
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                          {selectedLead.crossSourceIntel.entityEvidence.slice(0, 3).map((evidence) => <span key={evidence} style={pill('neutral')}>{evidence}</span>)}
                        </div>
                      ) : null}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {selectedLead.quoraIntent ? <a href={selectedLead.quoraIntent.url} target="_blank" rel="noreferrer" style={linkButton}>Quora ↗</a> : null}
                        {selectedLead.crossSourceIntel.marketplace ? <a href={selectedLead.crossSourceIntel.marketplace.url} target="_blank" rel="noreferrer" style={linkButton}>{selectedLead.crossSourceIntel.marketplace.platform} ↗</a> : null}
                        {selectedLead.crossSourceIntel.socialDiscovery ? <a href={selectedLead.crossSourceIntel.socialDiscovery.profileUrl} target="_blank" rel="noreferrer" style={linkButton}>{selectedLead.crossSourceIntel.socialDiscovery.platform} ↗</a> : null}
                      </div>
                    </div>
                  ) : null}

                  {/* Outreach angle — prominent */}
                  <div style={{ background: '#071530', border: '1px solid #1e3a5f', borderLeft: '3px solid #2f6df6', borderRadius: 10, padding: '13px 16px' }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a8adf', textTransform: 'uppercase', fontWeight: 700, marginBottom: 8 }}>⚡ Recommended Outreach Angle</div>
                    <div style={{ fontSize: 13.5, color: '#c8ddf8', lineHeight: 1.7, fontWeight: 500 }}>
                      {selectedLead.outreachAngle || <span style={{ color: '#2f4060', fontWeight: 400, fontStyle: 'italic' }}>No angle yet — generate prep to fill.</span>}
                    </div>
                  </div>

                  {/* Website audit */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600 }}>Website Audit Snapshot</div>
                      <button
                        onClick={() => void runWebsiteAudit(selectedLead)}
                        disabled={intelBusy === 'website-audit' || selectedLead.website === 'Not listed'}
                        style={{ ...chipButton, padding: '3px 10px', fontSize: 11 }}
                      >
                        {intelBusy === 'website-audit' ? 'Auditing…' : selectedLead.website === 'Not listed' ? 'No website' : selectedLead.websiteAudit ? 'Refresh audit' : 'Run audit'}
                      </button>
                    </div>
                    {selectedLead.websiteAudit ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={pill(selectedLead.websiteAudit.score >= 75 ? 'green' : selectedLead.websiteAudit.score >= 55 ? 'amber' : 'red')}>
                            {selectedLead.websiteAudit.score}/100
                          </span>
                          <span style={{ fontSize: 12.5, color: '#9fb0c9', lineHeight: 1.55 }}>{selectedLead.websiteAudit.summary}</span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
                          {selectedLead.websiteAudit.findings.slice(0, 4).map((finding) => (
                            <div key={`${finding.category}-${finding.label}`} style={{ background: '#070e1b', border: '1px solid #111d2e', borderRadius: 8, padding: '8px 10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                <span style={{ fontSize: 12, color: '#c8d8ee', fontWeight: 700 }}>{finding.label}</span>
                                <span style={pill(finding.severity === 'high' ? 'red' : finding.severity === 'medium' ? 'amber' : 'neutral')}>{finding.severity}</span>
                              </div>
                              <div style={{ fontSize: 11.5, color: '#6a8aaa', lineHeight: 1.45 }}>{finding.evidence}</div>
                            </div>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: '#6f84a3', lineHeight: 1.55 }}>
                          <strong style={{ color: '#9fb0c9' }}>Best fix:</strong> {selectedLead.websiteAudit.bestFix}
                        </div>
                        <div style={{ fontSize: 12, color: '#6f84a3', lineHeight: 1.55 }}>
                          <strong style={{ color: '#9fb0c9' }}>First question:</strong> {selectedLead.websiteAudit.firstQuestion}
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#4a5c6e', lineHeight: 1.6 }}>
                        Run a website audit to spot conversion friction, trust gaps, and lead capture issues before outreach.
                      </div>
                    )}
                  </div>

                  {/* Profit leak signals */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600 }}>Profit Leak Signals</div>
                      <button
                        onClick={() => void runProfitLeakSignals(selectedLead)}
                        disabled={intelBusy === 'profit-leak'}
                        style={{ ...chipButton, padding: '3px 10px', fontSize: 11 }}
                      >
                        {intelBusy === 'profit-leak' ? 'Finding…' : selectedLead.primaryProfitLeak ? 'Refresh signals' : 'Find signals'}
                      </button>
                    </div>
                    {selectedLead.primaryProfitLeak ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ background: '#071530', border: '1px solid #1e3a5f', borderRadius: 8, padding: '10px 12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
                            <span style={{ fontSize: 13, color: '#ddeeff', fontWeight: 700 }}>{selectedLead.primaryProfitLeak.label}</span>
                            <span style={pill(selectedLead.primaryProfitLeak.severity === 'high' ? 'red' : selectedLead.primaryProfitLeak.severity === 'medium' ? 'amber' : 'neutral')}>{selectedLead.primaryProfitLeak.severity}</span>
                          </div>
                          <div style={{ fontSize: 12.5, color: '#9fb0c9', lineHeight: 1.55 }}>{selectedLead.primaryProfitLeak.businessImpact}</div>
                          <div style={{ fontSize: 11.5, color: '#6a8aaa', lineHeight: 1.5, marginTop: 6 }}>{selectedLead.primaryProfitLeak.evidence}</div>
                        </div>
                        <div style={{ fontSize: 12, color: '#6f84a3', lineHeight: 1.55 }}>
                          <strong style={{ color: '#9fb0c9' }}>First question:</strong> {selectedLead.primaryProfitLeak.firstQuestion}
                        </div>
                        {selectedLead.profitLeakSignals && selectedLead.profitLeakSignals.length > 1 ? (
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {selectedLead.profitLeakSignals.slice(1).map((item) => (
                              <span key={`${item.type}-${item.label}`} style={pill('neutral')}>{item.label}</span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#4a5c6e', lineHeight: 1.6 }}>
                        Generate signals after enrichment or website audit for a sharper read. A basic signal can still be created from industry, revenue band, reviews, and website status.
                      </div>
                    )}
                  </div>

                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600 }}>Social Signal Layer</div>
                      <button
                        onClick={() => void runSocialSignals(selectedLead)}
                        disabled={intelBusy === 'social-signals' || (!selectedLead.instagramUrl && !selectedLead.facebookUrl && !selectedLead.tiktokUrl)}
                        style={{ ...chipButton, padding: '3px 10px', fontSize: 11 }}
                      >
                        {intelBusy === 'social-signals'
                          ? 'Reading…'
                          : selectedLead.socialSignals
                            ? 'Refresh signals'
                            : (!selectedLead.instagramUrl && !selectedLead.facebookUrl && !selectedLead.tiktokUrl)
                              ? 'No socials'
                              : 'Read socials'}
                      </button>
                    </div>
                    {selectedLead.socialSignals ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={pill(selectedLead.socialSignals.score >= 70 ? 'green' : selectedLead.socialSignals.score >= 45 ? 'amber' : 'neutral')}>
                            {selectedLead.socialSignals.score}/100
                          </span>
                          <span style={pill(selectedLead.socialSignals.bestPlatform === 'instagram' ? 'blue' : selectedLead.socialSignals.bestPlatform === 'facebook' ? 'green' : selectedLead.socialSignals.bestPlatform === 'tiktok' ? 'amber' : 'neutral')}>
                            {selectedLead.socialSignals.bestPlatform === 'none' ? 'context only' : `${selectedLead.socialSignals.bestPlatform} strongest`}
                          </span>
                          <span style={{ fontSize: 12.5, color: '#9fb0c9', lineHeight: 1.55 }}>{selectedLead.socialSignals.summary}</span>
                        </div>
                        {selectedLead.socialSignals.signals.length ? (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
                            {selectedLead.socialSignals.signals.slice(0, 4).map((signal) => (
                              <div key={`${signal.platform}-${signal.label}`} style={{ background: '#070e1b', border: '1px solid #111d2e', borderRadius: 8, padding: '8px 10px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                  <span style={{ fontSize: 12, color: '#c8d8ee', fontWeight: 700 }}>{signal.label}</span>
                                  <span style={pill(signal.severity === 'high' ? 'red' : signal.severity === 'medium' ? 'amber' : 'neutral')}>{signal.platform}</span>
                                </div>
                                <div style={{ fontSize: 11.5, color: '#9fb0c9', lineHeight: 1.45, marginBottom: 4 }}>{signal.summary}</div>
                                <div style={{ fontSize: 11, color: '#6a8aaa', lineHeight: 1.4 }}>{signal.evidence}</div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        <div style={{ fontSize: 12, color: '#6f84a3', lineHeight: 1.55 }}>
                          <strong style={{ color: '#9fb0c9' }}>Recommended angle:</strong> {selectedLead.socialSignals.recommendedAngle}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {selectedLead.instagramUrl ? <a href={selectedLead.instagramUrl} target="_blank" rel="noreferrer" style={linkButton}>Instagram ↗</a> : null}
                          {selectedLead.facebookUrl ? <a href={selectedLead.facebookUrl} target="_blank" rel="noreferrer" style={linkButton}>Facebook ↗</a> : null}
                          {selectedLead.tiktokUrl ? <a href={selectedLead.tiktokUrl} target="_blank" rel="noreferrer" style={linkButton}>TikTok ↗</a> : null}
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#4a5c6e', lineHeight: 1.6 }}>
                        Use Instagram, Facebook, and TikTok as a social signal layer. This checks whether visible attention, promotion, and engagement are turning into a clear next step.
                      </div>
                    )}
                  </div>

                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600 }}>Social Signal Layer</div>
                      <button
                        onClick={() => void runSocialSignals(selectedLead)}
                        disabled={intelBusy === 'social-signals' || (!selectedLead.instagramUrl && !selectedLead.facebookUrl && !selectedLead.tiktokUrl)}
                        style={{ ...chipButton, padding: '3px 10px', fontSize: 11 }}
                      >
                        {intelBusy === 'social-signals'
                          ? 'Reading…'
                          : selectedLead.socialSignals
                            ? 'Refresh signals'
                            : (!selectedLead.instagramUrl && !selectedLead.facebookUrl && !selectedLead.tiktokUrl)
                              ? 'No socials'
                              : 'Read socials'}
                      </button>
                    </div>
                    {selectedLead.socialSignals ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={pill(selectedLead.socialSignals.score >= 70 ? 'green' : selectedLead.socialSignals.score >= 45 ? 'amber' : 'neutral')}>
                            {selectedLead.socialSignals.score}/100
                          </span>
                          <span style={pill(selectedLead.socialSignals.bestPlatform === 'instagram' ? 'blue' : selectedLead.socialSignals.bestPlatform === 'facebook' ? 'green' : selectedLead.socialSignals.bestPlatform === 'tiktok' ? 'amber' : 'neutral')}>
                            {selectedLead.socialSignals.bestPlatform === 'none' ? 'context only' : `${selectedLead.socialSignals.bestPlatform} strongest`}
                          </span>
                          <span style={{ fontSize: 12.5, color: '#9fb0c9', lineHeight: 1.55 }}>{selectedLead.socialSignals.summary}</span>
                        </div>
                        {selectedLead.socialSignals.signals.length ? (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
                            {selectedLead.socialSignals.signals.slice(0, 4).map((signal) => (
                              <div key={`${signal.platform}-${signal.label}`} style={{ background: '#070e1b', border: '1px solid #111d2e', borderRadius: 8, padding: '8px 10px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                  <span style={{ fontSize: 12, color: '#c8d8ee', fontWeight: 700 }}>{signal.label}</span>
                                  <span style={pill(signal.severity === 'high' ? 'red' : signal.severity === 'medium' ? 'amber' : 'neutral')}>{signal.platform}</span>
                                </div>
                                <div style={{ fontSize: 11.5, color: '#9fb0c9', lineHeight: 1.45, marginBottom: 4 }}>{signal.summary}</div>
                                <div style={{ fontSize: 11, color: '#6a8aaa', lineHeight: 1.4 }}>{signal.evidence}</div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        <div style={{ fontSize: 12, color: '#6f84a3', lineHeight: 1.55 }}>
                          <strong style={{ color: '#9fb0c9' }}>Recommended angle:</strong> {selectedLead.socialSignals.recommendedAngle}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {selectedLead.instagramUrl ? <a href={selectedLead.instagramUrl} target="_blank" rel="noreferrer" style={linkButton}>Instagram ↗</a> : null}
                          {selectedLead.facebookUrl ? <a href={selectedLead.facebookUrl} target="_blank" rel="noreferrer" style={linkButton}>Facebook ↗</a> : null}
                          {selectedLead.tiktokUrl ? <a href={selectedLead.tiktokUrl} target="_blank" rel="noreferrer" style={linkButton}>TikTok ↗</a> : null}
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#4a5c6e', lineHeight: 1.6 }}>
                        Use Instagram, Facebook, and TikTok as a social signal layer. This checks whether visible attention, promotion, and engagement are turning into a clear next step.
                      </div>
                    )}
                  </div>

                  {/* Sequence angles */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600 }}>Sequence Angle Generator</div>
                      <button
                        onClick={() => void runSequenceAngles(selectedLead)}
                        disabled={intelBusy === 'sequence-angles'}
                        style={{ ...chipButton, padding: '3px 10px', fontSize: 11 }}
                      >
                        {intelBusy === 'sequence-angles' ? 'Generating…' : selectedLead.sequenceAngles?.length ? 'Refresh angles' : 'Generate angles'}
                      </button>
                    </div>
                    {selectedLead.sequenceAngles?.length ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                        {selectedLead.sequenceAngles.map((angle) => {
                          const isSelected = selectedLead.selectedSequenceAngleKey === angle.key || selectedLead.selectedSequenceAngle?.key === angle.key;
                          return (
                            <div key={angle.key} style={{ background: isSelected ? '#071530' : '#070e1b', border: `1px solid ${isSelected ? '#1e3a5f' : '#111d2e'}`, borderRadius: 8, padding: '9px 11px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginBottom: 5 }}>
                                <span style={{ fontSize: 12.5, color: '#ddeeff', fontWeight: 700 }}>{angle.title}</span>
                                <button onClick={() => void selectSequenceAngle(selectedLead, angle)} style={{ ...chipButton, padding: '2px 8px', fontSize: 10.5 }}>
                                  {isSelected ? 'Selected' : 'Use'}
                                </button>
                              </div>
                              <div style={{ fontSize: 12, color: '#9fb0c9', lineHeight: 1.5 }}>{angle.oneLine}</div>
                              <div style={{ fontSize: 11.5, color: '#536d8c', lineHeight: 1.45, marginTop: 5 }}>{angle.whyThisFits}</div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#4a5c6e', lineHeight: 1.6 }}>
                        Generate a few founder-to-founder outreach angles, then choose the one that should drive the sequence and CRM sync.
                      </div>
                    )}
                  </div>

                  {/* Research brief */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600 }}>Business Research Brief</div>
                      <button
                        onClick={() => void runResearchBrief(selectedLead)}
                        disabled={intelBusy === 'research-brief'}
                        style={{ ...chipButton, padding: '3px 10px', fontSize: 11 }}
                      >
                        {intelBusy === 'research-brief' ? 'Writing…' : selectedLead.businessResearchBrief ? 'Refresh brief' : 'Generate brief'}
                      </button>
                    </div>
                    {selectedLead.businessResearchBrief ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ fontSize: 12.5, color: '#b0c4de', lineHeight: 1.6 }}>{selectedLead.businessResearchBrief.overview}</div>
                        <div style={{ background: '#070e1b', border: '1px solid #111d2e', borderRadius: 8, padding: '9px 11px' }}>
                          <div style={{ fontSize: 10, color: '#2f6df6', letterSpacing: 1.1, textTransform: 'uppercase', fontWeight: 700, marginBottom: 5 }}>Best First Question</div>
                          <div style={{ fontSize: 12.5, color: '#c8d8ee', lineHeight: 1.5 }}>{selectedLead.businessResearchBrief.bestFirstQuestion}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {selectedLead.businessResearchBrief.callPrepNotes.slice(0, 3).map((note) => (
                            <div key={note} style={{ fontSize: 11.5, color: '#6a8aaa', lineHeight: 1.45 }}>• {note}</div>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: '#6f84a3', lineHeight: 1.55 }}>
                          <strong style={{ color: '#9fb0c9' }}>Next step:</strong> {selectedLead.businessResearchBrief.suggestedNextStep}
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#4a5c6e', lineHeight: 1.6 }}>
                        Generate a concise research brief once enrichment, signals, or a selected angle exists. If data is thin, it will be framed as assumption-based.
                      </div>
                    )}
                  </div>

                  {/* CRM Sync status */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600, marginBottom: 10 }}>CRM Sync</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      {needsIntelRefresh(selectedLead) && selectedLead.crmStatus !== 'synced' ? (
                        <div style={{ padding: '8px 10px', background: '#2f2410', border: '1px solid #6b4b18', borderRadius: 7, color: '#ffcc66', fontSize: 11.5, lineHeight: 1.45 }}>
                          Refresh intelligence before syncing if this lead will drive a new sequence or call. You can still sync, but the CRM will label this as stale or assumption-based.
                        </div>
                      ) : null}
                      {/* Overall status row */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 10px', background: '#070e1b', borderRadius: 7, border: '1px solid #111d2e' }}>
                        <span style={{ fontSize: 12, color: '#6f84a3' }}>Status</span>
                        <span style={pill(crmStatusTone(selectedLead.crmStatus))}>
                          {crmStatusLabel(selectedLead.crmStatus)}
                        </span>
                      </div>
                      {/* Contact ID row */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 10px', background: '#070e1b', borderRadius: 7, border: '1px solid #111d2e' }}>
                        <span style={{ fontSize: 12, color: '#6f84a3' }}>Contact ID</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {selectedLead.crmContactId
                            ? <><code style={{ fontSize: 11.5, color: '#9fb0c9', background: '#0d1726', padding: '2px 7px', borderRadius: 4 }}>{selectedLead.crmContactId}</code>
                              <button onClick={() => void copyValue(selectedLead.crmContactId!, 'CRM contact ID')} style={{ ...chipButton, padding: '2px 8px', fontSize: 11 }}>copy</button></>
                            : <span style={{ fontSize: 11.5, color: '#2f3c50' }}>—</span>}
                        </div>
                      </div>
                      {/* Opportunity ID row */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 10px', background: '#070e1b', borderRadius: 7, border: '1px solid #111d2e' }}>
                        <span style={{ fontSize: 12, color: '#6f84a3' }}>Opportunity ID</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {selectedLead.crmOpportunityId
                            ? <><code style={{ fontSize: 11.5, color: '#9fb0c9', background: '#0d1726', padding: '2px 7px', borderRadius: 4 }}>{selectedLead.crmOpportunityId}</code>
                              <button onClick={() => void copyValue(selectedLead.crmOpportunityId!, 'CRM opportunity ID')} style={{ ...chipButton, padding: '2px 8px', fontSize: 11 }}>copy</button></>
                            : <span style={{ fontSize: 11.5, color: '#2f3c50' }}>—</span>}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Notes */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600, marginBottom: 7 }}>Notes</div>
                    <textarea
                      value={selectedLead.notes}
                      onChange={(e) => updateLead(selectedLead.id, { notes: e.target.value })}
                      style={{ ...inputStyle, width: '100%', minHeight: 72, resize: 'vertical', fontSize: 12.5, padding: '9px 11px', background: '#070e1b', border: '1px solid #111d2e' }}
                    />
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', paddingBottom: 4 }}>
                    <button onClick={() => generateAI(selectedLead)} disabled={aiBusy} style={primaryButton}>
                      {aiBusy ? 'Generating…' : '⚡ Generate Script + Pitch'}
                    </button>
                    <button onClick={() => markContacted(selectedLead)} style={secondaryButton}>Mark Contacted</button>
                    {selectedLead.crmStatus !== 'synced' && selectedLead.crmStatus !== 'approved-to-sync' && selectedLead.crmStatus !== 'ready-to-sync' ? <button onClick={() => approveLeadForCrm(selectedLead)} style={secondaryButton}>Approve for CRM</button> : null}
                    {selectedLead.crmStatus !== 'synced' && selectedLead.crmStatus !== 'rejected' ? <button onClick={() => rejectLeadForCrm(selectedLead)} style={{ ...secondaryButton, color: '#ff9ca3', borderColor: '#7b3539' }}>Reject</button> : null}
                    {selectedLead.crmStatus !== 'synced' ? <button onClick={() => markSyncedToCrm(selectedLead)} style={secondaryButton}>Sync to CRM</button> : null}
                    {!selectedLead.socialsScraped && selectedLead.website !== 'Not listed' ? <button onClick={() => scrapeSocials(selectedLead)} style={secondaryButton}>Find Socials</button> : null}
                    <a href={selectedLead.apolloSearch} target="_blank" rel="noreferrer" style={linkButton}>Apollo ↗</a>
                  </div>
                </div>

                {/* ── RIGHT COLUMN ── */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

                  {/* Email draft */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, overflow: 'hidden' }}>
                    {/* Email chrome header */}
                    <div style={{ padding: '10px 14px', borderBottom: '1px solid #111d2e', background: '#070e1b', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600 }}>Outreach Email</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => { if (defaultEmail) { void navigator.clipboard.writeText(defaultEmail.body); showToast('Email copied.'); } }} style={{ ...chipButton, padding: '3px 10px', fontSize: 11 }}>Copy</button>
                        <a href={`mailto:${selectedLead.ownerEmail}?subject=${encodeURIComponent(defaultEmail?.subject || '')}&body=${encodeURIComponent(defaultEmail?.body || '')}`} style={{ ...chipButton, textDecoration: 'none', padding: '3px 10px', fontSize: 11, display: 'inline-flex', alignItems: 'center' }}>Open in Mail ↗</a>
                      </div>
                    </div>
                    {/* Email meta rows */}
                    <div style={{ borderBottom: '1px solid #0e1a2a' }}>
                      {([
                        ['To', selectedLead.ownerEmail || selectedLead.company || '—'],
                        ['Subject', defaultEmail?.subject || '—'],
                      ] as [string, string][]).map(([label, value]) => (
                        <div key={label} style={{ display: 'flex', gap: 0, alignItems: 'baseline', padding: '7px 14px', borderBottom: '1px solid #0e1a2a' }}>
                          <span style={{ fontSize: 11, color: '#2f3c50', fontWeight: 600, width: 56, flexShrink: 0, textTransform: 'uppercase', letterSpacing: 0.8 }}>{label}</span>
                          <span style={{ fontSize: label === 'Subject' ? 13 : 12.5, color: label === 'Subject' ? '#ddeeff' : '#7a95b8', fontWeight: label === 'Subject' ? 600 : 400 }}>{value}</span>
                        </div>
                      ))}
                    </div>
                    {/* Body */}
                    <div style={{ padding: '13px 14px', fontSize: 13, color: '#b8cfe8', lineHeight: 1.75, whiteSpace: 'pre-wrap', fontFamily: "'Inter', system-ui, sans-serif", textAlign: 'left' }}>
                      {defaultEmail?.body}
                    </div>
                  </div>

                  {/* AI Assets */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '14px' }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600, marginBottom: 10 }}>AI Assets</div>
                    {!displayedScript ? (
                      <div style={{ border: '1px dashed #1a2b40', borderRadius: 8, padding: '20px 16px', textAlign: 'center' }}>
                        <div style={{ fontSize: 22, marginBottom: 8, opacity: 0.35 }}>🤖</div>
                        <div style={{ fontSize: 12.5, color: '#4a5c6e', fontWeight: 500 }}>No script generated yet</div>
                        <div style={{ fontSize: 11.5, color: '#243044', marginTop: 5, lineHeight: 1.5 }}>Hit <strong style={{ color: '#4a6a9f' }}>Generate Script + Pitch</strong> to build a cold call script and outreach pitch for this lead.</div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div>
                          <div style={{ fontSize: 10, color: '#2f6df6', letterSpacing: 1.2, textTransform: 'uppercase', fontWeight: 700, marginBottom: 7 }}>Cold Call Script</div>
                          <div style={{ background: '#070e1b', border: '1px solid #111d2e', borderRadius: 8, padding: '11px 13px' }}>
                            <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 12.5, color: '#b8cfe8', lineHeight: 1.7, fontFamily: "'Inter', system-ui, sans-serif" }}>{displayedScript}</pre>
                          </div>
                        </div>
                        {displayedPitch ? (
                          <div>
                            <div style={{ fontSize: 10, color: '#2f6df6', letterSpacing: 1.2, textTransform: 'uppercase', fontWeight: 700, marginBottom: 7 }}>Pitch</div>
                            <div style={{ background: '#070e1b', border: '1px solid #111d2e', borderRadius: 8, padding: '11px 13px' }}>
                              <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 12.5, color: '#b8cfe8', lineHeight: 1.7, fontFamily: "'Inter', system-ui, sans-serif" }}>{displayedPitch}</pre>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Activity timeline */}
                  <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 10, padding: '14px' }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.3, color: '#4a5c6e', textTransform: 'uppercase', fontWeight: 600, marginBottom: 12 }}>Activity</div>
                    {selectedLead.activityLog.length === 0 ? (
                      <div style={{ fontSize: 12, color: '#243044', fontStyle: 'italic' }}>No activity recorded yet.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {selectedLead.activityLog.map((entry, i) => {
                          const dotColor = entry.type === 'synced' ? '#16c784' : entry.type === 'contacted' ? '#2f6df6' : entry.type === 'prep_generated' ? '#9b59b6' : '#28466f';
                          return (
                            <div key={entry.id} style={{ display: 'grid', gridTemplateColumns: '14px 1fr', gap: '0 10px', paddingBottom: i < selectedLead.activityLog.length - 1 ? 11 : 0 }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 3 }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: dotColor, flexShrink: 0, boxShadow: `0 0 5px ${dotColor}60` }} />
                                {i < selectedLead.activityLog.length - 1 ? <div style={{ width: 1, flex: 1, background: '#111d2e', marginTop: 3 }} /> : null}
                              </div>
                              <div style={{ paddingBottom: i < selectedLead.activityLog.length - 1 ? 2 : 0 }}>
                                <div style={{ fontSize: 12.5, color: '#9fb0c9', lineHeight: 1.4 }}>{entry.text}</div>
                                <div style={{ fontSize: 10.5, color: '#2f3c50', marginTop: 2 }}>{new Date(entry.createdAt).toLocaleString()}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

              </div>
            )}
          </div>
        ) : null}

        {/* ── SETTINGS ────────────────────────────── */}
        {tab === 'settings' ? (
          <div style={{ maxWidth: 740 }}>
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ margin: '0 0 3px', fontSize: 18, fontWeight: 700, color: '#eef4ff' }}>Settings</h2>
              <div style={{ fontSize: 12, color: '#2f3c50' }}>System configuration and diagnostics for Clarity Capital Acquisition Engine</div>
            </div>

            {/* ── Backend Connection ── */}
            <div style={{ background: '#0b1422', border: `1px solid ${backendReady ? '#1b3a2e' : '#3a2510'}`, borderRadius: 11, marginBottom: 10, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: `1px solid ${backendReady ? '#122a22' : '#2e1c0c'}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span style={{ fontSize: 9, color: backendReady ? '#16c784' : '#f5a524' }}>●</span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#c8d8ee' }}>Backend Connection</span>
                </div>
                <span style={pill(backendReady ? 'green' : 'amber')}>{backendReady ? 'Connected' : 'Offline'}</span>
              </div>
              {!backendReady && (
                <div style={{ padding: '10px 16px', fontSize: 12, color: '#9a6a3a', lineHeight: 1.6, background: '#1a1008' }}>
                  Running in local fallback mode. Search and CRM sync require the backend to be reachable.
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0 }}>
                {([
                  ['Database', health?.services.db || (backendReady ? 'configured' : 'unknown')],
                  ['Redis', health?.services.redis || (backendReady ? 'missing' : 'unknown')],
                  ['Anthropic', health?.services.anthropic || (backendReady ? 'missing' : 'unknown')],
                  ['CRM', health?.services.crm || (backendReady ? 'missing' : 'unknown')],
                ] as [string, string][]).map(([label, value], idx, arr) => (
                  <div key={label} style={{ padding: '12px 16px', borderRight: idx < arr.length - 1 ? '1px solid #111d2e' : 'none', borderTop: '1px solid #111d2e' }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.2, color: '#2f3c50', textTransform: 'uppercase', fontWeight: 600, marginBottom: 7 }}>{label}</div>
                    <span style={pill(value === 'configured' ? 'green' : value === 'unknown' ? 'neutral' : value === 'missing' ? 'neutral' : 'green')}>{value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* ── CRM Diagnostics ── */}
            <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 11, marginBottom: 10, overflow: 'hidden' }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid #111d2e', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#c8d8ee' }}>CRM Sync Diagnostics</span>
                {health?.diagnostics?.crm && (
                  <span style={pill(health.diagnostics.crm.canReachCrm ? 'green' : 'red')}>
                    {health.diagnostics.crm.canReachCrm ? 'Reachable' : 'Unreachable'}
                  </span>
                )}
              </div>
              <div style={{ padding: '12px 16px' }}>
                <div style={{ fontSize: 12.5, color: '#6a8aaa', lineHeight: 1.65, marginBottom: health?.diagnostics?.crm ? 12 : 0 }}>
                  {health?.diagnostics?.crm?.message || (backendReady ? 'No CRM diagnostics available yet.' : 'Connect the backend to see CRM diagnostics.')}
                </div>
                {health?.diagnostics?.crm ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    {([
                      ['Base URL', health.diagnostics.crm.baseUrlConfigured, health.diagnostics.crm.baseUrlConfigured ? 'Set' : 'Missing'],
                      ['Auth mode', health.diagnostics.crm.authMode !== 'missing', health.diagnostics.crm.authMode],
                      ['Reachability', health.diagnostics.crm.canReachCrm, health.diagnostics.crm.canReachCrm ? 'OK' : 'Blocked'],
                      ['Pipeline', health.diagnostics.crm.pipelineOk, health.diagnostics.crm.pipelineOk ? 'Configured' : 'Missing'],
                      ['Stage mapping', health.diagnostics.crm.stageOk, health.diagnostics.crm.stageOk ? 'Configured' : 'Missing'],
                    ] as [string, boolean, string][]).map(([label, ok, valueText]) => (
                      <div key={label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 11px', background: '#070e1b', border: '1px solid #111d2e', borderRadius: 7 }}>
                        <span style={{ fontSize: 12, color: '#4a5c6e' }}>{label}</span>
                        <span style={pill(ok ? 'green' : label === 'Reachability' ? 'red' : 'neutral')}>{valueText}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            {/* ── AI Configuration ── */}
            <div style={{ background: '#0b1422', border: '1px solid #1a2b40', borderRadius: 11, overflow: 'hidden' }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid #111d2e' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#c8d8ee' }}>AI Configuration</div>
                <div style={{ fontSize: 12, color: '#2f3c50', marginTop: 3 }}>AI features now run server-side only. Keep ANTHROPIC_API_KEY in Railway or your backend environment, not in the browser.</div>
              </div>
              <div style={{ padding: '14px 16px' }}>
                <div style={{ fontSize: 10, letterSpacing: 1.2, color: '#2f3c50', textTransform: 'uppercase', fontWeight: 600, marginBottom: 8 }}>Recommended Setup</div>
                <div style={{ fontSize: 12, color: '#6a8aaa', lineHeight: 1.7, background: '#070e1b', border: '1px solid #1a2b40', borderRadius: 8, padding: '11px 12px' }}>
                  Add <code style={{ color: '#c8d8ee' }}>ANTHROPIC_API_KEY</code> to the backend environment and verify the backend health card shows Anthropic as configured.
                </div>
              </div>
            </div>

          </div>
        ) : null}
      </main>
    </div>
  );
}

// ── Styles ───────────────────────────────────────

function pill(tone: 'neutral' | 'blue' | 'green' | 'amber' | 'red'): React.CSSProperties {
  const t = {
    neutral: { bg: '#162235', fg: '#9fb0c9', border: '#22334f' },
    blue: { bg: '#12365f', fg: '#67a2ff', border: '#24508a' },
    green: { bg: '#0d3b2d', fg: '#37d996', border: '#1b6a50' },
    amber: { bg: '#4a3210', fg: '#f5b44b', border: '#7a5319' },
    red: { bg: '#4a1f22', fg: '#ff8f8f', border: '#7b3539' },
  }[tone];
  return {
    display: 'inline-flex', alignItems: 'center',
    padding: '4px 10px', borderRadius: 999,
    background: t.bg, color: t.fg, border: `1px solid ${t.border}`,
    fontSize: 12, fontWeight: 600, lineHeight: '1', whiteSpace: 'nowrap' as const,
  };
}

const thStyle: React.CSSProperties = {
  fontSize: 10, color: '#2f3c50', textTransform: 'uppercase', letterSpacing: 1.2, fontWeight: 600,
};

const inputStyle: React.CSSProperties = {
  padding: '10px 14px',
  background: '#0d1726',
  border: '1px solid #1b2b45',
  borderRadius: 10,
  color: '#eef4ff',
  fontSize: 14,
  boxSizing: 'border-box',
  outline: 'none',
  fontFamily: "'Inter', system-ui, sans-serif",
};

const miniLabelStyle: React.CSSProperties = {
  fontSize: 10,
  color: '#4a5c6e',
  textTransform: 'uppercase',
  letterSpacing: 1.1,
  fontWeight: 700,
};

const primaryButton: React.CSSProperties = {
  padding: '10px 18px',
  background: '#2f6df6',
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
  background: '#0d1726',
  border: '1px solid #1b2b45',
  borderRadius: 10,
  color: '#9fb0c9',
  cursor: 'pointer',
  fontSize: 13,
  fontFamily: "'Inter', system-ui, sans-serif",
};

const chipButton: React.CSSProperties = {
  padding: '6px 12px',
  background: '#0d1726',
  border: '1px solid #1b2b45',
  borderRadius: 8,
  color: '#9fb0c9',
  cursor: 'pointer',
  fontSize: 12,
  fontFamily: "'Inter', system-ui, sans-serif",
};

const linkButton: React.CSSProperties = {
  padding: '10px 16px',
  background: '#0d1726',
  border: '1px solid #1b2b45',
  borderRadius: 10,
  color: '#6f84a3',
  textDecoration: 'none',
  fontSize: 13,
  display: 'inline-flex',
  alignItems: 'center',
  fontFamily: "'Inter', system-ui, sans-serif",
};

const rowActionBtn: React.CSSProperties = {
  padding: '5px 10px',
  background: '#0d1a30',
  border: '1px solid #1b2b45',
  borderRadius: 6,
  color: '#67a2ff',
  cursor: 'pointer',
  fontSize: 11.5,
  fontWeight: 500,
  fontFamily: "'Inter', system-ui, sans-serif",
  whiteSpace: 'nowrap',
};

const rowLinkBtn: React.CSSProperties = {
  padding: '5px 10px',
  background: '#0d1a30',
  border: '1px solid #1b2b45',
  borderRadius: 6,
  color: '#6f84a3',
  cursor: 'pointer',
  fontSize: 11.5,
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  fontFamily: "'Inter', system-ui, sans-serif",
  whiteSpace: 'nowrap',
};

const bulkBtn: React.CSSProperties = {
  padding: '7px 14px',
  background: '#101d32',
  border: '1px solid #28466f',
  borderRadius: 8,
  color: '#67a2ff',
  cursor: 'pointer',
  fontSize: 12.5,
  fontWeight: 600,
  fontFamily: "'Inter', system-ui, sans-serif",
};

export default App;
