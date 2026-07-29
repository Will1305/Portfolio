/**
 * Cloudflare Worker + Static Assets
 * Mantém a chave da Last.fm somente no ambiente do Worker.
 */

const LASTFM_API_URL = 'https://ws.audioscrobbler.com/2.0/';
const DEFAULT_USER = 'Banana_Cosmica';

const ALLOWED_METHODS = new Set([
  'artist.gettopalbums',
  'user.gettopartists',
  'user.gettopalbums',
  'user.getrecenttracks'
]);

const ALLOWED_PERIODS = new Set([
  'overall',
  '7day',
  '1month',
  '3month',
  '6month',
  '12month'
]);

function jsonResponse(body, status = 200, cacheControl = 'no-store') {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function boundedInteger(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

async function handleLastFm(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }

  if (!env.LASTFM_API_KEY) {
    return jsonResponse(
      { error: 'O secret LASTFM_API_KEY não está configurado no Cloudflare Worker.' },
      500
    );
  }

  const requestUrl = new URL(request.url);
  const method = (requestUrl.searchParams.get('method') || '').toLowerCase();

  if (!ALLOWED_METHODS.has(method)) {
    return jsonResponse({ error: 'Método da Last.fm não permitido.' }, 400);
  }

  const lastFmUrl = new URL(LASTFM_API_URL);
  lastFmUrl.searchParams.set('method', method);
  lastFmUrl.searchParams.set('api_key', env.LASTFM_API_KEY);
  lastFmUrl.searchParams.set('format', 'json');

  if (method.startsWith('user.')) {
    const requestedUser = requestUrl.searchParams.get('user');
    lastFmUrl.searchParams.set(
      'user',
      requestedUser === DEFAULT_USER ? requestedUser : DEFAULT_USER
    );
  }

  if (method === 'artist.gettopalbums') {
    const artist = (requestUrl.searchParams.get('artist') || '').trim();
    if (!artist || artist.length > 200) {
      return jsonResponse({ error: 'Artista inválido.' }, 400);
    }
    lastFmUrl.searchParams.set('artist', artist);
  }

  const limit = boundedInteger(requestUrl.searchParams.get('limit'), 8, 1, 20);
  lastFmUrl.searchParams.set('limit', String(limit));

  if (method === 'user.gettopartists' || method === 'user.gettopalbums') {
    const requestedPeriod = requestUrl.searchParams.get('period') || 'overall';
    lastFmUrl.searchParams.set(
      'period',
      ALLOWED_PERIODS.has(requestedPeriod) ? requestedPeriod : 'overall'
    );
  }

  if (method === 'user.getrecenttracks') {
    lastFmUrl.searchParams.set(
      'extended',
      requestUrl.searchParams.get('extended') === '1' ? '1' : '0'
    );
  }

  try {
    const response = await fetch(lastFmUrl, {
      headers: { 'User-Agent': 'Wired-Soul-Portfolio/1.0' }
    });
    const data = await response.json();

    if (!response.ok || data?.error) {
      return jsonResponse(
        {
          error: 'A Last.fm recusou a solicitação.',
          details: data?.message || null
        },
        response.ok ? 502 : response.status
      );
    }

    return jsonResponse(data, 200, 'public, max-age=60, s-maxage=60');
  } catch (error) {
    console.error('Erro ao consultar a Last.fm:', error);
    return jsonResponse({ error: 'Não foi possível consultar a Last.fm agora.' }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/lastfm') {
      return handleLastFm(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
