import { logger } from '../lib/logger.js';
import { getLead, updateLead } from '../repositories/lead-repository.js';
import { uid } from '../lib/ids.js';
import { enrichLeadFromWebsite } from '../services/lead-enrichment.js';
export async function runEnrichmentWorker(payload) {
    logger.info('enrichment-worker:start', payload);
    const lead = await getLead(payload.leadId);
    if (!lead) {
        throw new Error(`Lead ${payload.leadId} not found`);
    }
    const website = String(lead.website || '');
    if (!website || website === 'Not listed') {
        return {
            status: 'skipped',
            reason: 'No website found for this lead',
        };
    }
    const record = lead;
    const enriched = await enrichLeadFromWebsite({
        company: String(record.company || ''),
        website,
        currentOwnerName: record.ownerName ? String(record.ownerName) : undefined,
        currentOwnerTitle: record.ownerTitle ? String(record.ownerTitle) : undefined,
        currentOwnerEmail: record.ownerEmail ? String(record.ownerEmail) : undefined,
    });
    const now = new Date().toISOString();
    const existingActivity = Array.isArray(record.activityLog)
        ? record.activityLog
        : [];
    const result = await updateLead(payload.leadId, {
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
    logger.info('enrichment-worker:complete', { leadId: payload.leadId });
    return result;
}
