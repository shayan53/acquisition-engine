import { env } from '../config/env.js';
import { getLead } from '../repositories/lead-repository.js';

type SyncLeadInput = {
  leadId: string;
  createOpportunity?: boolean;
};

export type CrmSyncDiagnostics = {
  configured: boolean;
  authMode: 'session_cookie' | 'api_key' | 'missing';
  baseUrlConfigured: boolean;
  canReachCrm: boolean;
  pipelineOk: boolean;
  stageOk: boolean;
  message: string;
};

type ContactRecord = {
  id: string;
  email?: string | null;
  company?: string | null;
  website?: string | null;
  tags?: string | string[] | null;
};

type PipelineRecord = {
  id: string;
  name: string;
  stages?: Array<{ id: string; name: string; sort_order?: number }>;
};

function baseHeaders() {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (env.crmApiKey) {
    headers['x-api-key'] = env.crmApiKey;
  }
  if (env.crmSessionCookie) {
    headers.Cookie = env.crmSessionCookie;
  }

  return headers;
}

async function crmFetch(path: string, init?: RequestInit) {
  if (!env.crmBaseUrl || (!env.crmApiKey && !env.crmSessionCookie)) {
    throw new Error('CRM sync is not configured.');
  }

  const url = `${env.crmBaseUrl.replace(/\/$/, '')}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      ...baseHeaders(),
      ...(init?.headers || {}),
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.error || `CRM request failed (${response.status})`);
  }

  return data;
}

export async function getCrmSyncDiagnostics(): Promise<CrmSyncDiagnostics> {
  const baseUrlConfigured = Boolean(env.crmBaseUrl);
  const authMode = env.crmSessionCookie ? 'session_cookie' : env.crmApiKey ? 'api_key' : 'missing';
  const configured = baseUrlConfigured && authMode !== 'missing';

  if (!configured) {
    return {
      configured: false,
      authMode,
      baseUrlConfigured,
      canReachCrm: false,
      pipelineOk: false,
      stageOk: false,
      message: 'CRM sync needs CRM_BASE_URL plus either CRM_SESSION_COOKIE or CRM_API_KEY.',
    };
  }

  try {
    const pipelines = await crmFetch('/api/crm/pipelines');
    const list = Array.isArray(pipelines) ? (pipelines as PipelineRecord[]) : [];
    const pipeline = list.find((item) => item.name === 'Sales Pipeline') || list[0];
    const stage =
      pipeline?.stages?.find((item) => item.name === 'Lead')
      || pipeline?.stages?.find((item) => item.name === 'Engaged Lead')
      || pipeline?.stages?.[0];

    return {
      configured: true,
      authMode,
      baseUrlConfigured,
      canReachCrm: true,
      pipelineOk: Boolean(pipeline?.id),
      stageOk: Boolean(stage?.id),
      message: pipeline?.id
        ? stage?.id
          ? `CRM reachable. Using ${pipeline.name} / ${stage.name}.`
          : `CRM reachable, but no usable stage was found in ${pipeline.name}.`
        : 'CRM reachable, but no pipeline was found.',
    };
  } catch (error: any) {
    return {
      configured: true,
      authMode,
      baseUrlConfigured,
      canReachCrm: false,
      pipelineOk: false,
      stageOk: false,
      message: error?.message || 'Could not reach CRM.',
    };
  }
}

function parseTags(tags: ContactRecord['tags']) {
  if (Array.isArray(tags)) return tags.map((tag) => String(tag));
  if (typeof tags === 'string') {
    try {
      const parsed = JSON.parse(tags);
      return Array.isArray(parsed) ? parsed.map((tag) => String(tag)) : [];
    } catch {
      return tags ? [tags] : [];
    }
  }
  return [];
}

function firstName(name: string) {
  return name.split(' ')[0] || 'Owner';
}

function lastName(name: string) {
  const parts = name.split(' ').filter(Boolean);
  return parts.length > 1 ? parts.slice(1).join(' ') : '';
}

function compactJson(value: unknown) {
  if (!value) return '';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function leadIntelligenceNotes(lead: Record<string, unknown>) {
  const selectedSequenceAngle = lead.selectedSequenceAngle as Record<string, unknown> | undefined;
  const primaryProfitLeak = lead.primaryProfitLeak as Record<string, unknown> | undefined;
  const websiteAudit = lead.websiteAudit as Record<string, unknown> | undefined;
  const businessResearchBrief = lead.businessResearchBrief as Record<string, unknown> | undefined;

  return [
    lead.prepSummary ? `Prep summary: ${String(lead.prepSummary)}` : '',
    selectedSequenceAngle?.oneLine
      ? `Selected sequence angle: ${String(selectedSequenceAngle.oneLine)}`
      : lead.outreachAngle
        ? `Outreach angle: ${String(lead.outreachAngle)}`
        : '',
    primaryProfitLeak?.label
      ? `Primary profit leak: ${String(primaryProfitLeak.label)}\nEvidence: ${String(primaryProfitLeak.evidence || '')}\nFirst question: ${String(primaryProfitLeak.firstQuestion || '')}`
      : '',
    websiteAudit?.score
      ? `Website audit: ${String(websiteAudit.score)}/100\n${String(websiteAudit.summary || '')}`
      : '',
    businessResearchBrief?.overview
      ? `Business research brief:\n${String(businessResearchBrief.overview)}\nBest first question: ${String(businessResearchBrief.bestFirstQuestion || '')}\nSuggested next step: ${String(businessResearchBrief.suggestedNextStep || '')}`
      : '',
    lead.pageSummary ? `Website summary: ${String(lead.pageSummary)}` : '',
    lead.websiteAudit ? `Website audit JSON:\n${compactJson(lead.websiteAudit)}` : '',
    lead.profitLeakSignals ? `Profit leak signals JSON:\n${compactJson(lead.profitLeakSignals)}` : '',
    lead.selectedSequenceAngle ? `Selected sequence angle JSON:\n${compactJson(lead.selectedSequenceAngle)}` : '',
    lead.businessResearchBrief ? `Business research brief JSON:\n${compactJson(lead.businessResearchBrief)}` : '',
  ].filter(Boolean).join('\n\n');
}

async function findExistingContact(lead: Record<string, unknown>) {
  const email = String(lead.ownerEmail || '').trim();
  const company = String(lead.company || '').trim();
  const website = String(lead.website || '').trim();

  if (email) {
    const byEmail = await crmFetch(`/api/crm/contacts?search=${encodeURIComponent(email)}&limit=50`);
    const found = Array.isArray(byEmail?.contacts)
      ? byEmail.contacts.find((contact: ContactRecord) => String(contact.email || '').toLowerCase() === email.toLowerCase())
      : null;
    if (found) return found as ContactRecord;
  }

  if (company) {
    const byCompany = await crmFetch(`/api/crm/contacts?search=${encodeURIComponent(company)}&limit=50`);
    const found = Array.isArray(byCompany?.contacts)
      ? byCompany.contacts.find((contact: ContactRecord) =>
          String(contact.company || '').toLowerCase() === company.toLowerCase()
          || (website && String(contact.website || '').toLowerCase() === website.toLowerCase()),
        )
      : null;
    if (found) return found as ContactRecord;
  }

  return null;
}

async function upsertContact(lead: Record<string, unknown>) {
  const existing = await findExistingContact(lead);
  const desiredTags = [
    'acquisition-engine',
    'ready-for-outreach',
    String(lead.industry || '').trim().toLowerCase() || null,
  ].filter(Boolean) as string[];

  const payload = {
    first_name: firstName(String(lead.ownerName || 'Owner')),
    last_name: lastName(String(lead.ownerName || '')),
    email: lead.ownerEmail || null,
    phone: lead.phone || null,
    company: lead.company || null,
    industry: lead.industry || null,
    website: lead.website && lead.website !== 'Not listed' ? lead.website : null,
    address: lead.address || null,
    source: 'acquisition-engine',
    notes: leadIntelligenceNotes(lead),
  };

  if (existing?.id) {
    const mergedTags = Array.from(new Set([...parseTags(existing.tags), ...desiredTags]));
    const updated = await crmFetch(`/api/crm/contacts/${existing.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...payload,
        tags: mergedTags,
      }),
    });
    return updated as ContactRecord;
  }

  const created = await crmFetch('/api/crm/contacts', {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      tags: desiredTags,
    }),
  });
  return created as ContactRecord;
}

