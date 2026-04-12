import { uid } from '../lib/ids.js';
import { enqueue } from '../workers/queue.js';
import { createSearchJob, listSearchJobs, updateSearchJob } from '../repositories/search-job-repository.js';
import { createSearchRun, listSearchRuns, updateSearchRun } from '../repositories/search-run-repository.js';
import { bulkUpsertLeads, listLeads } from '../repositories/lead-repository.js';
import { buildDedupeKey } from '../services/dedupe.js';
import { discoverBusinesses, getActiveSearchProvider } from '../services/search-discovery.js';
import { resolveCrossSourceLeads } from '../services/cross-source-resolution.js';
import { resolveIntentMatches } from '../services/intent-resolution.js';
import { discoverMarketplaceBusinesses } from '../services/marketplace-source.js';
import { discoverQuoraIntentCandidates } from '../services/quora-intent-source.js';
import { discoverRedditIntentCandidates } from '../services/reddit-intent-source.js';
import { discoverSocialBusinesses } from '../services/social-discovery-source.js';
import { runSignalScan } from '../services/signal-sourcing.js';
function domainOf(website, company) {
    if (!website)
        return `${company.toLowerCase().replace(/[^a-z0-9]/g, '') || 'business'}.com`;
    return website.replace(/https?:\/\/(www\.)?/i, '').split('/')[0] || `${company.toLowerCase().replace(/[^a-z0-9]/g, '') || 'business'}.com`;
}
function firstName(name) {
    return (name.split(' ')[0] || 'owner').toLowerCase().replace(/[^a-z]/g, '') || 'owner';
}
function derivePrep(industry, company, revenue, rating, reviews) {
    const lowerIndustry = industry.toLowerCase();
    const angle = lowerIndustry.includes('restaurant')
        ? 'margin leakage, menu engineering, and repeat visit flow'
        : lowerIndustry.includes('hvac')
            ? 'lead response speed, close rate, and pricing discipline'
            : lowerIndustry.includes('dental')
                ? 'case acceptance, recall flow, and pricing confidence'
                : 'pricing, conversion, follow-up, and wasted spend';
    return {
        prepSummary: `${company} looks like a viable SMB lead. Focus first on ${angle}. Revenue band is ${revenue || 'unknown'}, with ${reviews || 0} public reviews${rating ? ` and a ${rating} rating` : ''}.`,
        outreachAngle: `Lead with one concrete observation about ${angle} inside a ${industry} business, then narrow to one first-step conversation.`,
    };
}
export async function searchJobRoutes(app) {
    app.get('/api/search-jobs', async () => {
        return {
            items: await listSearchJobs(),
        };
    });
    app.post('/api/search-jobs', async (request, reply) => {
        const body = request.body;
        const item = {
            id: uid('job'),
            createdAt: new Date().toISOString(),
            ...body,
            count: Number(body.count ?? body.leadCount ?? 10),
            leadCount: Number(body.leadCount ?? body.count ?? 10),
            businessName: body.businessName == null ? '' : String(body.businessName),
        };
        await createSearchJob(item);
        return reply.status(201).send(item);
    });
    app.post('/api/search-jobs/run-once', async (request, reply) => {
        const body = request.body;
        const runId = uid('run');
        const startedAt = new Date().toISOString();
        const provider = getActiveSearchProvider();
        await createSearchRun({
            id: runId,
            searchJobId: body.searchJobId ?? null,
            status: 'queued',
            rawQuery: {
                ...body,
                provider,
            },
            leadsFound: 0,
            leadsInserted: 0,
            leadsSkipped: 0,
            error: null,
            startedAt,
            completedAt: null,
        });
        try {
            await updateSearchRun(runId, { status: 'started' });
            const discovered = await discoverBusinesses(body);
            const existing = await listLeads();
            const byDedupeKey = new Map(existing.map((lead) => {
                const record = lead;
                return [String(record.dedupeKey || buildDedupeKey(String(lead.company || ''), String(lead.address || ''))), lead];
            }));
            const now = new Date().toISOString();
            const insertedKeys = new Set();
            const prepared = discovered.map((item) => {
                const revenue = item.revenue || ((item.reviews || 0) > 300 ? '$3M–$7M' : (item.reviews || 0) > 100 ? '$1M–$3M' : '$500K–$1M');
                const dedupeKey = buildDedupeKey(item.company, item.address || body.location);
                const existingLead = byDedupeKey.get(dedupeKey);
                const prep = derivePrep(body.industry, item.company, revenue, Number(item.rating || 0), Number(item.reviews || 0));
                const website = item.website || 'Not listed';
                const ownerEmail = item.ownerEmail || `${firstName(item.ownerName)}@${domainOf(item.website, item.company)}`;
                return {
                    ...(existingLead || {}),
                    id: String(existingLead?.id || uid('lead')),
                    searchId: body.searchJobId ?? null,
                    source: 'search',
                    company: item.company,
                    ownerName: item.ownerName,
                    ownerTitle: item.ownerTitle || 'Owner',
                    industry: body.industry,
                    phone: item.phone || 'Not listed',
                    website,
                    address: item.address || body.location,
                    rating: Number(item.rating || 0),
                    reviews: Number(item.reviews || 0),
                    revenue,
                    stage: existingLead?.stage || 'Ready',
                    notes: String(existingLead?.notes || ''),
                    googleMapsUrl: `https://www.google.com/maps/search/${encodeURIComponent(`${item.company} ${body.location}`)}`,
                    linkedinSearch: `https://www.google.com/search?q=site:linkedin.com+${encodeURIComponent(`${item.ownerName} ${item.company}`)}`,
                    apolloSearch: `https://app.apollo.io/#/people?q_keywords=${encodeURIComponent(`${item.ownerName} ${item.company}`)}`,
                    ownerEmail,
                    instagramUrl: String(existingLead?.instagramUrl || ''),
                    tiktokUrl: String(existingLead?.tiktokUrl || ''),
                    facebookUrl: String(existingLead?.facebookUrl || ''),
                    linkedinUrl: String(existingLead?.linkedinUrl || ''),
                    socialsScraped: Boolean(existingLead?.socialsScraped || false),
                    enrichmentStatus: existingLead?.enrichmentStatus || (website !== 'Not listed' ? 'partial' : 'pending'),
                    prepStatus: existingLead?.prepStatus || 'ready',
                    crmStatus: existingLead?.crmStatus || 'ready-to-sync',
                    prepSummary: String(existingLead?.prepSummary || prep.prepSummary),
                    outreachAngle: String(existingLead?.outreachAngle || prep.outreachAngle),
                    createdAt: String(existingLead?.createdAt || now),
                    updatedAt: now,
                    dedupeKey,
                    activityLog: [
                        { id: uid('activity'), type: 'search_run', text: `Added from ${body.industry} search in ${body.location}.`, createdAt: now },
                        ...(Array.isArray(existingLead?.activityLog) ? existingLead.activityLog : []),
                    ].slice(0, 12),
                };
            });
            await bulkUpsertLeads(prepared);
            for (const lead of prepared) {
                if (!byDedupeKey.has(String(lead.dedupeKey))) {
                    insertedKeys.add(String(lead.dedupeKey));
                }
            }
            const inserted = insertedKeys.size;
            const skipped = prepared.length - inserted;
            const completedAt = new Date().toISOString();
            await updateSearchRun(runId, {
                status: 'completed',
                leadsFound: discovered.length,
                leadsInserted: inserted,
                leadsSkipped: skipped,
                completedAt,
            });
            if (body.searchJobId) {
                await updateSearchJob(body.searchJobId, {
                    lastRunAt: completedAt,
                });
            }
            return reply.status(200).send({
                queued: false,
                runId,
                provider,
                leadsFound: discovered.length,
                leadsInserted: inserted,
                leadsSkipped: skipped,
            });
        }
        catch (error) {
            request.log.error({ err: error }, 'run-once failed');
            await updateSearchRun(runId, {
                status: 'failed',
                error: error?.message || 'Search failed',
                completedAt: new Date().toISOString(),
            });
            return reply.status(500).send({
                error: error?.message || 'Search failed',
                runId,
                provider,
            });
        }
    });
    app.post('/api/search-jobs/run-signal-scan', async (request, reply) => {
        const body = request.body;
        const runId = uid('run');
        const startedAt = new Date().toISOString();
        await createSearchRun({
            id: runId,
            searchJobId: body.searchJobId ?? null,
            status: 'queued',
            rawQuery: {
                ...body,
                provider: 'signal_scan',
            },
            leadsFound: 0,
            leadsInserted: 0,
            leadsSkipped: 0,
            error: null,
            startedAt,
            completedAt: null,
        });
        try {
            await updateSearchRun(runId, { status: 'started' });
            const discovered = await discoverBusinesses(body);
            const existing = (await listLeads());
            const scan = await runSignalScan(discovered, existing, body);
            const now = new Date().toISOString();
            const existingByKey = new Map(existing.map((lead) => [buildDedupeKey(String(lead.company || ''), String(lead.address || '')), lead]));
            const prepared = scan.acceptedItems.map((item) => {
                const dedupeKey = buildDedupeKey(item.company, item.address || body.location);
                const existingLead = existingByKey.get(dedupeKey);
                const revenue = item.revenue || ((item.reviews || 0) > 300 ? '$3M–$7M' : (item.reviews || 0) > 100 ? '$1M–$3M' : '$500K–$1M');
                const prep = derivePrep(body.industry, item.company, revenue, Number(item.rating || 0), Number(item.reviews || 0));
                const website = item.website || 'Not listed';
                const ownerEmail = item.ownerEmail || (website !== 'Not listed' ? `${firstName(item.ownerName)}@${domainOf(item.website, item.company)}` : '');
                return {
                    ...(existingLead || {}),
                    id: String(existingLead?.id || uid('lead')),
                    searchId: body.searchJobId ?? null,
                    source: 'signal_scan',
                    company: item.company,
                    ownerName: item.ownerName,
                    ownerTitle: item.ownerTitle || 'Owner',
                    industry: body.industry,
                    phone: item.phone || 'Not listed',
                    website,
                    address: item.address || body.location,
                    rating: Number(item.rating || 0),
                    reviews: Number(item.reviews || 0),
                    revenue,
                    stage: existingLead?.stage || 'Researching',
                    notes: String(existingLead?.notes || ''),
                    googleMapsUrl: `https://www.google.com/maps/search/${encodeURIComponent(`${item.company} ${body.location}`)}`,
                    linkedinSearch: `https://www.google.com/search?q=site:linkedin.com+${encodeURIComponent(`${item.ownerName} ${item.company}`)}`,
                    apolloSearch: `https://app.apollo.io/#/people?q_keywords=${encodeURIComponent(`${item.ownerName} ${item.company}`)}`,
                    ownerEmail,
                    instagramUrl: String(existingLead?.instagramUrl || ''),
                    tiktokUrl: String(existingLead?.tiktokUrl || ''),
                    facebookUrl: String(existingLead?.facebookUrl || ''),
                    linkedinUrl: String(existingLead?.linkedinUrl || ''),
                    socialsScraped: Boolean(existingLead?.socialsScraped || false),
                    enrichmentStatus: existingLead?.enrichmentStatus || (website !== 'Not listed' ? 'partial' : 'pending'),
                    prepStatus: existingLead?.prepStatus || 'ready',
                    crmStatus: existingLead?.crmStatus || 'ready-to-sync',
                    prepSummary: String(existingLead?.prepSummary || prep.prepSummary),
                    outreachAngle: String(existingLead?.outreachAngle || prep.outreachAngle),
                    websiteAudit: item.websiteAudit,
                    websiteAuditScore: item.websiteAudit?.score,
                    signalScan: {
                        opportunityScore: item.opportunityScore,
                        painScore: item.painScore,
                        fitScore: item.fitScore,
                        contactScore: item.contactScore,
                        timingScore: item.timingScore,
                        matchedReasons: item.matchedReasons,
                        sourceSignals: item.sourceSignals,
                        scannedAt: now,
                    },
                    createdAt: String(existingLead?.createdAt || now),
                    updatedAt: now,
                    dedupeKey,
                    activityLog: [
                        {
                            id: uid('activity'),
                            type: 'search_run',
                            text: `Added from signal scan in ${body.location}. Opportunity score ${item.opportunityScore}.`,
                            createdAt: now,
                        },
                        ...(Array.isArray(existingLead?.activityLog) ? existingLead.activityLog : []),
                    ].slice(0, 12),
                };
            });
            await bulkUpsertLeads(prepared);
            const completedAt = new Date().toISOString();
            await updateSearchRun(runId, {
                status: 'completed',
                leadsFound: scan.scanned,
                leadsInserted: scan.accepted,
                leadsSkipped: scan.suppressed,
                completedAt,
            });
            return reply.status(200).send({
                queued: false,
                runId,
                provider: 'signal_scan',
                scanned: scan.scanned,
                leadsFound: scan.scanned,
                leadsInserted: scan.accepted,
                leadsSkipped: scan.suppressed,
                summary: scan,
            });
        }
        catch (error) {
            request.log.error({ err: error }, 'run-signal-scan failed');
            await updateSearchRun(runId, {
                status: 'failed',
                error: error?.message || 'Signal scan failed',
                completedAt: new Date().toISOString(),
            });
            return reply.status(500).send({
                error: error?.message || 'Signal scan failed',
                runId,
                provider: 'signal_scan',
            });
        }
    });
    app.post('/api/search-jobs/run-reddit-intent', async (request, reply) => {
        const body = request.body;
        const runId = uid('run');
        const startedAt = new Date().toISOString();
        await createSearchRun({
            id: runId,
            searchJobId: body.searchJobId ?? null,
            status: 'queued',
            rawQuery: {
                ...body,
                provider: 'reddit_intent',
            },
            leadsFound: 0,
            leadsInserted: 0,
            leadsSkipped: 0,
            error: null,
            startedAt,
            completedAt: null,
        });
        try {
            await updateSearchRun(runId, { status: 'started' });
            const [redditCandidates, discoveredBusinesses, existingLeads] = await Promise.all([
                discoverRedditIntentCandidates(body),
                discoverBusinesses(body),
                listLeads(),
            ]);
            const matches = resolveIntentMatches(redditCandidates, discoveredBusinesses, body);
            const existingByKey = new Map(existingLeads.map((lead) => [buildDedupeKey(String(lead.company || ''), String(lead.address || '')), lead]));
            const now = new Date().toISOString();
            const prepared = matches.map((match) => {
                const dedupeKey = buildDedupeKey(match.company, match.address || body.location);
                const existingLead = existingByKey.get(dedupeKey);
                const prep = derivePrep(body.industry, match.company, match.revenue || '$500K–$1M', Number(match.rating || 0), Number(match.reviews || 0));
                return {
                    ...(existingLead || {}),
                    id: String(existingLead?.id || uid('lead')),
                    searchId: body.searchJobId ?? null,
                    source: 'reddit_intent',
                    company: match.company,
                    ownerName: match.ownerName,
                    ownerTitle: match.ownerTitle || 'Owner',
                    industry: body.industry,
                    phone: match.phone || 'Not listed',
                    website: match.website || 'Not listed',
                    address: match.address || body.location,
                    rating: Number(match.rating || 0),
                    reviews: Number(match.reviews || 0),
                    revenue: match.revenue || '$500K–$1M',
                    stage: existingLead?.stage || 'Researching',
                    notes: String(existingLead?.notes || ''),
                    ownerEmail: match.ownerEmail || '',
                    googleMapsUrl: `https://www.google.com/maps/search/${encodeURIComponent(`${match.company} ${body.location}`)}`,
                    linkedinSearch: `https://www.google.com/search?q=site:linkedin.com+${encodeURIComponent(`${match.ownerName} ${match.company}`)}`,
                    apolloSearch: `https://app.apollo.io/#/people?q_keywords=${encodeURIComponent(`${match.ownerName} ${match.company}`)}`,
                    instagramUrl: String(existingLead?.instagramUrl || ''),
                    tiktokUrl: String(existingLead?.tiktokUrl || ''),
                    facebookUrl: String(existingLead?.facebookUrl || ''),
                    linkedinUrl: String(existingLead?.linkedinUrl || ''),
                    socialsScraped: Boolean(existingLead?.socialsScraped || false),
                    enrichmentStatus: existingLead?.enrichmentStatus || (match.website ? 'partial' : 'pending'),
                    prepStatus: existingLead?.prepStatus || 'ready',
                    crmStatus: existingLead?.crmStatus || 'ready-to-sync',
                    prepSummary: String(existingLead?.prepSummary || prep.prepSummary),
                    outreachAngle: String(existingLead?.outreachAngle || `Lead with the real-time pain surfaced on Reddit, then narrow into whether ${match.company} is seeing the same issue inside the business.`),
                    redditIntent: {
                        postId: match.candidate.postId,
                        subreddit: match.candidate.subreddit,
                        title: match.candidate.title,
                        permalink: match.candidate.permalink,
                        painSignals: match.candidate.painSignals,
                        painSummary: match.candidate.painSummary,
                        intentScore: match.candidate.intentScore,
                        intentConfidence: match.candidate.confidence,
                        matchScore: match.matchScore,
                        matchedReasons: match.matchedReasons,
                        createdAt: match.candidate.createdAt,
                    },
                    createdAt: String(existingLead?.createdAt || now),
                    updatedAt: now,
                    dedupeKey,
                    activityLog: [
                        {
                            id: uid('activity'),
                            type: 'search_run',
                            text: `Resolved Reddit pain signal from r/${match.candidate.subreddit} to ${match.company}.`,
                            createdAt: now,
                        },
                        ...(Array.isArray(existingLead?.activityLog) ? existingLead.activityLog : []),
                    ].slice(0, 12),
                };
            });
            await bulkUpsertLeads(prepared);
            const completedAt = new Date().toISOString();
            const skipped = redditCandidates.length - matches.length;
            await updateSearchRun(runId, {
                status: 'completed',
                leadsFound: redditCandidates.length,
                leadsInserted: matches.length,
                leadsSkipped: skipped,
                completedAt,
            });
            return reply.status(200).send({
                queued: false,
                runId,
                provider: 'reddit_intent',
                leadsFound: redditCandidates.length,
                leadsInserted: matches.length,
                leadsSkipped: skipped,
                summary: {
                    scanned: redditCandidates.length,
                    resolved: matches.length,
                    unresolved: skipped,
                    topMatches: matches.slice(0, 5).map((match) => ({
                        company: match.company,
                        subreddit: match.candidate.subreddit,
                        intentScore: match.candidate.intentScore,
                        matchScore: match.matchScore,
                        title: match.candidate.title,
                        permalink: match.candidate.permalink,
                        matchedReasons: match.matchedReasons,
                    })),
                },
            });
        }
        catch (error) {
            request.log.error({ err: error }, 'run-reddit-intent failed');
            await updateSearchRun(runId, {
                status: 'failed',
                error: error?.message || 'Reddit intent scan failed',
                completedAt: new Date().toISOString(),
            });
            return reply.status(500).send({
                error: error?.message || 'Reddit intent scan failed',
                runId,
                provider: 'reddit_intent',
            });
        }
    });
    app.post('/api/search-jobs/run-cross-source-scan', async (request, reply) => {
        const body = request.body;
        const runId = uid('run');
        const startedAt = new Date().toISOString();
        await createSearchRun({
            id: runId,
            searchJobId: body.searchJobId ?? null,
            status: 'queued',
            rawQuery: { ...body, provider: 'cross_source' },
            leadsFound: 0,
            leadsInserted: 0,
            leadsSkipped: 0,
            error: null,
            startedAt,
            completedAt: null,
        });
        try {
            await updateSearchRun(runId, { status: 'started' });
            const [businesses, redditCandidates, quoraCandidates, marketplaceCandidates, socialCandidates, existingLeads] = await Promise.all([
                discoverBusinesses(body),
                discoverRedditIntentCandidates(body).catch(() => []),
                discoverQuoraIntentCandidates(body).catch(() => []),
                discoverMarketplaceBusinesses(body).catch(() => []),
                discoverSocialBusinesses(body).catch(() => []),
                listLeads(),
            ]);
            const resolved = resolveCrossSourceLeads({
                businesses,
                redditCandidates,
                quoraCandidates,
                marketplaceCandidates,
                socialCandidates,
                location: body.location,
                leadCount: body.leadCount,
            });
            const existingByKey = new Map(existingLeads.map((lead) => [buildDedupeKey(String(lead.company || ''), String(lead.address || '')), lead]));
            const now = new Date().toISOString();
            const prepared = resolved.map((match) => {
                const dedupeKey = buildDedupeKey(match.company, match.address || body.location);
                const existingLead = existingByKey.get(dedupeKey);
                const prep = derivePrep(body.industry, match.company, match.revenue || '$500K–$1M', Number(match.rating || 0), Number(match.reviews || 0));
                return {
                    ...(existingLead || {}),
                    id: String(existingLead?.id || uid('lead')),
                    searchId: body.searchJobId ?? null,
                    source: 'cross_source',
                    company: match.company,
                    ownerName: match.ownerName,
                    ownerTitle: match.ownerTitle || 'Owner',
                    industry: body.industry,
                    phone: match.phone || 'Not listed',
                    website: match.website || 'Not listed',
                    address: match.address || body.location,
                    rating: Number(match.rating || 0),
                    reviews: Number(match.reviews || 0),
                    revenue: match.revenue || '$500K–$1M',
                    stage: existingLead?.stage || 'Researching',
                    notes: String(existingLead?.notes || ''),
                    ownerEmail: match.ownerEmail || '',
                    googleMapsUrl: `https://www.google.com/maps/search/${encodeURIComponent(`${match.company} ${body.location}`)}`,
                    linkedinSearch: `https://www.google.com/search?q=site:linkedin.com+${encodeURIComponent(`${match.ownerName} ${match.company}`)}`,
                    apolloSearch: `https://app.apollo.io/#/people?q_keywords=${encodeURIComponent(`${match.ownerName} ${match.company}`)}`,
                    instagramUrl: match.socialDiscovery?.platform === 'instagram' ? match.socialDiscovery.profileUrl : String(existingLead?.instagramUrl || ''),
                    tiktokUrl: match.socialDiscovery?.platform === 'tiktok' ? match.socialDiscovery.profileUrl : String(existingLead?.tiktokUrl || ''),
                    facebookUrl: match.socialDiscovery?.platform === 'facebook' ? match.socialDiscovery.profileUrl : String(existingLead?.facebookUrl || ''),
                    linkedinUrl: String(existingLead?.linkedinUrl || ''),
                    socialsScraped: Boolean(existingLead?.socialsScraped || match.socialDiscovery),
                    enrichmentStatus: existingLead?.enrichmentStatus || (match.website ? 'partial' : 'pending'),
                    prepStatus: existingLead?.prepStatus || 'ready',
                    crmStatus: existingLead?.crmStatus || 'ready-to-sync',
                    prepSummary: String(existingLead?.prepSummary || prep.prepSummary),
                    outreachAngle: String(existingLead?.outreachAngle || `Lead with the strongest live pain signal, then narrow into whether ${match.company} is feeling the same pressure inside the business.`),
                    redditIntent: match.redditIntent,
                    quoraIntent: match.quoraIntent,
                    crossSourceIntel: {
                        matchScore: match.matchScore,
                        matchedReasons: match.matchedReasons,
                        marketplace: match.marketplace || null,
                        socialDiscovery: match.socialDiscovery || null,
                        resolvedAt: now,
                    },
                    createdAt: String(existingLead?.createdAt || now),
                    updatedAt: now,
                    dedupeKey,
                    activityLog: [
                        {
                            id: uid('activity'),
                            type: 'search_run',
                            text: `Merged cross-source signals into ${match.company}.`,
                            createdAt: now,
                        },
                        ...(Array.isArray(existingLead?.activityLog) ? existingLead.activityLog : []),
                    ].slice(0, 12),
                };
            });
            await bulkUpsertLeads(prepared);
            const candidateTotal = redditCandidates.length + quoraCandidates.length + marketplaceCandidates.length + socialCandidates.length;
            const completedAt = new Date().toISOString();
            await updateSearchRun(runId, {
                status: 'completed',
                leadsFound: candidateTotal,
                leadsInserted: resolved.length,
                leadsSkipped: Math.max(candidateTotal - resolved.length, 0),
                completedAt,
            });
            return reply.status(200).send({
                queued: false,
                runId,
                provider: 'cross_source',
                leadsFound: candidateTotal,
                leadsInserted: resolved.length,
                leadsSkipped: Math.max(candidateTotal - resolved.length, 0),
                summary: {
                    scanned: candidateTotal,
                    resolved: resolved.length,
                    topMatches: resolved.slice(0, 6).map((item) => ({
                        company: item.company,
                        matchScore: item.matchScore,
                        matchedReasons: item.matchedReasons,
                        hasReddit: Boolean(item.redditIntent),
                        hasQuora: Boolean(item.quoraIntent),
                        hasMarketplace: Boolean(item.marketplace),
                        hasSocialDiscovery: Boolean(item.socialDiscovery),
                    })),
                },
            });
        }
        catch (error) {
            request.log.error({ err: error }, 'run-cross-source-scan failed');
            await updateSearchRun(runId, {
                status: 'failed',
                error: error?.message || 'Cross-source scan failed',
                completedAt: new Date().toISOString(),
            });
            return reply.status(500).send({
                error: error?.message || 'Cross-source scan failed',
                runId,
                provider: 'cross_source',
            });
        }
    });
    app.post('/api/search-jobs/:id/run', async (request) => {
        const params = request.params;
        const job = await enqueue('searchJobs', 'scheduled-run', { searchJobId: params.id });
        return {
            queued: true,
            runId: String(job.id),
        };
    });
    app.get('/api/search-runs', async () => ({
        items: await listSearchRuns(),
    }));
}
