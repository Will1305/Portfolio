/**
 * Cloudflare Worker + Static Assets
 * Mantém a chave da Last.fm somente no ambiente do Worker.
 */

const LASTFM_API_URL = 'https://ws.audioscrobbler.com/2.0/';
const DEFAULT_USER = 'I_Will_(Not)';
const LISTENBRAINZ_API_URL = 'https://api.listenbrainz.org/1';
const LISTENBRAINZ_TYPES = new Set(['artists', 'releases', 'recordings', 'listens']);
const LISTENBRAINZ_RANGES = new Set(['all_time', 'week', 'month', 'quarter', 'half_yearly', 'year', 'this_week', 'this_month', 'this_year']);

const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SEARCH_URL = 'https://api.spotify.com/v1/search';
const ALLOWED_SPOTIFY_TYPES = new Set(['artist', 'album', 'track']);

// Cache simples em memória do isolate. Evita pedir um token novo a cada requisição.
let cachedSpotifyToken = null; // { token, expiresAt }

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

async function handleListenBrainz(request) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }

  const requestUrl = new URL(request.url);
  const type = (requestUrl.searchParams.get('type') || '').toLowerCase();
  if (!LISTENBRAINZ_TYPES.has(type)) {
    return jsonResponse({ error: 'Tipo de consulta do ListenBrainz não permitido.' }, 400);
  }

  // O nome é codificado como segmento de URL; os parênteses fazem parte do username.
  const username = DEFAULT_USER;
  const range = requestUrl.searchParams.get('range') || 'all_time';
  const count = boundedInteger(requestUrl.searchParams.get('count'), type === 'listens' ? 10 : 8, 1, 100);
  const endpoint = type === 'listens'
    ? `${LISTENBRAINZ_API_URL}/user/${encodeURIComponent(username)}/listens`
    : `${LISTENBRAINZ_API_URL}/stats/user/${encodeURIComponent(username)}/${type}`;
  const upstreamUrl = new URL(endpoint);
  upstreamUrl.searchParams.set('count', String(count));
  if (type !== 'listens') {
    upstreamUrl.searchParams.set('range', LISTENBRAINZ_RANGES.has(range) ? range : 'all_time');
  }

  try {
    const response = await fetch(upstreamUrl, {
      headers: { 'User-Agent': 'Portfolio-Wired-Soul/1.0 (ListenBrainz integration)' }
    });
    if (response.status === 204) {
      return jsonResponse({ error: 'O ListenBrainz ainda não disponibilizou estatísticas para este período.', code: 'NO_STATS' }, 200, 'public, max-age=120, s-maxage=120');
    }
    const responseText = await response.text();
    if (!response.ok) {
      let errorData = null;
      try { errorData = responseText ? JSON.parse(responseText) : null; } catch { /* resposta não JSON */ }
      return jsonResponse({
        error: response.status === 404 ? 'Usuário não encontrado no ListenBrainz.' : 'O ListenBrainz recusou a solicitação.',
        details: errorData?.error || errorData?.message || responseText.slice(0, 300) || 'A API retornou uma resposta vazia.',
        upstreamStatus: response.status
      }, response.status === 404 ? 404 : 502);
    }

    if (!responseText.trim()) {
      return jsonResponse({
        error: 'O ListenBrainz respondeu sem conteúdo. Tente novamente em alguns minutos.',
        code: 'EMPTY_UPSTREAM_RESPONSE'
      }, 502);
    }

    let data;
    try {
      data = JSON.parse(responseText);
    } catch {
      return jsonResponse({
        error: 'O ListenBrainz retornou uma resposta que não está em formato JSON.',
        code: 'INVALID_UPSTREAM_JSON',
        details: responseText.slice(0, 300)
      }, 502);
    }

    return jsonResponse(data, 200, 'public, max-age=180, s-maxage=180');
  } catch (error) {
    console.error('Erro ao consultar o ListenBrainz:', error);
    return jsonResponse({ error: 'Não foi possível consultar o ListenBrainz agora.' }, 502);
  }
}

async function getSpotifyToken(env) {
  if (cachedSpotifyToken && cachedSpotifyToken.expiresAt > Date.now()) {
    return cachedSpotifyToken.token;
  }

  const credentials = btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`);

  const response = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });

  const data = await response.json();

  if (!response.ok || !data?.access_token) {
    throw new Error('Falha na autenticação com o Spotify.');
  }

  cachedSpotifyToken = {
    token: data.access_token,
    // Renova um pouco antes do vencimento real, por segurança.
    expiresAt: Date.now() + (data.expires_in - 60) * 1000
  };

  return cachedSpotifyToken.token;
}

async function handleSpotify(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }

  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    return jsonResponse(
      { error: 'Os secrets SPOTIFY_CLIENT_ID/SPOTIFY_CLIENT_SECRET não estão configurados no Cloudflare Worker.' },
      500
    );
  }

  const requestUrl = new URL(request.url);
  const type = (requestUrl.searchParams.get('type') || '').toLowerCase();
  const query = (requestUrl.searchParams.get('q') || '').trim();

  if (!ALLOWED_SPOTIFY_TYPES.has(type)) {
    return jsonResponse({ error: 'Tipo de busca do Spotify não permitido.' }, 400);
  }

  if (!query || query.length > 250) {
    return jsonResponse({ error: 'Consulta inválida.' }, 400);
  }

  try {
    const token = await getSpotifyToken(env);

    const searchUrl = new URL(SPOTIFY_SEARCH_URL);
    searchUrl.searchParams.set('q', query);
    searchUrl.searchParams.set('type', type);
    searchUrl.searchParams.set('limit', '1');

    const response = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });

    const data = await response.json();

    if (!response.ok) {
      return jsonResponse(
        { error: 'O Spotify recusou a solicitação.', details: data?.error?.message || null },
        response.status
      );
    }

    const collectionKey = `${type}s`; // artists | albums | tracks
    const item = data?.[collectionKey]?.items?.[0];
    const url = item?.external_urls?.spotify || null;
    // Para faixas, a imagem do álbum é usada como fallback visual quando
    // o ListenBrainz não fornece release_mbid/capa no registro de reprodução.
    const image = type === 'track' ? (item?.album?.images?.[0]?.url || null)
      : type === 'album' ? (item?.images?.[0]?.url || null) : null;

    return jsonResponse({ url, image }, 200, 'public, max-age=3600, s-maxage=3600');
  } catch (error) {
    console.error('Erro ao consultar o Spotify:', error);
    return jsonResponse({ error: 'Não foi possível consultar o Spotify agora.' }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/listenbrainz') {
      return handleListenBrainz(request);
    }

    if (url.pathname === '/api/lastfm') {
      return handleLastFm(request, env);
    }

    if (url.pathname === '/api/spotify') {
      return handleSpotify(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
