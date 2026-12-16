/**
 * Cloudflare Worker + Static Assets
 *
 * Rotas da API:
 *  - /api/music   → artistas e álbuns mais ouvidos do mês (ListenBrainz)
 *  - /api/recent  → músicas recentes + "tocando agora" (a página consulta a cada ~60 s)
 *  - /api/cover   → resolve capa de álbum/música e foto de artista (CAA → Deezer → iTunes → Wikipédia → Spotify)
 *  - /api/spotify → busca no Spotify (opcional; só funciona se os secrets existirem)
 *
 * Variáveis opcionais do Worker:
 *  - LISTENBRAINZ_USER                          (padrão: DEFAULT_LISTENBRAINZ_USER)
 *  - SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET  (link direto da faixa e última fonte de capas)
 */

const LISTENBRAINZ_API_URL = 'https://api.listenbrainz.org/1';
const DEFAULT_LISTENBRAINZ_USER = 'I_Will_(Not)';
const USER_AGENT = 'Portfolio-Wired-Soul/2.0 (ListenBrainz integration)';

const TOP_COUNT = 8;             // itens nos rankings de artistas e álbuns
const RECENT_COUNT = 10;         // músicas recentes
const FALLBACK_LISTENS = 200;    // amostra usada se o ListenBrainz ainda não calculou as estatísticas
const MIN_MONTH_ITEMS = 3;       // abaixo disso (início do mês) completa com o mês anterior

const MUSIC_CACHE_MS = 5 * 60 * 1000;
const RECENT_CACHE_MS = 30 * 1000;
const NOW_PLAYING_DEDUPE_S = 10 * 60; // mesma faixa já registrada há menos disso = mesma reprodução
const SPOTIFY_LINK_HIT_MS = 24 * 60 * 60 * 1000;
const COVER_HIT_CACHE_MS = 6 * 60 * 60 * 1000;
const COVER_MISS_CACHE_MS = 30 * 60 * 1000;

const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SEARCH_URL = 'https://api.spotify.com/v1/search';
const ALLOWED_SPOTIFY_TYPES = new Set(['artist', 'album', 'track']);
const COVER_TYPES = new Set(['artist', 'album', 'track']);

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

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

// Cache simples em memória do isolate (vale enquanto o Worker estiver "quente").
const memo = new Map();
function memoGet(key) {
  const entry = memo.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    memo.delete(key);
    return undefined;
  }
  return entry.value;
}
function memoSet(key, value, ttlMs) {
  if (memo.size >= 500) memo.delete(memo.keys().next().value);
  memo.set(key, { value, expiresAt: Date.now() + ttlMs });
}

// Normaliza nomes para comparação: sem acento, minúsculas, só letras/números.
function norm(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// "daft punk" casa com "daft punk feat. x" (e vice-versa), mas "air" não casa com "fair".
function namesMatch(candidate, wanted) {
  const a = norm(candidate);
  const b = norm(wanted);
  if (!a || !b) return false;
  return a === b || ` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `);
}

