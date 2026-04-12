import dotenv from 'dotenv';
dotenv.config();
function required(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
}
export const env = {
    port: Number(process.env.PORT || 4100),
    nodeEnv: process.env.NODE_ENV || 'development',
    databaseUrl: process.env.DATABASE_URL || '',
    redisUrl: process.env.REDIS_URL || '',
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
    searchProvider: process.env.SEARCH_PROVIDER || '',
    googlePlacesApiKey: process.env.GOOGLE_PLACES_API_KEY || '',
    serpApiKey: process.env.SERPAPI_KEY || '',
    crmBaseUrl: process.env.CRM_BASE_URL || '',
    crmApiKey: process.env.CRM_API_KEY || '',
    crmSessionCookie: process.env.CRM_SESSION_COOKIE || '',
    crmSequenceId: process.env.CRM_SEQUENCE_ID || '',
    required,
};
