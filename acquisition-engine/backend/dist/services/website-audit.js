import { env } from '../config/env.js';
import { runAnthropicPrompt } from './anthropic.js';
function stripHtml(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
function extract(html, pattern) {
    return html.match(pattern)?.[1]?.trim() || '';
}
function boundedScore(value) {
    return Math.max(0, Math.min(100, Math.round(value)));
}
function categoryScore(...checks) {
    if (checks.length === 0)
        return 0;
    return boundedScore((checks.filter(Boolean).length / checks.length) * 100);
}
function buildFinding(category, label, evidence, severity, confidence = 0.8) {
    return { category, label, evidence, severity, confidence };
}
function parseJsonObject(text) {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match)
        return null;
    try {
        return JSON.parse(match[0]);
    }
    catch {
        return null;
    }
}
async function fetchWebsiteEvidence(website) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
        const response = await fetch(website, {
            signal: controller.signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; ClarityAcquisitionBot/1.0)',
            },
        });
        if (!response.ok) {
            throw new Error(`Website returned ${response.status}`);
        }
        const html = await response.text();
        const lower = html.toLowerCase();
        const text = stripHtml(html);
        const socialMatches = html.match(/https?:\/\/(?:www\.)?(?:instagram|facebook|linkedin|tiktok)\.com\/[^"'\s<]+/gi) || [];
        return {
            website,
            status: 'loaded',
            title: extract(html, /<title>([^<]+)<\/title>/i),
            metaDescription: extract(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i),
            textExcerpt: text.slice(0, 2800),
            hasPhone: /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.test(text),
            hasEmail: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text),
            hasContactPage: /href=["'][^"']*(contact|about|location)[^"']*["']/i.test(html),
            hasBookingLink: /(book|schedule|reserve|reservation|appointment|get quote|request quote|order online|start)[^<]{0,80}/i.test(text),
            hasForm: /<form[\s>]/i.test(html) || /(type=["']submit["']|submit[^<]{0,40}(request|contact|book|send))/i.test(html),
            hasCta: /(book|schedule|reserve|call now|contact us|get quote|request|start|order online|learn more)/i.test(text),
            hasViewport: /<meta[^>]+name=["']viewport["']/i.test(html),
            hasTestimonials: /(testimonial|what clients say|customers say|success stor)/i.test(lower),
            hasReviews: /(review|rating|stars|google reviews|yelp)/i.test(lower),
            hasPricingOrMenu: /(pricing|menu|services|packages|rates|estimate)/i.test(lower),
            socialLinkCount: new Set(socialMatches.map((value) => value.toLowerCase())).size,
        };
    }
    finally {
        clearTimeout(timeout);
    }
}
function deterministicAudit(lead, evidence) {
    const findings = [];
    const leadCaptureScore = categoryScore(evidence.hasPhone || evidence.hasEmail, evidence.hasContactPage, evidence.hasForm || evidence.hasBookingLink);
    const ctaClarityScore = categoryScore(evidence.hasCta, evidence.hasBookingLink, evidence.hasPricingOrMenu);
    const trustSignalScore = categoryScore(evidence.hasTestimonials || evidence.hasReviews, evidence.socialLinkCount > 0, Boolean(Number(lead.rating || 0) >= 4.4));
    const bookingFrictionScore = categoryScore(evidence.hasBookingLink, evidence.hasForm, evidence.hasPhone || evidence.hasEmail);
    if (!evidence.hasBookingLink && !evidence.hasForm) {
        findings.push(buildFinding('lead_capture', 'Next step may not be obvious', 'No clear booking, quote, reservation, or submit path was detected on the page.', 'high'));
    }
    if (!evidence.hasCta) {
        findings.push(buildFinding('cta_clarity', 'Call-to-action looks light', 'The site did not show strong action language such as book, schedule, reserve, call, or request.', 'medium'));
    }
    if (!evidence.hasTestimonials && !evidence.hasReviews && Number(lead.reviews || 0) > 100) {
        findings.push(buildFinding('social_proof', 'Public proof may not be carried onto the site', `The lead has ${Number(lead.reviews || 0)} public reviews, but the website did not surface obvious review or testimonial language.`, 'medium'));
    }
    if (!evidence.hasViewport) {
        findings.push(buildFinding('mobile_readiness', 'Mobile setup may need review', 'The homepage did not expose a standard viewport tag in the page markup.', 'medium', 0.65));
    }
    if (!evidence.hasPhone && !evidence.hasEmail && !evidence.hasContactPage) {
        findings.push(buildFinding('contact_access', 'Contact path may be buried', 'No phone, email, or obvious contact page was detected in the extracted website content.', 'high'));
    }
    if (findings.length === 0) {
        findings.push(buildFinding('offer_clarity', 'Website has the basic conversion signals', 'The site shows a visible next step, contact route, and trust indicators. The next check is whether those steps are tracked and followed up.', 'low', 0.7));
    }
    const score = boundedScore((leadCaptureScore * 0.32) + (ctaClarityScore * 0.28) + (trustSignalScore * 0.22) + (bookingFrictionScore * 0.18));
    const topFinding = findings[0];
    return {
        score,
        summary: score >= 75
            ? `${String(lead.company || 'This business')} has the basic website conversion pieces in place. The better opportunity is likely tracking, follow-up, and whether interested visitors are being converted consistently.`
            : `${String(lead.company || 'This business')} may have a practical conversion opportunity on the website. The main issue appears to be ${topFinding.label.toLowerCase()}, which can create friction before an owner ever gets a call or booking.`,
        findings: findings.slice(0, 6),
        leadCaptureScore,
        ctaClarityScore,
        trustSignalScore,
        bookingFrictionScore,
        bestFix: topFinding.category === 'lead_capture'
            ? 'Make the next step impossible to miss: call, book, reserve, request, or send a message.'
            : topFinding.category === 'social_proof'
                ? 'Bring public proof closer to the conversion path instead of leaving it only on third-party platforms.'
                : 'Tighten the page around one clear owner action and track whether that action is converting.',
        firstQuestion: 'How are you currently tracking people who visit the site, show interest, but do not call or book?',
        generatedAt: new Date().toISOString(),
    };
}
async function enhanceAuditWithAi(lead, evidence, audit) {
    if (!env.anthropicApiKey)
        return audit;
    const prompt = `You are a founder-to-founder profit diagnostic assistant for Clarity Capital Consulting.

Review the extracted website evidence and improve the audit wording without inventing facts.

Company: ${String(lead.company || '')}
Industry: ${String(lead.industry || '')}
Revenue band: ${String(lead.revenue || lead.revenueBand || 'unknown')}
Rating/reviews: ${String(lead.rating || 'unknown')} / ${String(lead.reviews || 0)}

Evidence:
${JSON.stringify(evidence, null, 2)}

Current audit:
${JSON.stringify(audit, null, 2)}

Voice rules:
- Direct, concise, and useful.
- No hype.
- No fake compliments.
- No generic marketing language.
- Do not claim certainty where evidence is weak.
- Frame issues as potential missed opportunities or friction.

Return ONLY valid JSON matching the current audit shape.`;
    const text = await runAnthropicPrompt(prompt, 1400);
    const parsed = parseJsonObject(text);
    if (!parsed || !Array.isArray(parsed.findings))
        return audit;
    return {
        ...audit,
        ...parsed,
        score: boundedScore(Number(parsed.score ?? audit.score)),
        findings: parsed.findings.slice(0, 6),
        generatedAt: new Date().toISOString(),
    };
}
export async function generateWebsiteAudit(lead) {
    const website = String(lead.website || '');
    if (!website || website === 'Not listed') {
        throw new Error('No website is available for this lead yet.');
    }
    let evidence;
    try {
        evidence = await fetchWebsiteEvidence(website);
    }
    catch {
        evidence = {
            website,
            status: 'failed',
            title: '',
            metaDescription: '',
            textExcerpt: '',
            hasPhone: false,
            hasEmail: false,
            hasContactPage: false,
            hasBookingLink: false,
            hasForm: false,
            hasCta: false,
            hasViewport: false,
            hasTestimonials: false,
            hasReviews: false,
            hasPricingOrMenu: false,
            socialLinkCount: 0,
        };
    }
    const audit = deterministicAudit(lead, evidence);
    return enhanceAuditWithAi(lead, evidence, audit).catch(() => audit);
}