function cleanParam(value) {
  return String(value || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

function isHttps(value) {
  return typeof value === 'string' && value.startsWith('https://');
}

async function getJson(url, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...(init.headers || {}) },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/* ------------------------------------------------------------------ */
/* ListenBrainz                                                        */
/* ------------------------------------------------------------------ */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function listenBrainzUser(env) {
  return (env?.LISTENBRAINZ_USER || DEFAULT_LISTENBRAINZ_USER).trim();
}

async function listenBrainzGet(path, params = {}) {
  const url = new URL(`${LISTENBRAINZ_API_URL}${path}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));

  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(10000)
  });

  if (response.status === 204) return null; // estatísticas ainda não calculadas
  const text = await response.text();

  if (!response.ok) {
    const message = response.status === 404
      ? 'Usuário não encontrado no ListenBrainz.'
      : response.status === 429
        ? 'O ListenBrainz limitou as consultas por alguns instantes. Tente novamente em breve.'
        : `O ListenBrainz respondeu com erro (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (!text.trim()) return null;

  try {
    return JSON.parse(text);
  } catch {
    throw new Error('O ListenBrainz retornou uma resposta inválida.');
  }
}

// Capa direta pelo Cover Art Archive. O ListenBrainz informa caa_id + caa_release_mbid
// quando a capa existe; com apenas o release_mbid a imagem pode não existir (o
// navegador cai no /api/cover se der erro).
function coverFromMbids({ caaId, caaReleaseMbid, releaseMbid } = {}) {
  if (UUID_RE.test(caaReleaseMbid || '') && /^\d+$/.test(String(caaId ?? ''))) {
    return `https://archive.org/download/mbid-${caaReleaseMbid}/mbid-${caaReleaseMbid}-${caaId}_thumb250.jpg`;
  }
  if (UUID_RE.test(releaseMbid || '')) {
    return `https://coverartarchive.org/release/${releaseMbid}/front-250`;
  }
  return null;
}

function mapListen(listen) {
  const meta = listen?.track_metadata || {};
  const additional = meta.additional_info || {};
  const mapping = meta.mbid_mapping || {};
  return {
    track: meta.track_name || '',
    artist: meta.artist_name || '',
    album: meta.release_name || mapping.release_name || '',
    listenedAt: listen?.listened_at || null,
    image: coverFromMbids({
      caaId: mapping.caa_id,
      caaReleaseMbid: mapping.caa_release_mbid,
      releaseMbid: mapping.release_mbid || additional.release_mbid || meta.release_mbid
    })
  };
}

// Estatísticas do mês. "this_month" = mês corrente; se ainda houver poucos dados
// (primeiros dias do mês ou estatística não calculada), usa "month" = mês anterior.
async function loadMonthlyStats(user, kind) {
  const attempt = async range => {
    try {
      const data = await listenBrainzGet(`/stats/user/${encodeURIComponent(user)}/${kind}`, { range, count: TOP_COUNT });
      return { range, items: data?.payload?.[kind] || [], error: null };
    } catch (error) {
      return { range, items: [], error };
    }
  };

  const current = await attempt('this_month');
  if (current.items.length >= MIN_MONTH_ITEMS) return current;

  const previous = await attempt('month');
  if (previous.items.length > current.items.length) return previous;
  return { ...current, error: current.items.length ? null : (current.error || previous.error) };
}

async function loadListens(user, count) {
  const data = await listenBrainzGet(`/user/${encodeURIComponent(user)}/listens`, { count });
  return data?.payload?.listens || [];
}

function aggregateListens(listens) {
  const artists = new Map();
  const albums = new Map();

  for (const listen of listens) {
    const item = mapListen(listen);
    if (!item.artist) continue;
    const artistKey = norm(item.artist);

    const artist = artists.get(artistKey) || { name: item.artist, listens: 0 };
    artist.listens += 1;
    artists.set(artistKey, artist);

    if (item.album) {
      const albumKey = `${norm(item.album)}|${artistKey}`;
      const album = albums.get(albumKey) || { name: item.album, artist: item.artist, listens: 0, image: null };
      album.listens += 1;
      album.image = album.image || item.image;
      albums.set(albumKey, album);
    }
  }

  const top = map => [...map.values()].sort((a, b) => b.listens - a.listens).slice(0, TOP_COUNT);
  return { artists: top(artists), albums: top(albums) };
}

function describeError(error) {
  return error?.message || 'Não foi possível consultar o ListenBrainz agora.';
}

async function handleMusic(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }

  const user = listenBrainzUser(env);
  const cacheKey = `music:${user}`;
  const cached = memoGet(cacheKey);
  if (cached) return jsonResponse(cached, 200, 'public, max-age=300');

  const [artistStats, albumStats] = await Promise.allSettled([
    loadMonthlyStats(user, 'artists'),
    loadMonthlyStats(user, 'releases')
  ]);

  const artists = {
    range: artistStats.value?.range || 'this_month',
    items: (artistStats.value?.items || []).map(item => ({ name: item.artist_name, listens: item.listen_count || 0 })),
    error: artistStats.status === 'rejected' ? describeError(artistStats.reason) : (artistStats.value?.error ? describeError(artistStats.value.error) : null)
  };
  const albums = {
    range: albumStats.value?.range || 'this_month',
    items: (albumStats.value?.items || []).map(item => ({
      name: item.release_name,
      artist: item.artist_name,
      listens: item.listen_count || 0,
      image: coverFromMbids({ caaId: item.caa_id, caaReleaseMbid: item.caa_release_mbid, releaseMbid: item.release_mbid })
    })),
    error: albumStats.status === 'rejected' ? describeError(albumStats.reason) : (albumStats.value?.error ? describeError(albumStats.value.error) : null)
  };

  // Estatísticas ainda não calculadas (conta nova / importação em andamento):
  // monta o ranking com as reproduções mais recentes para a página nunca ficar vazia.
  if (!artists.items.length || !albums.items.length) {
    try {
      const sample = await loadListens(user, FALLBACK_LISTENS);
      const aggregated = aggregateListens(sample);
      if (!artists.items.length && aggregated.artists.length) {
        Object.assign(artists, { range: 'recent', sample: sample.length, items: aggregated.artists, error: null });
      }
      if (!albums.items.length && aggregated.albums.length) {
        Object.assign(albums, { range: 'recent', sample: sample.length, items: aggregated.albums, error: null });
      }
    } catch (error) {
      console.error('Falha ao montar ranking a partir das reproduções recentes:', error);
    }
  }

  const payload = { generatedAt: Math.floor(Date.now() / 1000), artists, albums };
  const hasData = artists.items.length || albums.items.length;
  if (hasData) memoSet(cacheKey, payload, MUSIC_CACHE_MS);
  return jsonResponse(payload, 200, hasData ? 'public, max-age=300' : 'no-store');
}

/* ------------------------------------------------------------------ */
/* Spotify (opcional)                                                  */
/* ------------------------------------------------------------------ */

// Cache do token em memória do isolate. Evita pedir um token novo a cada requisição.
let cachedSpotifyToken = null; // { token, expiresAt }

function spotifyConfigured(env) {
  return Boolean(env?.SPOTIFY_CLIENT_ID && env?.SPOTIFY_CLIENT_SECRET);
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
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(8000)
  });
  const data = await response.json();

  if (!response.ok || !data?.access_token) {
    throw new Error('Falha na autenticação com o Spotify.');
  }

  cachedSpotifyToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000
  };
  return cachedSpotifyToken.token;
}

