function normalize(value) {
    return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function tokens(value) {
    return new Set(normalize(value).split(' ').filter((token) => token.length > 2));
}
function overlapScore(a, b) {
    if (a.size === 0 || b.size === 0)
        return 0;
    let hits = 0;
    for (const item of a) {
        if (b.has(item))
            hits++;
    }
    return hits;
}
function locationToken(input) {
    return normalize(input).split(' ').slice(0, 3);
}
export function resolveIntentMatches(candidates, businesses, input) {
    const matches = [];
    const businessNameFilter = input.businessName ? normalize(input.businessName) : '';
    const locationWords = locationToken(input.location);
    for (const candidate of candidates) {
        const candidateText = `${candidate.title} ${candidate.body}`;
        const candidateTokens = tokens(candidateText);
        let best = null;
        for (const business of businesses) {
            const matchedReasons = [];
            let score = 0;
            const companyText = normalize(business.company);
            const businessTokens = tokens(`${business.company} ${business.website || ''} ${business.address || ''}`);
            if (businessNameFilter && companyText.includes(businessNameFilter)) {
                score += 28;
                matchedReasons.push('matches requested business name');
            }
            if (candidateText.toLowerCase().includes(business.company.toLowerCase())) {
                score += 36;
                matchedReasons.push('company mentioned in Reddit post');
            }
            const overlap = overlapScore(candidateTokens, businessTokens);
            if (overlap > 0) {
                score += Math.min(overlap * 8, 24);
                matchedReasons.push(`token overlap ${overlap}`);
            }
            const addressText = normalize(business.address || '');
            if (locationWords.some((word) => addressText.includes(word) || candidateText.toLowerCase().includes(word))) {
                score += 12;
                matchedReasons.push('location overlap');
            }
            if (String(business.website || '').length > 0) {
                score += 6;
            }
            if (String(business.ownerEmail || '').length > 0 || String(business.phone || '').length > 0) {
                score += 10;
            }
            if (score >= 32 && (!best || score > best.matchScore)) {
                best = {
                    candidate,
                    company: business.company,
                    ownerName: business.ownerName,
                    ownerTitle: business.ownerTitle,
                    website: business.website,
                    address: business.address,
                    phone: business.phone,
                    rating: business.rating,
                    reviews: business.reviews,
                    revenue: business.revenue,
                    ownerEmail: business.ownerEmail,
                    matchScore: score,
                    matchedReasons,
                    sourceProvider: 'reddit_intent',
                };
            }
        }
        if (best) {
            matches.push(best);
        }
    }
    return matches
        .sort((a, b) => (b.candidate.intentScore + b.matchScore) - (a.candidate.intentScore + a.matchScore))
        .slice(0, input.leadCount);
}