async function resolvePipelineStage() {
  const pipelines = await crmFetch('/api/crm/pipelines');
  const list = Array.isArray(pipelines) ? (pipelines as PipelineRecord[]) : [];
  const pipeline = list.find((item) => item.name === 'Sales Pipeline') || list[0];
  if (!pipeline?.id) {
    throw new Error('No CRM pipeline found.');
  }

  const stage =
    pipeline.stages?.find((item) => item.name === 'Lead')
    || pipeline.stages?.find((item) => item.name === 'Engaged Lead')
    || pipeline.stages?.[0];

  if (!stage?.id) {
    throw new Error('No CRM pipeline stage found.');
  }

  return {
    pipelineId: pipeline.id,
    stageId: stage.id,
    stageName: stage.name,
  };
}

async function createOpportunity(contactId: string, lead: Record<string, unknown>) {
  const { pipelineId, stageId } = await resolvePipelineStage();
  const opportunity = await crmFetch('/api/crm/opportunities', {
    method: 'POST',
    body: JSON.stringify({
      contact_id: contactId,
      pipeline_id: pipelineId,
      stage_id: stageId,
      name: `${String(lead.company || 'Lead')} - Acquisition`,
      value: 0,
      status: 'open',
      source: 'acquisition-engine',
      notes: [
        leadIntelligenceNotes(lead),
        lead.callScript ? `Call script:\n${String(lead.callScript)}` : '',
        lead.pitch ? `Pitch:\n${String(lead.pitch)}` : '',
      ].filter(Boolean).join('\n\n'),
    }),
  });

  return opportunity as { id: string };
}

