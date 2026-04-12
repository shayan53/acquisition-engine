import { env } from '../config/env.js';
export async function runAnthropicPrompt(prompt, maxTokens = 1600) {
    if (!env.anthropicApiKey) {
        throw new Error('ANTHROPIC_API_KEY is not configured.');
    }
    const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-api-key': env.anthropicApiKey,
            'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
            model: 'claude-sonnet-4-6',
            max_tokens: maxTokens,
            messages: [{ role: 'user', content: prompt }],
        }),
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data?.error?.message || 'Anthropic request failed');
    }
    return String(data?.content?.[0]?.text || '');
}
export async function generateLeadPrep(prompt) {
    return runAnthropicPrompt(prompt, 4000);
}
