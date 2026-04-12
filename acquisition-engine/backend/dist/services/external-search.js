import { env } from '../config/env.js';
function ensureSerpApi() {
    if (!env.serpApiKey) {
        throw new Error('SERPAPI_KEY is required for unconventional source discovery.');
    }
}
export async function runExternalGoogleSearch(query, num = 10) {
    ensureSerpApi();
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google');
    url.searchParams.set('q', query);
    url.searchParams.set('num', String(num));
    url.searchParams.set('api_key', env.serpApiKey);
    const response = await fetch(url, {
        headers: {
            'User-Agent': 'ClarityAcquisitionEngine/1.0',
        },
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data?.error || `External search failed (${response.status}).`);
    }
    const results = Array.isArray(data.organic_results) ? data.organic_results : [];
    return results
        .map((item) => ({
        title: String(item.title || '').trim(),
        link: String(item.link || '').trim(),
        snippet: String(item.snippet || '').trim(),
    }))
        .filter((item) => item.title && item.link);
}
