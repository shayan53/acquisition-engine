import { env } from '../config/env.js';
import { runAnthropicPrompt } from './anthropic.js';

export type ProfitLeakSignalType =
  | 'pricing'
  | 'conversion'
  | 'lead_capture'
  | 'follow_up'
  | 'retention'
  | 'capacity'
  | 'cost_structure'
  | 'trust'
  | 'offer_clarity';

export type ProfitLeakSignal = {
  type: ProfitLeakSignalType;
  label: string;
  evidence: string;
  businessImpact: string;
  severity: 'low' | 'medium' | 'high';
  confidence: number;
  firstQuestion: string;
  outreachAngle: string;
  generatedAt?: string;
};

function parseJsonObject<T>(text: string): T | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as T;
  } catch {
    return null;
  }
}

function rating(lead: Record<string, unknown>) {
  return Number(lead.rating || 0);
}

function reviews(lead: Record<string, unknown>) {
  return Number(lead.reviews || 0);
}

function hasWebsite(lead: Record<string, unknown>) {
  const website = String(lead.website || '');
  return Boolean(website && website !== 'Not listed');
}

function signal(input: ProfitLeakSignal): ProfitLeakSignal {
  return input;
}

function deterministicSignals(lead: Record<string, unknown>): ProfitLeakSignal[] {
  const signals: ProfitLeakSignal[] = [];
  const websiteAudit = lead.websiteAudit as { score?: number; findings?: Array<{ label?: string; category?: string; severity?: string }> } | undefined;
  const auditScore = Number(websiteAudit?.score || 0);
  const auditFindings = Array.isArray(websiteAudit?.findings) ? websiteAudit.findings : [];
  const company = String(lead.company || 'the business');
  const industry = String(lead.industry || 'this business');
  const publicReviews = reviews(lead);
  const publicRating = rating(lead);

  if (hasWebsite(lead) && auditScore > 0 && auditScore < 70) {
    const topFinding = auditFindings[0]?.label || 'website conversion friction';
    signals.push(signal({
      type: 'conversion',
      label: 'Website conversion friction',
      evidence: `Website audit score is ${auditScore}/100. Main signal: ${topFinding}.`,
      businessImpact: 'Interested visitors may be leaving before taking a clear next step.',
      severity: auditScore < 50 ? 'high' : 'medium',
      confidence: 0.82,
      firstQuestion: 'How are you currently tracking website visitors who show interest but do not call, book, or request anything?',
      outreachAngle: `Lead with the potential opportunity around website conversion friction at ${company}, then narrow to how they track interested visitors who do not take action.`,
    }));
  }

  if (publicReviews >= 100 && publicRating >= 4.3 && auditFindings.some((finding) => finding.category === 'social_proof')) {
    signals.push(signal({
      type: 'trust',
      label: 'Public proof may not be converting on-site',
      evidence: `${company} has ${publicReviews} public reviews and a ${publicRating} rating, but the site may not be carrying that proof into the conversion path.`,
      businessImpact: 'Strong reputation may not be fully helping first-time visitors decide to reach out.',
      severity: 'medium',
      confidence: 0.74,
      firstQuestion: 'Do most new customers come through reviews, referrals, the website, or a mix of all three?',
      outreachAngle: `Lead with the gap between strong public proof and the website conversion path at ${company}.`,
    }));
  }

  if (!String(lead.ownerEmail || '').trim() && !String(lead.phone || '').trim()) {
    signals.push(signal({
      type: 'lead_capture',
      label: 'Contact capture looks incomplete',
      evidence: 'The lead record does not yet have a usable email or phone number.',
      businessImpact: 'If the public contact path is also weak, good-fit prospects may have trouble reaching the business quickly.',
      severity: 'medium',
      confidence: 0.66,
      firstQuestion: 'Where do most serious inquiries come in today: phone, web form, email, social, or walk-in?',
      outreachAngle: `Lead with the potential opportunity around making serious inquiries easier to capture and follow up inside a ${industry} business.`,
    }));
  }

  if (String(lead.revenue || lead.revenueBand || '').includes('M')) {
    signals.push(signal({
      type: 'pricing',
      label: 'Margin and pricing discipline may be worth reviewing',
      evidence: `Revenue band is listed as ${String(lead.revenue || lead.revenueBand)}.`,
      businessImpact: 'At this size, small pricing, mix, follow-up, or operational leaks can become meaningful without requiring more volume.',
      severity: 'medium',
      confidence: 0.62,
      firstQuestion: 'When was the last time you reviewed whether your highest-volume offers are also your highest-margin offers?',
      outreachAngle: `Lead with a practical margin review angle for ${company}, framed as a potential opportunity rather than a guaranteed savings claim.`,
    }));
  }

  if (signals.length === 0) {
    signals.push(signal({
      type: 'follow_up',
      label: 'Follow-up consistency is the safest first hypothesis',
      evidence: 'Detailed assessment data is not available yet, so this is an assumption-based first read from industry, revenue band, and public lead data.',
      businessImpact: 'Many SMBs lose profit after first interest because follow-up is inconsistent or not measured.',
      severity: 'low',
      confidence: 0.52,
      firstQuestion: 'What happens after someone shows interest but does not buy, book, or move forward the same day?',
      outreachAngle: `Lead with an assumption-based follow-up and conversion angle for ${company}.`,
    }));
  }

  return signals
    .sort((a, b) => {
      const severityRank = { high: 3, medium: 2, low: 1 };
      return (severityRank[b.severity] - severityRank[a.severity]) || b.confidence - a.confidence;
    })
    .slice(0, 6);
}

async function enhanceSignalsWithAi(lead: Record<string, unknown>, signals: ProfitLeakSignal[]) {
  if (!env.anthropicApiKey) return signals;

  const prompt = `You are a founder-to-founder profit diagnostic assistant for Clarity Capital Consulting.

Use the provided lead data and deterministic signals to identify likely profit leak signals.

Company: ${String(lead.company || '')}
Industry: ${String(lead.industry || '')}
Revenue band: ${String(lead.revenue || lead.revenueBand || 'unknown')}
Rating/reviews: ${String(lead.rating || 'unknown')} / ${String(lead.reviews || 0)}
Prep summary: ${String(lead.prepSummary || '')}
Outreach angle: ${String(lead.outreachAngle || '')}
Website audit: ${JSON.stringify(lead.websiteAudit || null)}

Deterministic signals:
${JSON.stringify(signals, null, 2)}

Rules:
- Do not invent facts.
- No hype.
- No guaranteed results.
- Use "potential opportunity" instead of exact savings claims.
- Keep wording concise and useful for Shayan before outreach.

Return ONLY valid JSON:
{
  "profitLeakSignals": []
}`;

  const text = await runAnthropicPrompt(prompt, 1400);
  const parsed = parseJsonObject<{ profitLeakSignals?: ProfitLeakSignal[] }>(text);
  if (!parsed?.profitLeakSignals?.length) return signals;

  return parsed.profitLeakSignals
    .filter((item) => item.label && item.evidence && item.firstQuestion)
    .slice(0, 6);
}

export async function generateProfitLeakSignals(lead: Record<string, unknown>) {
  const baseline = deterministicSignals(lead);
  const generatedAt = new Date().toISOString();
  const profitLeakSignals = (await enhanceSignalsWithAi(lead, baseline).catch(() => baseline))
    .map((signal) => ({ ...signal, generatedAt }));
  return {
    primaryProfitLeak: profitLeakSignals[0],
    profitLeakSignals,
    profitLeakConfidence: profitLeakSignals[0]?.confidence || 0.5,
  };
}
