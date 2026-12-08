/**
 * Minha Essência — ListenBrainz
 * Estatísticas e histórico via Cloudflare Worker; Spotify é usado apenas para links externos.
 */
const LISTENBRAINZ_ENDPOINT = '/api/listenbrainz';
const USERNAME = 'I_Will_(Not)';

function filterMusicSection(type, btnElement) {
  document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
  btnElement.classList.add('active');
  const sections = {
    artists: document.getElementById('section-artists'),
    albums: document.getElementById('section-albums'),
    recent: document.getElementById('section-recent')
  };
  Object.entries(sections).forEach(([key, element]) => {
    if (element) element.style.display = type === 'all' || type === key ? 'block' : 'none';
  });
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[character]);
}

function spotifySearch(query) {
  return `https://open.spotify.com/search/${encodeURIComponent(query)}`;
}

async function fetchListenBrainz(type, count = 8, range = 'all_time') {
  const url = new URL(LISTENBRAINZ_ENDPOINT, window.location.origin);
  url.searchParams.set('type', type);
  url.searchParams.set('count', String(count));
  url.searchParams.set('range', range);
  const response = await fetch(url, { headers: { 'Accept': 'application/json' } });
  const responseText = await response.text();
  if (!responseText.trim()) {
    throw new Error(`O servidor retornou uma resposta vazia (HTTP ${response.status}). Verifique a implantação do Cloudflare Worker.`);
  }

  let data;
  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error(`A resposta do servidor não é um JSON válido (HTTP ${response.status}). Verifique se a rota /api/listenbrainz está publicada no Cloudflare.`);
  }

  if (!response.ok) throw new Error(data?.error || `ListenBrainz HTTP ${response.status}`);
  if (data?.error) throw new Error(data.error);
  return data;
}

function placeholderImage(label) {
  return `https://via.placeholder.com/300/020c1b/00d2ff?text=${encodeURIComponent(label || 'Music')}`;
}

function coverArt(releaseMbid, label) {
  return releaseMbid
    ? `https://coverartarchive.org/release/${encodeURIComponent(releaseMbid)}/front-250`
    : placeholderImage(label);
}

// O ListenBrainz nem sempre inclui um MBID de lançamento nos scrobbles.
// Quando isso acontece, usa a busca já existente no Worker/Spotify apenas
// para localizar a imagem da capa (não para obter estatísticas ou histórico).
async function fetchSpotifyArtwork(query) {
  if (!query) return null;
  try {
    const url = new URL('/api/spotify', window.location.origin);
    url.searchParams.set('type', 'track');
    url.searchParams.set('q', query);
    const response = await fetch(url, { headers: { 'Accept': 'application/json' } });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.image || null;
  } catch (error) {
    console.warn('Não foi possível localizar a capa pelo Spotify:', error);
    return null;
  }
}

async function resolveTrackArtwork(releaseMbid, track, artist, album) {
  if (releaseMbid) {
    const archiveUrl = coverArt(releaseMbid, 'Music');
    try {
      const response = await fetch(archiveUrl, { method: 'HEAD' });
      if (response.ok) return archiveUrl;
    } catch { /* tenta a fonte alternativa abaixo */ }
  }
  return await fetchSpotifyArtwork(`${track} ${artist} ${album || ''}`.trim()) || placeholderImage('Music');
}

async function fetchTopArtists() {
  const container = document.getElementById('top-artists');
  try {
    const data = await fetchListenBrainz('artists', 8);
    const artists = data?.payload?.artists || [];
    if (!artists.length) throw new Error('Ainda não há estatísticas de artistas disponíveis. A importação pode estar sendo processada.');
    container.innerHTML = artists.map(artist => {
      const name = artist.artist_name || 'Artista desconhecido';
      return `<a href="${spotifySearch(name)}" target="_blank" rel="noopener noreferrer" class="music-card" title="Buscar ${escapeHtml(name)} no Spotify">
        <div class="music-card-img music-card-img-placeholder" role="img" aria-label="${escapeHtml(name)}"></div>
        <div class="music-card-info"><div class="music-card-title">${escapeHtml(name)}</div>
        <div class="music-card-plays"><i class="fas fa-play"></i> ${Number(artist.listen_count || 0).toLocaleString('pt-BR')} execuções <i class="fab fa-spotify spotify-icon"></i></div></div></a>`;
    }).join('');
  } catch (error) {
    console.error('Erro ao carregar artistas do ListenBrainz:', error);
    container.innerHTML = `<p class="loading-text">${escapeHtml(error.message || 'Não foi possível sincronizar os artistas.')}</p>`;
  }
}

