/**
 * Cloudflare Worker + Static Assets
 * Integração Spotify com credenciais e tokens pessoais protegidos no Worker.
 */


const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SEARCH_URL = 'https://api.spotify.com/v1/search';
const ALLOWED_SPOTIFY_TYPES = new Set(['artist', 'album', 'track']);

// Cache simples em memória do isolate. Evita pedir um token novo a cada requisição.
let cachedSpotifyToken = null; // { token, expiresAt }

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
    // a busca pública do Spotify fornece a capa do lançamento correspondente.
    const image = type === 'track' ? (item?.album?.images?.[0]?.url || null)
      : type === 'album' ? (item?.images?.[0]?.url || null) : null;

    return jsonResponse({ url, image }, 200, 'public, max-age=3600, s-maxage=3600');
  } catch (error) {
    console.error('Erro ao consultar o Spotify:', error);
    return jsonResponse({ error: 'Não foi possível consultar o Spotify agora.' }, 502);
  }
}


const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
const SPOTIFY_USER_SCOPES = 'user-top-read user-read-recently-played';
const SPOTIFY_RANGES = new Set(['short_term', 'medium_term', 'long_term']);

function getCookie(request, name) {
  const cookieHeader = request.headers.get('Cookie') || '';
  const part = cookieHeader.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : null;
}

function spotifyRedirectUri(request, env) {
  return env.SPOTIFY_REDIRECT_URI || `${new URL(request.url).origin}/api/spotify/callback`;
}

function redirectResponse(url, cookies = []) {
  const headers = new Headers({ Location: url, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}

function spotifyCookie(name, value, maxAge, path = '/api/spotify') {
  return `${name}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=Lax; Path=${path}; Max-Age=${maxAge}`;
}

async function handleSpotifyAuth(request, env) {
  if (request.method !== 'GET') return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  // A autorização inicial é restrita ao proprietário por uma chave temporária guardada como secret.
  const setupKey = new URL(request.url).searchParams.get('key');
  if (!env.SPOTIFY_SETUP_KEY || !setupKey || setupKey !== env.SPOTIFY_SETUP_KEY) {
    return jsonResponse({ error: 'A configuração da conta Spotify é restrita ao proprietário.' }, 403);
  }
  if (!env.SPOTIFY_TOKENS) return jsonResponse({ error: 'A vinculação KV SPOTIFY_TOKENS não está configurada.' }, 500);
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    return jsonResponse({ error: 'Configure SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET nos secrets do Worker.' }, 500);
  }
  const stateBytes = new Uint8Array(32);
  crypto.getRandomValues(stateBytes);
  const state = Array.from(stateBytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const redirectUri = spotifyRedirectUri(request, env);
  const authorizeUrl = new URL(SPOTIFY_AUTHORIZE_URL);
  authorizeUrl.searchParams.set('client_id', env.SPOTIFY_CLIENT_ID);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('redirect_uri', redirectUri);
  authorizeUrl.searchParams.set('scope', SPOTIFY_USER_SCOPES);
  authorizeUrl.searchParams.set('state', state);
  return redirectResponse(authorizeUrl.toString(), [spotifyCookie('spotify_oauth_state', state, 600)]);
}

async function handleSpotifyCallback(request, env) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const state = requestUrl.searchParams.get('state');
  const savedState = getCookie(request, 'spotify_oauth_state');
  const stateClear = spotifyCookie('spotify_oauth_state', '', 0);
  const returnUrl = new URL('/musica.html', requestUrl.origin);

  if (requestUrl.searchParams.get('error')) {
    returnUrl.searchParams.set('spotify_error', 'authorization_denied');
    return redirectResponse(returnUrl.toString(), [stateClear]);
  }
  if (!code || !state || !savedState || state !== savedState) {
    returnUrl.searchParams.set('spotify_error', 'invalid_state');
    return redirectResponse(returnUrl.toString(), [stateClear]);
  }

  try {
    const credentials = btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`);
    const tokenResponse = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: spotifyRedirectUri(request, env)
      })
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData?.refresh_token) {
      console.error('Falha na troca do código OAuth do Spotify:', tokenData?.error || tokenResponse.status);
      returnUrl.searchParams.set('spotify_error', 'token_exchange');
      return redirectResponse(returnUrl.toString(), [stateClear]);
    }
    // O refresh token fica no KV do Worker, nunca no navegador do visitante.
    await env.SPOTIFY_TOKENS.put('owner_refresh_token', tokenData.refresh_token);
    returnUrl.searchParams.set('spotify', 'connected');
    return redirectResponse(returnUrl.toString(), [stateClear]);
  } catch (error) {
    console.error('Erro no callback OAuth do Spotify:', error);
    returnUrl.searchParams.set('spotify_error', 'callback');
    return redirectResponse(returnUrl.toString(), [stateClear]);
  }
}

async function refreshSpotifyUserToken(refreshToken, env) {
  const credentials = btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`);
  const response = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken })
  });
  const data = await response.json();
  if (!response.ok || !data?.access_token) {
    const error = new Error('A autorização do Spotify expirou ou foi revogada. Conecte sua conta novamente.');
    error.code = 'SPOTIFY_REAUTH_REQUIRED';
    throw error;
  }
  return { accessToken: data.access_token, refreshToken: data.refresh_token || refreshToken };
}

