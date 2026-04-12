import type { FastifyInstance } from 'fastify';
import { uid } from '../lib/ids.js';
import { enqueue } from '../workers/queue.js';
import { createSearchJob, listSearchJobs, updateSearchJob } from '../repositories/search-job-repository.js';
import { createSearchRun, listSearchRuns, updateSearchRun } from '../repositories/search-run-repository.js';
import { bulkUpsertLeads, listLeads } from '../repositories/lead-repository.js';
import { buildDedupeKey } from '../services/dedupe.js';
import { discoverBusinesses, getActiveSearchProvider } from '../services/search-discovery.js';
import { runSignalScan, type SignalScanFilters } from '../services/signal-sourcing.js';

function domainOf(website: string | undefined, company: string) {
  if (!website) return `${company.toLowerCase().replace(/[^a-z0-9]/g, '') || 'business'}.com`;
  return website.replace(/https?:\/\/(www\.)?/i, '').split('/')[0] || `${company.toLowerCase().replace(/[^a-z0-9]/g, '') || 'business'}.com`;
}

function firstName(name: string) {
  return (name.split(' ')[0] || 'owner').toLowerCase().replace(/[^a-z]/g, '') || 'owner';
}

function derivePrep(industry: string, company: string, revenue: string, rating: number, reviews: number) {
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

export async function searchJobRoutes(app: FastifyInstance) {
  app.get('/api/search-jobs', async () => {
    return {
      items: await listSearchJobs(),
    };
  });

  app.post('/api/search-jobs', async (request, reply) => {
    const body = request.body as Record<string, unknown>;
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
    const body = request.body as {
      industry: string;
      location: string;
      radiusMiles?: number | null;
      businessName?: string | null;
      leadCount: number;
      searchJobId?: string | null;
    };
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
      const byDedupeKey = new Map(
        existing.map((lead) => {
          const record = lead as Record<string, unknown>;
          return [String(record.dedupeKey || buildDedupeKey(String(lead.company || ''), String(lead.address || ''))), lead];
        }),
      );
      const now = new Date().toISOString();
      const insertedKeys = new Set<string>();

      const prepared = discovered.map((item) => {
        const revenue = item.revenue || ((item.reviews || 0) > 300 ? '$3M–$7M' : (item.reviews || 0) > 100 ? '$1M–$3M' : '$500K–$1M');
        const dedupeKey = buildDedupeKey(item.company, item.address || body.location);
        const existingLead = byDedupeKey.get(dedupeKey) as Record<string, unknown> | undefined;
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
    } catch (error: any) {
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
    const body = request.body as SignalScanFilters & {
      searchJobId?: string | null;
    };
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
      const existing = (await listLeads()) as Array<Record<string, unknown>>;
      const scan = await runSignalScan(discovered, existing, body);
      const now = new Date().toISOString();
      const existingByKey = new Map(
        existing.map((lead) => [buildDedupeKey(String(lead.company || ''), String(lead.address || '')), lead]),
      );

      const prepared = scan.acceptedItems.map((item) => {
        const dedupeKey = buildDedupeKey(item.company, item.address || body.location);
        const existingLead = existingByKey.get(dedupeKey) as Record<string, unknown> | undefined;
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
    } catch (error: any) {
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

  app.post('/api/search-jobs/run-signal-scan', async (request, reply) => {
    const body = request.body as SignalScanFilters & {
      searchJobId?: string | null;
    };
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
      const existing = (await listLeads()) as Array<Record<string, unknown>>;
      const scan = await runSignalScan(discovered, existing, body);
      const now = new Date().toISOString();
      const existingByKey = new Map(
        existing.map((lead) => [buildDedupeKey(String(lead.company || ''), String(lead.address || '')), lead]),
      );

      const prepared = scan.acceptedItems.map((item) => {
        const dedupeKey = buildDedupeKey(item.company, item.address || body.location);
        const existingLead = existingByKey.get(dedupeKey) as Record<string, unknown> | undefined;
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
    } catch (error: any) {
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

  app.post('/api/search-jobs/:id/run', async (request) => {
    const params = request.params as { id: string };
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
