import { createClient } from '@supabase/supabase-js';

const ENV_URL = import.meta.env.VITE_SUPABASE_URL || '';
const ENV_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

let cachedKey = '';
let cachedClient = null;

export function getEnvSupabaseConfig() {
    return {
        url: ENV_URL,
        anonKey: ENV_KEY,
    };
}

export function getSupabaseClient(customUrl = '', customKey = '') {
    const url = (customUrl || ENV_URL).trim();
    const key = (customKey || ENV_KEY).trim();

    if (!url || !key) return null;

    const cacheId = `${url}::${key}`;
    if (cachedClient && cachedKey === cacheId) {
        return cachedClient;
    }

    cachedClient = createClient(url, key, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
    cachedKey = cacheId;
    return cachedClient;
}

export function isSupabaseConfigured(customUrl = '', customKey = '') {
    const url = (customUrl || ENV_URL).trim();
    const key = (customKey || ENV_KEY).trim();
    return Boolean(url && key);
}
