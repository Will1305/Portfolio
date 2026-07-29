/**
 * Cloudflare Pages Function
 * Proxy protegido para os métodos públicos usados pelo site na Last.fm.
 *
 * A chave deve ser cadastrada no Cloudflare Pages como secret:
 * LASTFM_API_KEY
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

export async function onRequestGet(context) {
  const apiKey = context.env.LASTFM_API_KEY;

  if (!apiKey) {
    return jsonResponse(
      { error: 'O secret LASTFM_API_KEY não está configurado no Cloudflare Pages.' },
      500
    );
  }

  const requestUrl = new URL(context.request.url);
  const method = (requestUrl.searchParams.get('method') || '').toLowerCase();

  if (!ALLOWED_METHODS.has(method)) {
    return jsonResponse({ error: 'Método da Last.fm não permitido.' }, 400);
  }

  const lastFmUrl = new URL(LASTFM_API_URL);
  lastFmUrl.searchParams.set('method', method);
  lastFmUrl.searchParams.set('api_key', apiKey);
  lastFmUrl.searchParams.set('format', 'json');

  if (method.startsWith('user.')) {
    const requestedUser = requestUrl.searchParams.get('user');
    const user = requestedUser === DEFAULT_USER ? requestedUser : DEFAULT_USER;
    lastFmUrl.searchParams.set('user', user);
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
    const period = ALLOWED_PERIODS.has(requestedPeriod) ? requestedPeriod : 'overall';
    lastFmUrl.searchParams.set('period', period);
  }

  if (method === 'user.getrecenttracks') {
    const extended = requestUrl.searchParams.get('extended') === '1' ? '1' : '0';
    lastFmUrl.searchParams.set('extended', extended);
  }

  try {
    const response = await fetch(lastFmUrl.toString(), {
      headers: { 'User-Agent': 'Wired-Soul-Portfolio/1.0' }
    });

    const data = await response.json();

    if (!response.ok || data?.error) {
      return jsonResponse(
        { error: 'A Last.fm recusou a solicitação.', details: data?.message || null },
        response.ok ? 502 : response.status
      );
    }

    return jsonResponse(data, 200, 'public, max-age=60, s-maxage=60');
  } catch (error) {
    console.error('Erro ao consultar a Last.fm:', error);
    return jsonResponse({ error: 'Não foi possível consultar a Last.fm agora.' }, 502);
  }
}

export function onRequest(context) {
  if (context.request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }

  return onRequestGet(context);
}