async function resolveSequenceId(): Promise<string | null> {
  if (env.crmSequenceId) return env.crmSequenceId;

  try {
    const sequences = await crmFetch('/api/crm/sequences');
    if (!Array.isArray(sequences) || sequences.length === 0) return null;
    const active = sequences.filter((s: any) => s.status === 'active');
    const match = active.find((s: any) =>
      String(s.name || '').toLowerCase().includes('acquisition')
    ) || active[0] || sequences[0];
    return match?.id || null;
  } catch {
    return null;
  }
}

async function enrollInSequence(contactId: string): Promise<{ enrolled: number; sequenceId: string | null }> {
  const sequenceId = await resolveSequenceId();
  if (!sequenceId) return { enrolled: 0, sequenceId: null };

  await crmFetch('/api/crm/sequences/enroll', {
    method: 'POST',
    body: JSON.stringify({ contact_id: contactId, sequence_id: sequenceId }),
  });
  return { enrolled: 1, sequenceId };
}

export async function syncLeadToCrm(input: SyncLeadInput) {
  const lead = await getLead(input.leadId);
  if (!lead) {
    throw new Error('Lead not found.');
  }

  const record = lead as Record<string, unknown>;
  const contact = await upsertContact(record);
  const opportunity = input.createOpportunity ? await createOpportunity(contact.id, record) : null;

  let sequenceId: string | null = null;
  let sequenceEnrolled = false;
  try {
    const result = await enrollInSequence(contact.id);
    sequenceId = result.sequenceId;
    sequenceEnrolled = result.enrolled > 0;
  } catch {
    // Sequence enrollment is best-effort; don't fail the sync
  }

  return {
    ok: true,
    leadId: input.leadId,
    createOpportunity: !!input.createOpportunity,
    crmContactId: contact.id,
    crmOpportunityId: opportunity?.id || null,
    sequenceId,
    sequenceEnrolled,
  };
}
