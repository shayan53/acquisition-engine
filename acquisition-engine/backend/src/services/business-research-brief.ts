import { env } from '../config/env.js';
import { runAnthropicPrompt } from './anthropic.js';

export type BusinessResearchBrief = {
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

function parseJsonObject<T>(text: string): T | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as T;
  } catch {
    return null;
  }
}

function deterministicBrief(lead: Record<string, unknown>): BusinessResearchBrief {
  const company = String(lead.company || 'This business');
  const industry = String(lead.industry || 'SMB');
  const primaryProfitLeak = lead.primaryProfitLeak as { label?: string; firstQuestion?: string; businessImpact?: string } | undefined;
  const selectedSequenceAngle = lead.selectedSequenceAngle as { title?: string; oneLine?: string; firstQuestion?: string } | undefined;
  const websiteAudit = lead.websiteAudit as { score?: number; summary?: string; bestFix?: string } | undefined;
  const constraints = [
    primaryProfitLeak?.label ? `Potential ${primaryProfitLeak.label.toLowerCase()}` : 'Assumption-based follow-up and conversion leakage',
    websiteAudit?.score && websiteAudit.score < 75 ? `Website conversion score is ${websiteAudit.score}/100` : '',
    String(lead.ownerEmail || '').trim() ? '' : 'Direct owner email may still need confirmation',
  ].filter(Boolean);

  return {
    overview: `${company} is a ${industry} lead with ${String(lead.revenue || lead.revenueBand || 'unknown')} revenue band and ${Number(lead.reviews || 0)} public reviews. The strongest current angle is ${selectedSequenceAngle?.title || primaryProfitLeak?.label || 'an assumption-based profit diagnostic conversation'}.`,
    businessModel: `${industry} business. Based on the current data, the first conversation should stay practical: margin, conversion, follow-up, and whether interested customers are moving cleanly to the next step.`,
    likelyConstraints: constraints.length ? constraints : ['Detailed assessment data is not available yet, so keep the first conversation assumption-based.'],
    whyContactNow: primaryProfitLeak?.businessImpact || selectedSequenceAngle?.oneLine || 'There may be a practical opportunity to improve profit without requiring more lead volume.',
    bestFirstQuestion: selectedSequenceAngle?.firstQuestion || primaryProfitLeak?.firstQuestion || 'What happens after someone shows interest but does not move forward the same day?',
    callPrepNotes: [
      'Keep the conversation founder-to-founder and direct.',
      'Frame this as a potential opportunity, not a diagnosis.',
      websiteAudit?.bestFix ? `Website note: ${websiteAudit.bestFix}` : 'Ask about follow-up and conversion before proposing any specific fix.',
    ],
    suggestedNextStep: 'Use the selected sequence angle for outreach, then ask one diagnostic question before offering a deeper profit review.',
    confidence: primaryProfitLeak || selectedSequenceAngle || websiteAudit ? 0.72 : 0.5,
    generatedAt: new Date().toISOString(),
  };
}

async function enhanceBriefWithAi(lead: Record<string, unknown>, brief: BusinessResearchBrief) {
  if (!env.anthropicApiKey) return brief;

  const prompt = `You are preparing a concise founder-to-founder business research brief for Clarity Capital Consulting.

The brief is for Shayan before he contacts a business owner.

Clarity Capital Consulting focuses on profit acceleration, margin leaks, and practical profit diagnostics for small-to-medium businesses.

Lead data:
${JSON.stringify({
  company: lead.company,
  ownerName: lead.ownerName,
  industry: lead.industry,
  location: lead.address,
  revenue: lead.revenue || lead.revenueBand,
  rating: lead.rating,
  reviews: lead.reviews,
  websiteAudit: lead.websiteAudit,
  primaryProfitLeak: lead.primaryProfitLeak,
  selectedSequenceAngle: lead.selectedSequenceAngle,
  prepSummary: lead.prepSummary,
}, null, 2)}

Current brief:
${JSON.stringify(brief, null, 2)}

Rules:
- Be direct and useful.
- Do not use generic praise.
- Do not exaggerate.
- Do not invent facts.
- If evidence is incomplete, frame conclusions as likely or assumption-based.
- Keep the brief concise.

Return ONLY valid JSON matching the current brief shape.`;

  const text = await runAnthropicPrompt(prompt, 1600);
  const parsed = parseJsonObject<BusinessResearchBrief>(text);
  if (!parsed?.overview || !parsed?.bestFirstQuestion) return brief;

  return {
    ...brief,
    ...parsed,
    likelyConstraints: Array.isArray(parsed.likelyConstraints) ? parsed.likelyConstraints : brief.likelyConstraints,
    callPrepNotes: Array.isArray(parsed.callPrepNotes) ? parsed.callPrepNotes : brief.callPrepNotes,
    generatedAt: new Date().toISOString(),
  };
}

export async function generateBusinessResearchBrief(lead: Record<string, unknown>) {
  const baseline = deterministicBrief(lead);
  return enhanceBriefWithAi(lead, baseline).catch(() => baseline);
}