async function fetchSpotifyUserEndpoint(path, accessToken) {
  const response = await fetch(`${SPOTIFY_API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `Spotify API respondeu HTTP ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function buildSpotifyAlbumRanking(topTracks) {
  const albums = new Map();
  (topTracks || []).forEach((track, index) => {
    const album = track?.album;
    if (!album) return;
    const key = album.id || `${album.name}|${(album.artists || []).map(a => a.name).join(',')}`;
    if (!albums.has(key)) {
      albums.set(key, {
        id: album.id || null,
        name: album.name || 'Álbum sem título',
        artists: album.artists || track.artists || [],
        image: album.images?.[0]?.url || null,
        url: album.external_urls?.spotify || null,
        tracksInTop: 0,
        firstTrackRank: index + 1
      });
    }
    albums.get(key).tracksInTop += 1;
  });
  return Array.from(albums.values())
    .sort((a, b) => b.tracksInTop - a.tracksInTop || a.firstTrackRank - b.firstTrackRank)
    .slice(0, 8);
}

async function handleSpotifyMe(request, env) {
  if (request.method !== 'GET') return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    return jsonResponse({ error: 'As credenciais do Spotify não estão configuradas no Worker.' }, 500);
  }
  if (!env.SPOTIFY_TOKENS) return jsonResponse({ error: 'A vinculação KV SPOTIFY_TOKENS não está configurada.' }, 500);
  const refreshToken = await env.SPOTIFY_TOKENS.get('owner_refresh_token');
  if (!refreshToken) return jsonResponse({ error: 'A conta Spotify do proprietário ainda não foi conectada.', code: 'OWNER_SETUP_REQUIRED' }, 503);

  const requestUrl = new URL(request.url);
  const requestedRange = requestUrl.searchParams.get('range') || 'medium_term';
  const range = SPOTIFY_RANGES.has(requestedRange) ? requestedRange : 'medium_term';

  try {
    const auth = await refreshSpotifyUserToken(refreshToken, env);
    const [artistsData, tracksData, recentData] = await Promise.all([
      fetchSpotifyUserEndpoint(`/me/top/artists?limit=8&time_range=${range}`, auth.accessToken),
      fetchSpotifyUserEndpoint(`/me/top/tracks?limit=50&time_range=${range}`, auth.accessToken),
      fetchSpotifyUserEndpoint('/me/player/recently-played?limit=10', auth.accessToken)
    ]);
    const allTopTracks = tracksData?.items || [];
    const result = {
      range,
      artists: (artistsData?.items || []).slice(0, 8),
      tracks: allTopTracks.slice(0, 10),
      albums: buildSpotifyAlbumRanking(allTopTracks),
      recent: (recentData?.items || []).slice(0, 10)
    };
    const response = jsonResponse(result, 200, 'private, no-store');
    if (auth.refreshToken !== refreshToken) {
      await env.SPOTIFY_TOKENS.put('owner_refresh_token', auth.refreshToken);
    }
    // O navegador não armazena credenciais; o cache compartilhado reduz chamadas à API do Spotify.
    response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=300');
    return response;
  } catch (error) {
    console.error('Erro ao consultar dados pessoais do Spotify:', error);
    if (error.code === 'SPOTIFY_REAUTH_REQUIRED') {
      return jsonResponse({ error: 'A autorização do proprietário expirou ou foi revogada. É necessário reconectar a conta.', code: 'OWNER_REAUTH_REQUIRED' }, 503);
    }
    return jsonResponse({
      error: error.message || 'Não foi possível consultar seus dados no Spotify.',
      upstreamStatus: error.status || null
    }, error.status === 429 ? 429 : 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/spotify/auth') return handleSpotifyAuth(request, env);
    if (url.pathname === '/api/spotify/callback') return handleSpotifyCallback(request, env);
    if (url.pathname === '/api/spotify/me') return handleSpotifyMe(request, env);

    if (url.pathname === '/api/spotify') {
      return handleSpotify(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
