import { runAnthropicPrompt } from './anthropic.js';
import { runExternalGoogleSearch } from './external-search.js';

export type QuoraIntentCandidate = {
  source: 'quora';
  questionId: string;
  title: string;
  snippet: string;
  url: string;
  painSignals: string[];
  painSummary: string;
  intentScore: number;
  confidence: number;
};

type QuoraIntentSearchInput = {
  industry: string;
  location: string;
  businessName?: string | null;
  leadCount: number;
};

function bounded(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function painKeywords(industry: string) {
  const generic = ['profit', 'margin', 'struggling', 'declining', 'costs', 'pricing', 'customers', 'conversion', 'sales'];
  if (industry.toLowerCase().includes('restaurant')) {
    return [...generic, 'food costs', 'delivery fees', 'slow nights', 'menu pricing'];
  }
  return generic;
}

function scoreQuestion(title: string, snippet: string, industry: string) {
  const text = `${title} ${snippet}`.toLowerCase();
  const signals = painKeywords(industry).filter((keyword) => text.includes(keyword.toLowerCase()));
  const intentScore = bounded(
    (signals.length * 14)
    + (/how do i|what should i do|why is|best way to|struggling/i.test(text) ? 22 : 8)
    + (/business|owner|founder|restaurant|company/i.test(text) ? 18 : 6),
  );
  return {
    signals: signals.slice(0, 6),
    intentScore,
    confidence: bounded((signals.length * 15) + 30, 0, 92) / 100,
  };
}

function extractQuestionId(url: string) {
  const clean = url.split('?')[0] || url;
  return clean.split('/').filter(Boolean).pop() || clean;
}

function buildQueries(input: QuoraIntentSearchInput) {
  const businessTarget = input.businessName?.trim();
  if (businessTarget) {
    return [
      `site:quora.com "${businessTarget}" ${input.location}`,
      `site:quora.com "${businessTarget}" struggling`,
    ];
  }
  return [
    `site:quora.com ${input.industry} ${input.location} struggling`,
    `site:quora.com ${input.industry} ${input.location} profit`,
    `site:quora.com ${input.industry} ${input.location} pricing`,
  ];
}

function parseSearchResults(results: Awaited<ReturnType<typeof runExternalGoogleSearch>>, industry: string) {
  return results
    .filter((result) => result.link.includes('quora.com'))
    .map((result) => {
      const scored = scoreQuestion(result.title, result.snippet, industry);
      return {
        source: 'quora' as const,
        questionId: extractQuestionId(result.link),
        title: result.title,
        snippet: result.snippet,
        url: result.link,
        painSignals: scored.signals,
        painSummary: result.snippet || result.title,
        intentScore: scored.intentScore,
        confidence: scored.confidence,
      };
    })
    .filter((item) => item.intentScore >= 38);
}

function parseJsonArray<T>(text: string): T[] | null {
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as T[];
  } catch {
    return null;
  }
}

async function refineWithAi(input: QuoraIntentSearchInput, candidates: QuoraIntentCandidate[]) {
  if (!candidates.length) return candidates;
  try {
    const prompt = `You are refining Quora pain-signal candidates for Clarity Capital Consulting.

Industry: ${input.industry}
Location: ${input.location}

Candidates:
${JSON.stringify(candidates.slice(0, 12), null, 2)}

Return ONLY valid JSON array:
[
  {
    "questionId": "string",
    "keep": true,
    "summary": "string",
    "signals": ["string"],
    "intentScore": 70
  }
]`;
    const text = await runAnthropicPrompt(prompt, 1200);
    const parsed = parseJsonArray<Array<{ questionId: string; keep: boolean; summary?: string; signals?: string[]; intentScore?: number }>[number]>(text);
    if (!parsed) return candidates;
    const byId = new Map(parsed.map((item) => [item.questionId, item]));
    return candidates
      .map((candidate) => {
        const update = byId.get(candidate.questionId);
        if (!update) return candidate;
        return {
          ...candidate,
          painSummary: update.summary || candidate.painSummary,
          painSignals: Array.isArray(update.signals) && update.signals.length ? update.signals : candidate.painSignals,
          intentScore: bounded(Number(update.intentScore ?? candidate.intentScore)),
        };
      })
      .filter((candidate) => byId.get(candidate.questionId)?.keep !== false);
  } catch {
    return candidates;
  }
}

export async function discoverQuoraIntentCandidates(input: QuoraIntentSearchInput) {
  const batches = await Promise.all(buildQueries(input).map((query) => runExternalGoogleSearch(query, 10).catch(() => [])));
  const byId = new Map<string, QuoraIntentCandidate>();
  for (const batch of batches) {
    for (const item of parseSearchResults(batch, input.industry)) {
      const existing = byId.get(item.questionId);
      if (!existing || item.intentScore > existing.intentScore) {
        byId.set(item.questionId, item);
      }
    }
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => b.intentScore - a.intentScore)
    .slice(0, Math.max(input.leadCount * 3, 18));
  return refineWithAi(input, merged);
}
