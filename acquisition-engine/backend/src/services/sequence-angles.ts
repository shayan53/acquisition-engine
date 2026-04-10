import { env } from '../config/env.js';
import { runAnthropicPrompt } from './anthropic.js';

export type SequenceAngle = {
  key: 'margin' | 'pricing' | 'conversion' | 'lead_capture' | 'follow_up' | 'retention' | 'operations' | 'website';
  title: string;
  oneLine: string;
  whyThisFits: string;
  opener: string;
  firstQuestion: string;
  confidence: number;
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

function makeAngle(angle: SequenceAngle) {
  return angle;
}

function deterministicAngles(lead: Record<string, unknown>): SequenceAngle[] {
  const company = String(lead.company || 'the business');
  const industry = String(lead.industry || 'business');
  const primaryProfitLeak = lead.primaryProfitLeak as { type?: string; label?: string; evidence?: string; firstQuestion?: string } | undefined;
  const websiteAudit = lead.websiteAudit as { score?: number; bestFix?: string } | undefined;
  const revenue = String(lead.revenue || lead.revenueBand || '');
  const angles: SequenceAngle[] = [];

  if (websiteAudit?.score && websiteAudit.score < 75) {
    angles.push(makeAngle({
      key: 'website',
      title: 'Website conversion',
      oneLine: `Potential opportunity: ${company} may be losing interested visitors before they take a clear next step.`,
      whyThisFits: `Website audit score is ${websiteAudit.score}/100. ${websiteAudit.bestFix || 'The conversion path is worth reviewing.'}`,
      opener: `I noticed a potential conversion issue worth checking: whether interested visitors have a clear enough next step on ${company}'s site.`,
      firstQuestion: 'How are you currently tracking visitors who show interest but do not call, book, or request anything?',
      confidence: 0.82,
    }));
  }

  if (primaryProfitLeak?.type) {
    const key = primaryProfitLeak.type === 'lead_capture'
      ? 'lead_capture'
      : primaryProfitLeak.type === 'conversion'
        ? 'conversion'
        : primaryProfitLeak.type === 'pricing'
          ? 'pricing'
          : primaryProfitLeak.type === 'retention'
            ? 'retention'
            : 'follow_up';

    angles.push(makeAngle({
      key,
      title: primaryProfitLeak.label || 'Profit leak signal',
      oneLine: `Potential opportunity: ${primaryProfitLeak.label || 'a practical profit leak may be worth reviewing'}.`,
      whyThisFits: primaryProfitLeak.evidence || 'This is based on the current lead profile and available prep data.',
      opener: `I saw a practical signal around ${String(primaryProfitLeak.label || 'profit leakage').toLowerCase()} and thought it was worth a direct question.`,
      firstQuestion: primaryProfitLeak.firstQuestion || 'Where do you think profit slips most often after first customer interest?',
      confidence: 0.78,
    }));
  }

  if (revenue.includes('M')) {
    angles.push(makeAngle({
      key: 'margin',
      title: 'Margin review',
      oneLine: `Potential opportunity: small margin leaks at ${company}'s size may be meaningful without adding more volume.`,
      whyThisFits: `Revenue band is listed as ${revenue}, which makes pricing, mix, and follow-through worth a sharper look.`,
      opener: `I had a practical margin question for ${company}, not a generic marketing pitch.`,
      firstQuestion: 'When was the last time you reviewed whether your highest-volume work is also your highest-margin work?',
      confidence: 0.68,
    }));
  }

  angles.push(makeAngle({
    key: 'follow_up',
    title: 'Follow-up discipline',
    oneLine: `Potential opportunity: ${company} may have value sitting in leads that showed interest but did not move forward.`,
    whyThisFits: `Follow-up is a common profit leak inside ${industry} companies when it is not measured closely.`,
    opener: `I had one practical question about what happens after someone shows interest but does not move forward the same day.`,
    firstQuestion: 'What happens after someone shows interest but does not buy, book, or schedule right away?',
    confidence: 0.58,
  }));

  const unique = new Map<string, SequenceAngle>();
  for (const angle of angles) {
    if (!unique.has(angle.key)) unique.set(angle.key, angle);
  }
  return Array.from(unique.values()).slice(0, 5);
}

async function enhanceAnglesWithAi(lead: Record<string, unknown>, angles: SequenceAngle[]) {
  if (!env.anthropicApiKey) {
    return {
      sequenceAngles: angles,
      selectedSequenceAngle: angles[0],
    };
  }

  const prompt = `You are generating outreach angles for Clarity Capital Consulting.

The audience is a business owner. The tone is founder-to-founder: direct, useful, and concise.

Do not write a full email. Generate strategic angles Shayan can choose from.

Lead data:
${JSON.stringify({
  company: lead.company,
  industry: lead.industry,
  revenue: lead.revenue || lead.revenueBand,
  rating: lead.rating,
  reviews: lead.reviews,
  websiteAudit: lead.websiteAudit,
  primaryProfitLeak: lead.primaryProfitLeak,
  prepSummary: lead.prepSummary,
}, null, 2)}

Current angles:
${JSON.stringify(angles, null, 2)}

Rules:
- No hype.
- No fake praise.
- No guaranteed savings.
- Say "potential opportunity" when referencing impact.
- Use business-specific evidence when provided.
- If evidence is limited, be clear and assumption-based.

Return ONLY valid JSON:
{
  "recommendedAngleKey": "string",
  "angles": []
}`;

  const text = await runAnthropicPrompt(prompt, 1500);
  const parsed = parseJsonObject<{ recommendedAngleKey?: string; angles?: SequenceAngle[] }>(text);
  if (!parsed?.angles?.length) {
    return {
      sequenceAngles: angles,
      selectedSequenceAngle: angles[0],
    };
  }

  const nextAngles = parsed.angles.filter((angle) => angle.key && angle.oneLine && angle.firstQuestion).slice(0, 5);
  return {
    sequenceAngles: nextAngles,
    selectedSequenceAngle: nextAngles.find((angle) => angle.key === parsed.recommendedAngleKey) || nextAngles[0],
  };
}

export async function generateSequenceAngles(lead: Record<string, unknown>) {
  const baseline = deterministicAngles(lead);
  const result = await enhanceAnglesWithAi(lead, baseline).catch(() => ({
    sequenceAngles: baseline,
    selectedSequenceAngle: baseline[0],
  }));
  const generatedAt = new Date().toISOString();
  const sequenceAngles = result.sequenceAngles.map((angle) => ({ ...angle, generatedAt }));
  const selectedSequenceAngle = sequenceAngles.find((angle) => angle.key === result.selectedSequenceAngle?.key) || sequenceAngles[0];

  return {
    sequenceAngles,
    selectedSequenceAngle,
    selectedSequenceAngleKey: selectedSequenceAngle?.key || null,
  };
}