async function fetchTopAlbums() {
  const container = document.getElementById('top-albums');
  try {
    const data = await fetchListenBrainz('releases', 8);
    const albums = data?.payload?.releases || [];
    if (!albums.length) throw new Error('Ainda não há estatísticas de álbuns disponíveis. A importação pode estar sendo processada.');
    const cards = await Promise.all(albums.map(async album => {
      const name = album.release_name || 'Álbum desconhecido';
      const artist = album.artist_name || 'Artista desconhecido';
      let image = coverArt(album.release_mbid, name);
      if (!album.release_mbid) image = await fetchSpotifyArtwork(`${name} ${artist}`) || placeholderImage('Album');
      return `<a href="${spotifySearch(`${name} ${artist}`)}" target="_blank" rel="noopener noreferrer" class="music-card" title="Buscar ${escapeHtml(name)} no Spotify">
        <img class="music-card-img" src="${image}" alt="Capa de ${escapeHtml(name)}" loading="lazy" onerror="this.onerror=null;this.src='${placeholderImage('Album')}';">
        <div class="music-card-info"><div class="music-card-title">${escapeHtml(name)}</div><div class="music-card-subtitle">${escapeHtml(artist)}</div>
        <div class="music-card-plays"><i class="fas fa-play"></i> ${Number(album.listen_count || 0).toLocaleString('pt-BR')} execuções <i class="fab fa-spotify spotify-icon"></i></div></div></a>`;
    }));
    container.innerHTML = cards.join('');
  } catch (error) {
    console.error('Erro ao carregar álbuns do ListenBrainz:', error);
    container.innerHTML = `<p class="loading-text">${escapeHtml(error.message || 'Não foi possível sincronizar os álbuns.')}</p>`;
  }
}

function formatListenDate(timestamp) {
  if (!timestamp) return 'Horário não informado';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(Number(timestamp) * 1000));
}

async function fetchRecentTracks() {
  const container = document.getElementById('recent-tracks');
  try {
    const data = await fetchListenBrainz('listens', 10);
    const listens = data?.payload?.listens || [];
    if (!listens.length) throw new Error('Nenhuma reprodução recente encontrada.');
    const rows = await Promise.all(listens.map(async (listen, index) => {
      const item = listen.track_metadata || {};
      const additional = item.additional_info || {};
      const artist = item.artist_name || 'Artista desconhecido';
      const track = item.track_name || 'Faixa sem título';
      const album = item.release_name || '';
      const releaseMbid = additional.release_mbid || item.release_mbid || '';
      const image = await resolveTrackArtwork(releaseMbid, track, artist, album);
      return `<a href="${spotifySearch(`${track} ${artist}`)}" target="_blank" rel="noopener noreferrer" class="music-list-item" title="Buscar ${escapeHtml(track)} no Spotify">
        <div class="recent-index">${String(index + 1).padStart(2, '0')}</div>
        <img class="music-list-img" src="${image}" alt="Capa de ${escapeHtml(track)}" loading="lazy" onerror="this.onerror=null;this.src='${placeholderImage('Music')}';">
        <div class="music-list-details"><div class="music-list-title">${escapeHtml(track)}</div><div class="music-list-artist">${escapeHtml(artist)}</div>${album ? `<div class="music-list-album">${escapeHtml(album)}</div>` : ''}</div>
        <div class="music-list-meta"><time><i class="far fa-clock"></i> ${formatListenDate(listen.listened_at)}</time><i class="fab fa-spotify spotify-icon" aria-hidden="true"></i></div></a>`;
    }));
    container.innerHTML = rows.join('');
  } catch (error) {
    console.error('Erro ao carregar reproduções recentes do ListenBrainz:', error);
    container.innerHTML = `<p class="loading-text">${escapeHtml(error.message || 'Não foi possível sincronizar as músicas recentes.')}</p>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  fetchTopArtists();
  fetchTopAlbums();
  fetchRecentTracks();
});
