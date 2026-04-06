import type { FastifyInstance } from 'fastify';
import { uid } from '../lib/ids.js';
import { enqueue } from '../workers/queue.js';
import { bulkUpsertLeads, getLead, listLeads, updateLead } from '../repositories/lead-repository.js';
import { generateLeadPrep } from '../services/anthropic.js';
import { enrichLeadFromWebsite } from '../services/lead-enrichment.js';
import { getCrmSyncDiagnostics, syncLeadToCrm } from '../services/crm-sync.js';

function buildPrepPrompt(lead: Record<string, unknown>) {
  return `You are Shayan Alimohammadi of Clarity Capital Consulting.

Company: ${String(lead.company || '')}
Owner: ${String(lead.ownerName || '')}, ${String(lead.ownerTitle || 'Owner')}
Industry: ${String(lead.industry || '')}
Location: ${String(lead.address || '')}
Revenue band: ${String(lead.revenue || lead.revenueBand || 'unknown')}
Angle: ${String(lead.outreachAngle || '')}
Prep summary: ${String(lead.prepSummary || '')}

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
}

function parsePrepResponse(text: string) {
  const scriptMatch = text.match(/SCRIPT:\n([\s\S]*?)(?=\n\nPITCH:)/);
  const pitchMatch = text.match(/PITCH:\n([\s\S]*)$/);

  return {
    callScript: scriptMatch?.[1]?.trim() || text.trim(),
    pitch: pitchMatch?.[1]?.trim() || '',
  };
}

export async function leadRoutes(app: FastifyInstance) {
  app.get('/api/leads', async () => {
    return {
      items: await listLeads(),
      nextCursor: null,
    };
  });

  app.get('/api/leads/:id', async (request) => {
    const params = request.params as { id: string };
    const lead = await getLead(params.id);
    return {
      id: params.id,
      lead,
      prep: null,
      activity: Array.isArray(lead?.activityLog) ? lead.activityLog : [],
    };
  });

  app.post('/api/leads/bulk-upsert', async (request, reply) => {
    const body = request.body as { items?: Array<Record<string, unknown>> };
    const items = Array.isArray(body?.items) ? body.items : [];
    const normalized = items.map((item) => ({
      ...item,
      id: String(item.id || uid('lead')),
    }));
    const nextLeads = await bulkUpsertLeads(normalized);
    return reply.status(200).send({ items: nextLeads });
  });

  app.patch('/api/leads/:id', async (request) => {
    const params = request.params as { id: string };
    const body = request.body as Record<string, unknown>;
    const updatedLead = await updateLead(params.id, body);
    return {
      id: params.id,
      updated: true,
      lead: updatedLead,
    };
  });

  app.post('/api/leads/:id/enrich', async (request) => {
    const params = request.params as { id: string };
    const lead = await getLead(params.id);
    if (!lead) {
      return {
        queued: false,
        error: 'Lead not found',
      };
    }

    const record = lead as Record<string, unknown>;
    const website = String(record.website || '');
    if (!website || website === 'Not listed') {
      return {
        queued: false,
        error: 'No website found for this lead',
      };
    }

    const enriched = await enrichLeadFromWebsite({
      company: String(record.company || ''),
      website,
      currentOwnerName: record.ownerName ? String(record.ownerName) : undefined,
      currentOwnerTitle: record.ownerTitle ? String(record.ownerTitle) : undefined,
      currentOwnerEmail: record.ownerEmail ? String(record.ownerEmail) : undefined,
    });
    const now = new Date().toISOString();
    const existingActivity = Array.isArray(record.activityLog)
      ? (record.activityLog as Array<Record<string, unknown>>)
      : [];

    const updatedLead = await updateLead(params.id, {
      ...record,
      ...enriched,
      updatedAt: now,
      activityLog: [
        {
          id: uid('activity'),
          type: 'enriched',
          text: enriched.ownerName || enriched.ownerEmail
            ? 'Website checked. Socials and decision-maker details enriched.'
            : enriched.socialsScraped
              ? 'Social profiles enriched from website.'
              : 'Website checked. No strong contact signals found.',
          createdAt: now,
        },
        ...existingActivity,
      ].slice(0, 12),
    });

    return {
      queued: false,
      lead: updatedLead,
    };
  });

  app.post('/api/leads/:id/generate-prep', async (request) => {
    const params = request.params as { id: string };
    const body = request.body as { prompt?: string };
    const lead = await getLead(params.id);
    if (!lead) {
      return {
        queued: false,
        error: 'Lead not found',
      };
    }

    const prompt = body?.prompt || buildPrepPrompt(lead as Record<string, unknown>);
    const text = await generateLeadPrep(prompt);
    const parsed = parsePrepResponse(text);
    const now = new Date().toISOString();
    const existingActivity = Array.isArray((lead as Record<string, unknown>).activityLog)
      ? ((lead as Record<string, unknown>).activityLog as Array<Record<string, unknown>>)
      : [];

    const updatedLead = await updateLead(params.id, {
      ...(lead as Record<string, unknown>),
      callScript: parsed.callScript,
      pitch: parsed.pitch,
      prepStatus: 'generated',
      crmStatus: String((lead as Record<string, unknown>).crmStatus || 'not-sent') === 'not-sent' ? 'ready-to-sync' : (lead as Record<string, unknown>).crmStatus,
      updatedAt: now,
      activityLog: [
        {
          id: uid('activity'),
          type: 'prep_generated',
          text: 'Generated tailored call script and pitch.',
          createdAt: now,
        },
        ...existingActivity,
      ].slice(0, 12),
    });

    return {
      queued: false,
      lead: updatedLead,
      callScript: parsed.callScript,
      pitch: parsed.pitch,
    };
  });

  app.post('/api/leads/:id/sync-crm', async (request, reply) => {
    const params = request.params as { id: string };
    const body = request.body as { createOpportunity?: boolean };
    const lead = await getLead(params.id);
    if (!lead) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    let result;
    try {
      result = await syncLeadToCrm({
        leadId: params.id,
        createOpportunity: !!body?.createOpportunity,
      });
    } catch (error: any) {
      return reply.status(500).send({
        error: error?.message || 'CRM sync failed',
        diagnostics: await getCrmSyncDiagnostics(),
      });
    }
    const now = new Date().toISOString();
    const record = lead as Record<string, unknown>;
    const existingActivity = Array.isArray(record.activityLog)
      ? (record.activityLog as Array<Record<string, unknown>>)
      : [];

    const updatedLead = await updateLead(params.id, {
      ...record,
      crmStatus: 'synced',
      crmContactId: result.crmContactId,
      crmOpportunityId: result.crmOpportunityId,
      updatedAt: now,
      activityLog: [
        {
          id: uid('activity'),
          type: 'synced',
          text: result.crmOpportunityId
            ? 'Synced to CRM and created opportunity.'
            : 'Synced to CRM contact.',
          createdAt: now,
        },
        ...existingActivity,
      ].slice(0, 12),
    });

    return reply.status(200).send({
      queued: false,
      syncEventId: uid('sync'),
      lead: updatedLead,
      ...result,
    });
  });
}
