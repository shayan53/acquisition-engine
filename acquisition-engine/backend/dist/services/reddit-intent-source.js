import { env } from '../config/env.js';
import { runAnthropicPrompt } from './anthropic.js';
function bounded(value, min = 0, max = 100) {
    return Math.max(min, Math.min(max, Math.round(value)));
}
function stripHtml(value) {
    return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
function painKeywords(industry) {
    const lower = industry.toLowerCase();
    const generic = ['profit', 'margin', 'slow', 'declining', 'struggling', 'costs', 'follow up', 'pricing', 'bookings', 'conversion'];
    if (lower.includes('restaurant')) {
        return [...generic, 'delivery fees', 'slow nights', 'menu pricing', 'food costs', 'table turns'];
    }
    if (lower.includes('hvac')) {
        return [...generic, 'slow season', 'quote', 'close rate', 'lead response'];
    }
    return generic;
}
function industrySubreddits(industry) {
    const lower = industry.toLowerCase();
    if (lower.includes('restaurant') || lower.includes('food') || lower.includes('cafe') || lower.includes('bar')) {
        return ['r/KitchenConfidential', 'r/restaurantowners', 'r/smallbusiness'];
    }
    if (lower.includes('hvac') || lower.includes('plumb') || lower.includes('electri') || lower.includes('contractor')) {
        return ['r/HVAC', 'r/Plumbing', 'r/ContractorTalk', 'r/smallbusiness'];
    }
    if (lower.includes('dental') || lower.includes('medical') || lower.includes('clinic')) {
        return ['r/Dentistry', 'r/medicine', 'r/smallbusiness'];
    }
    if (lower.includes('salon') || lower.includes('spa') || lower.includes('barber') || lower.includes('beauty')) {
        return ['r/hairstylist', 'r/smallbusiness'];
    }
    if (lower.includes('auto') || lower.includes('car') || lower.includes('mechanic')) {
        return ['r/MechanicAdvice', 'r/AutoMechanic', 'r/smallbusiness'];
    }
    return ['r/smallbusiness', 'r/Entrepreneur', 'r/startups'];
}
function buildQueries(input) {
    if (input.businessName?.trim()) {
        return [`"${input.businessName.trim()}" ${input.location}`];
    }
    const subreddits = industrySubreddits(input.industry);
    // Mix subreddit-targeted searches with general pain queries for broader coverage
    return [
        `subreddit:${subreddits[0].replace('r/', '')} ${input.industry} profit margin`,
        `subreddit:${subreddits[1]?.replace('r/', '') || 'smallbusiness'} ${input.industry} struggling`,
        `${input.industry} owner profit ${input.location}`,
        `${input.industry} business costs struggling`,
    ].slice(0, 4);
}
function extractPainSignals(text, industry) {
    const lower = text.toLowerCase();
    return painKeywords(industry).filter((keyword) => lower.includes(keyword.toLowerCase()));
}
function scoreCandidate(title, body, score, comments, industry) {
    const text = `${title} ${body}`;
    const signals = extractPainSignals(text, industry);
    const intentScore = bounded((signals.length * 14)
        + (score >= 5 ? 16 : score >= 2 ? 10 : 4)
        + (comments >= 3 ? 14 : comments > 0 ? 8 : 2)
        + (/help|advice|how do i|what should i do|struggling|problem|issue/i.test(text) ? 20 : 0)
        + (/owner|founder|my business|our business|we run/i.test(text) ? 18 : 0));
    return {
        painSignals: signals.slice(0, 6),
        intentScore,
        confidence: bounded((signals.length * 12) + (comments >= 2 ? 20 : 8) + (score >= 3 ? 20 : 10), 0, 95) / 100,
    };
}
function parseRedditListing(payload, industry) {
    const children = Array.isArray(payload?.data?.children) ? payload.data.children : [];
    return children
        .map((child) => child?.data)
        .filter(Boolean)
        .map((post) => {
        const title = String(post.title || '').trim();
        const body = stripHtml(String(post.selftext || ''));
        const scored = scoreCandidate(title, body, Number(post.score || 0), Number(post.num_comments || 0), industry);
        return {
            source: 'reddit',
            postId: String(post.id || ''),
            subreddit: String(post.subreddit || ''),
            title,
            body,
            author: String(post.author || 'unknown'),
            permalink: `https://www.reddit.com${String(post.permalink || '')}`,
            createdAt: new Date(Number(post.created_utc || 0) * 1000 || Date.now()).toISOString(),
            score: Number(post.score || 0),
            commentCount: Number(post.num_comments || 0),
            painSignals: scored.painSignals,
            painSummary: body.slice(0, 260) || title,
            intentScore: scored.intentScore,
            confidence: scored.confidence,
        };
    })
        .filter((item) => item.title && item.intentScore >= 20);
}
async function fetchRedditQuery(query, industry) {
    const url = new URL('https://www.reddit.com/search.json');
    url.searchParams.set('q', query);
    url.searchParams.set('sort', 'new');
    url.searchParams.set('limit', '25');
    url.searchParams.set('type', 'link');
    const response = await fetch(url, {
        headers: {
            'User-Agent': env.nodeEnv === 'production' ? 'ClarityCapitalConsultingAcquisition/1.0' : 'ClarityCapitalConsultingAcquisition/dev',
        },
    });
    if (!response.ok) {
        throw new Error(`Reddit request failed (${response.status}).`);
    }
    const payload = await response.json();
    return parseRedditListing(payload, industry);
}
function parseJsonArray(text) {
    const match = text.match(/\[[\s\S]*\]/);
    if (!match)
        return null;
    try {
        return JSON.parse(match[0]);
    }
    catch {
        return null;
    }
}
async function refineWithAi(input, candidates) {
    if (!env.anthropicApiKey || candidates.length === 0)
        return candidates;
    const prompt = `You are refining Reddit pain-signal candidates for Clarity Capital Consulting.

Industry: ${input.industry}
Location: ${input.location}

Candidates:
${JSON.stringify(candidates.slice(0, 12), null, 2)}

Task:
- keep only posts that likely reflect a real operator, founder, or business-side pain signal
- tighten the pain summary
- keep it conservative

Return ONLY valid JSON array:
[
  {
    "postId": "string",
    "keep": true,
    "summary": "string",
    "signals": ["string"],
    "intentScore": 72
  }
]`;
    const text = await runAnthropicPrompt(prompt, 1400);
    const refined = parseJsonArray(text);
    if (!refined)
        return candidates;
    const byId = new Map(refined.map((item) => [item.postId, item]));
    return candidates
        .map((candidate) => {
        const update = byId.get(candidate.postId);
        if (!update)
            return candidate;
        return {
            ...candidate,
            painSummary: update.summary || candidate.painSummary,
            painSignals: Array.isArray(update.signals) && update.signals.length ? update.signals : candidate.painSignals,
            intentScore: bounded(Number(update.intentScore ?? candidate.intentScore)),
        };
    })
        .filter((candidate) => byId.get(candidate.postId)?.keep !== false);
}
export async function discoverRedditIntentCandidates(input) {
    const queries = buildQueries(input);
    const results = await Promise.all(queries.map((query) => fetchRedditQuery(query, input.industry).catch(() => [])));
    const byId = new Map();
    for (const batch of results) {
        for (const item of batch) {
            const existing = byId.get(item.postId);
            if (!existing || item.intentScore > existing.intentScore) {
                byId.set(item.postId, item);
            }
        }
    }
    const merged = Array.from(byId.values())
        .sort((a, b) => b.intentScore - a.intentScore)
        .slice(0, Math.max(input.leadCount * 3, 18));
    return refineWithAi(input, merged).catch(() => merged);
}