async function spotifyFirstItem(env, type, query) {
  const token = await getSpotifyToken(env);
  const searchUrl = new URL(SPOTIFY_SEARCH_URL);
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('type', type);
  searchUrl.searchParams.set('limit', '1');

  const data = await getJson(searchUrl, { headers: { Authorization: `Bearer ${token}` } });
  return data?.[`${type}s`]?.items?.[0] || null;
}

// Prefere a imagem de ~300px (índice 1); cai para a primeira disponível.
function spotifyImageOf(item) {
  const own = item?.images || [];
  const list = own.length ? own : (item?.album?.images || []);
  return list[1]?.url || list[0]?.url || null;
}

async function handleSpotify(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }
  if (!spotifyConfigured(env)) {
    return jsonResponse(
      { error: 'Os secrets SPOTIFY_CLIENT_ID/SPOTIFY_CLIENT_SECRET não estão configurados no Cloudflare Worker.' },
      500
    );
  }

  const requestUrl = new URL(request.url);
  const type = (requestUrl.searchParams.get('type') || '').toLowerCase();
  const query = cleanParam(requestUrl.searchParams.get('q'));

  if (!ALLOWED_SPOTIFY_TYPES.has(type)) {
    return jsonResponse({ error: 'Tipo de busca do Spotify não permitido.' }, 400);
  }
  if (!query) {
    return jsonResponse({ error: 'Consulta inválida.' }, 400);
  }

  try {
    const item = await spotifyFirstItem(env, type, query);
    return jsonResponse(
      { url: item?.external_urls?.spotify || null, image: spotifyImageOf(item) },
      200,
      'public, max-age=3600, s-maxage=3600'
    );
  } catch (error) {
    console.error('Erro ao consultar o Spotify:', error);
    return jsonResponse({ error: 'Não foi possível consultar o Spotify agora.' }, 502);
  }
}

/* ------------------------------------------------------------------ */
/* Capas e fotos de artistas                                           */
/* ------------------------------------------------------------------ */

