import { CONFIG_STORAGE_KEY, DEFAULT_API_URL } from '../config/defaults.js';

/**
 * Loads the persisted Google Apps Script connection config from localStorage.
 */
export function loadConnectionConfig(storage = globalThis.localStorage) {
  const fallback = {
    apiUrl: DEFAULT_API_URL,
    secretKey: '',
  };

  if (!storage) return fallback;

  try {
    const raw = storage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw);
    return {
      apiUrl: typeof parsed.apiUrl === 'string' ? parsed.apiUrl.trim() : DEFAULT_API_URL,
      secretKey: typeof parsed.secretKey === 'string' ? parsed.secretKey.trim() : '',
    };
  } catch (err) {
    console.error('Failed to load connection config:', err);
    return fallback;
  }
}

/**
 * Saves the Apps Script Web App URL and optional secret key to localStorage.
 */
export function saveConnectionConfig({ apiUrl = '', secretKey = '' }, storage = globalThis.localStorage) {
  const clean = {
    apiUrl: String(apiUrl || '').trim(),
    secretKey: String(secretKey || '').trim(),
  };

  if (storage) {
    try {
      storage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(clean));
    } catch (err) {
      console.error('Failed to save connection config:', err);
    }
  }

  return clean;
}

/**
 * Clears the stored Apps Script connection config (returns app to Demo Mode).
 */
export function clearConnectionConfig(storage = globalThis.localStorage) {
  if (storage) {
    try {
      storage.removeItem(CONFIG_STORAGE_KEY);
    } catch (err) {
      console.error('Failed to clear connection config:', err);
    }
  }
  return { apiUrl: '', secretKey: '' };
}

/**
 * Returns true when an Apps Script Web App URL is configured.
 */
export function isSheetConfigured(storage = globalThis.localStorage) {
  return Boolean(loadConnectionConfig(storage).apiUrl);
}

/**
 * Parses ?api=<url>&key=<secret> query params on startup, saves them to localStorage,
 * and cleans the browser address bar with history.replaceState.
 */
export function applySetupParamsFromUrl() {
  if (typeof window === 'undefined' || !window.location) {
    return { applied: false };
  }

  const params = new URLSearchParams(window.location.search);
  const api = params.get('api');
  const key = params.get('key');

  if (!api || !api.trim()) {
    return { applied: false };
  }

  const saved = saveConnectionConfig({
    apiUrl: api.trim(),
    secretKey: key ? key.trim() : '',
  });

  // Clean query parameters from address bar so the secret isn't left sitting in the URL
  if (window.history && typeof window.history.replaceState === 'function') {
    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  return { applied: true, config: saved };
}

/**
 * Builds a one-tap shareable onboarding URL for teammates or mobile home screen setup.
 */
export function buildShareableSetupLink({ apiUrl, secretKey }) {
  const trimmedUrl = String(apiUrl || '').trim();
  if (!trimmedUrl) return '';

  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams();
  params.set('api', trimmedUrl);

  const trimmedKey = String(secretKey || '').trim();
  if (trimmedKey) {
    params.set('key', trimmedKey);
  }

  return `${base}?${params.toString()}`;
}