const stripQuotes = value => String(value).replace(/["\\]/g, ' ').trim();

async function deezerSearch(kind, query) {
  const url = new URL(`https://api.deezer.com/search/${kind}`);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '8');
  const data = await getJson(url);
  // A Deezer responde HTTP 200 mesmo em erro (ex.: limite de requisições).
  if (data?.error) throw new Error(`Deezer: ${data.error.message || data.error.type || 'erro'}`);
  return Array.isArray(data?.data) ? data.data : [];
}

const deezerCover = item => item?.cover_big || item?.cover_xl || item?.cover_medium || null;

async function coverFromDeezer({ type, artist, album, track }) {
  if (type === 'artist') {
    const results = await deezerSearch('artist', stripQuotes(artist));
    // Foto errada é pior do que nenhuma foto: exige o nome idêntico.
    const hit = results.find(item => norm(item.name) === norm(artist));
    return hit?.picture_big || hit?.picture_xl || hit?.picture_medium || null;
  }

  if (album) {
    let results = await deezerSearch('album', `artist:"${stripQuotes(artist)}" album:"${stripQuotes(album)}"`);
    if (!results.length) results = await deezerSearch('album', `${stripQuotes(artist)} ${stripQuotes(album)}`);
    const hit = results.find(item => namesMatch(item.artist?.name, artist) && namesMatch(item.title, album));
    if (deezerCover(hit)) return deezerCover(hit);
  }

  if (type === 'track' && track) {
    let results = await deezerSearch('track', `artist:"${stripQuotes(artist)}" track:"${stripQuotes(track)}"`);
    if (!results.length) results = await deezerSearch('track', `${stripQuotes(artist)} ${stripQuotes(track)}`);
    const hit = results.find(item => namesMatch(item.artist?.name, artist) && namesMatch(item.title, track));
    return deezerCover(hit?.album);
  }
  return null;
}

async function coverFromItunes({ type, artist, album, track }) {
  if (type === 'artist') return null; // a iTunes Search API não tem fotos de artistas
  const byAlbum = Boolean(album);
  const params = new URLSearchParams({
    term: `${artist} ${byAlbum ? album : track}`,
    entity: byAlbum ? 'album' : 'song',
    media: 'music',
    limit: '8'
  });
  const data = await getJson(`https://itunes.apple.com/search?${params}`);
  const hit = (data?.results || []).find(item =>
    namesMatch(item.artistName, artist) &&
    namesMatch(byAlbum ? item.collectionName : item.trackName, byAlbum ? album : track)
  );
  return hit?.artworkUrl100 ? hit.artworkUrl100.replace(/\/\d+x\d+bb\./, '/400x400bb.') : null;
}

// Última chance para fotos de artistas. Só aceita páginas que descrevem músico/banda,
// para não pegar homônimos (ex.: "Sade" a cidade) nem páginas de desambiguação.
async function coverFromWikipedia({ type, artist }) {
  if (type !== 'artist') return null;
  const title = encodeURIComponent(artist.replace(/ /g, '_'));
  let data;
  try {
    data = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${title}`);
  } catch (error) {
    if (String(error?.message).includes('HTTP 404')) return null; // página inexistente não é falha
    throw error;
  }
  if (data?.type !== 'standard') return null;
  const text = `${data.description || ''} ${data.extract || ''}`.toLowerCase();
  const isMusic = /\b(singer|band|musician|rapper|duo|group|dj|producer|composer|songwriter|vocalist|guitarist|pianist|trio)\b/.test(text);
  return isMusic ? (data.thumbnail?.source || null) : null;
}

async function coverFromSpotify(env, { type, artist, album, track }) {
  if (!spotifyConfigured(env)) return null;

  if (type === 'artist') {
    const item = await spotifyFirstItem(env, 'artist', stripQuotes(artist));
    return item && norm(item.name) === norm(artist) ? spotifyImageOf(item) : null;
  }

  const byAlbum = Boolean(album);
  const query = byAlbum
    ? `album:"${stripQuotes(album)}" artist:"${stripQuotes(artist)}"`
    : `track:"${stripQuotes(track)}" artist:"${stripQuotes(artist)}"`;
  const item = await spotifyFirstItem(env, byAlbum ? 'album' : 'track', query);
  if (!item || !(item.artists || []).some(entry => namesMatch(entry.name, artist))) return null;
  return spotifyImageOf(item);
}

async function resolveCover(env, request) {
  const providers = [
    coverFromDeezer,
    coverFromItunes,
    coverFromWikipedia,
    details => coverFromSpotify(env, details)
  ];

  let errored = false;
  for (const provider of providers) {
    try {
      const url = await provider(request);
      if (isHttps(url)) return { url, errored };
    } catch (error) {
      errored = true;
      console.warn('Fonte de capa indisponível:', error?.message || error);
    }
  }
  return { url: null, errored };
}

async function handleCover(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }

  const params = new URL(request.url).searchParams;
  const type = (params.get('type') || '').toLowerCase();
  const artist = cleanParam(params.get('artist'));
  const album = cleanParam(params.get('album'));
  const track = cleanParam(params.get('track'));

  const valid = COVER_TYPES.has(type) && artist &&
    (type !== 'album' || album) && (type !== 'track' || track);
  if (!valid) return jsonResponse({ error: 'Parâmetros inválidos.' }, 400);

  const details = { type, artist, album, track };
  const key = `cover:${type}|${norm(artist)}|${norm(album)}|${norm(track)}`;

  let result = memoGet(key);
  if (!result) {
    const resolved = await resolveCover(env, details);
    if (resolved.url) {
      result = { url: resolved.url };
      memoSet(key, result, COVER_HIT_CACHE_MS);
    } else if (!resolved.errored) {
      result = { miss: true };
      memoSet(key, result, COVER_MISS_CACHE_MS);
    } else {
      // Falha temporária nas fontes: não guardar, para tentar de novo na próxima visita.
      return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  }

  if (result.url) {
    return new Response(null, {
      status: 302,
      headers: { Location: result.url, 'Cache-Control': 'public, max-age=86400' }
    });
  }
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=3600' } });
}

/* ------------------------------------------------------------------ */
/* Músicas recentes + "tocando agora"                                  */
/* ------------------------------------------------------------------ */

async function loadPlayingNow(user) {
  const data = await listenBrainzGet(`/user/${encodeURIComponent(user)}/playing-now`);
  const listen = data?.payload?.listens?.[0];
  return listen?.track_metadata?.track_name ? { ...mapListen(listen), nowPlaying: true } : null;
}

// Link exato da faixa no Spotify (só com secrets configurados). Sem resultado, o
// navegador usa a busca do Spotify como antes.
async function spotifyTrackUrl(env, { track, artist }) {
  if (!spotifyConfigured(env) || !track || !artist) return null;
  const key = `splink:${norm(artist)}|${norm(track)}`;
  const cached = memoGet(key);
  if (cached !== undefined) return cached.url;

  try {
    const item = await spotifyFirstItem(env, 'track', `track:"${stripQuotes(track)}" artist:"${stripQuotes(artist)}"`);
    const matches = item && (item.artists || []).some(entry => namesMatch(entry.name, artist));
    const url = matches ? (item.external_urls?.spotify || null) : null;
    memoSet(key, { url }, url ? SPOTIFY_LINK_HIT_MS : COVER_MISS_CACHE_MS);
    return url;
  } catch (error) {
    console.warn('Link do Spotify indisponível:', error?.message || error);
    return null; // falha temporária: não guarda no cache
  }
}

async function handleRecent(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método HTTP não permitido.' }, 405);
  }

  const user = listenBrainzUser(env);
  const cacheKey = `recent:${user}`;
  const cached = memoGet(cacheKey);
  if (cached) return jsonResponse(cached, 200, 'public, max-age=30');

  const [listensResult, nowResult] = await Promise.allSettled([
    loadListens(user, RECENT_COUNT),
    loadPlayingNow(user)
  ]);

  if (listensResult.status === 'rejected' && nowResult.status !== 'fulfilled') {
    return jsonResponse({ items: [], error: describeError(listensResult.reason) });
  }

  let items = listensResult.status === 'fulfilled' ? listensResult.value.map(mapListen) : [];
  const nowPlaying = nowResult.status === 'fulfilled' ? nowResult.value : null;

  if (nowPlaying) {
    // O ListenBrainz registra a faixa no meio da reprodução: evita mostrar a mesma duas vezes.
    const [latest] = items;
    const nowSeconds = Math.floor(Date.now() / 1000);
    const sameTrack = latest && norm(latest.track) === norm(nowPlaying.track) && norm(latest.artist) === norm(nowPlaying.artist);
    if (sameTrack && nowSeconds - (latest.listenedAt || 0) < NOW_PLAYING_DEDUPE_S) items = items.slice(1);
    items = [nowPlaying, ...items].slice(0, RECENT_COUNT);
  }

  await Promise.all(items.map(async item => {
    item.spotifyUrl = await spotifyTrackUrl(env, item);
  }));

  const payload = {
    generatedAt: Math.floor(Date.now() / 1000),
    items,
    error: items.length ? null : (listensResult.status === 'rejected' ? describeError(listensResult.reason) : null)
  };
  if (items.length) memoSet(cacheKey, payload, RECENT_CACHE_MS);
  return jsonResponse(payload, 200, items.length ? 'public, max-age=30' : 'no-store');
}

/* ------------------------------------------------------------------ */

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === '/api/music') return handleMusic(request, env);
    if (pathname === '/api/recent') return handleRecent(request, env);
    if (pathname === '/api/cover') return handleCover(request, env);
    if (pathname === '/api/spotify') return handleSpotify(request, env);

    return env.ASSETS.fetch(request);
  }
};
