/**
 * Minha Essência — Spotify Web API
 * Os dados pessoais são consultados pelo Worker após autorização OAuth da conta.
 */
const SPOTIFY_DATA_ENDPOINT = '/api/spotify/me';
let currentSpotifyRange = 'medium_term';

function filterMusicSection(type, btnElement) {
  document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
  if (btnElement) btnElement.classList.add('active');
  const sections = {
    artists: document.getElementById('section-artists'),
    albums: document.getElementById('section-albums'),
    tracks: document.getElementById('section-tracks'),
    recent: document.getElementById('section-recent')
  };
  Object.entries(sections).forEach(([key, element]) => {
    if (element) element.hidden = !(type === 'all' || type === key);
  });
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[character]);
}

function spotifyUrl(item, fallback = '') {
  return item?.external_urls?.spotify || `https://open.spotify.com/search/${encodeURIComponent(fallback || item?.name || '')}`;
}

function spotifyImage(item) {
  return item?.images?.[0]?.url || item?.album?.images?.[0]?.url || '';
}

function imageMarkup(url, alt, className = 'music-card-img') {
  return url
    ? `<img class="${className}" src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden';">`
    : `<div class="${className} music-image-empty" aria-label="Capa indisponível"><i class="fas fa-music"></i></div>`;
}

function renderConnectPanel(message, isError = false) {
  const status = document.getElementById('spotify-status');
  ['section-artists', 'section-albums', 'section-recent'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  });
  status.innerHTML = `
    <section class="spotify-connect-panel ${isError ? 'is-error' : ''}" aria-labelledby="spotify-connect-title">
      <div class="spotify-connect-icon"><i class="fab fa-spotify"></i></div>
      <p class="spotify-connect-overline">SINCRONIZAÇÃO PESSOAL</p>
      <h2 id="spotify-connect-title">Conecte sua conta Spotify</h2>
      <p>${escapeHtml(message || 'Autorize o acesso de leitura para exibir seus artistas, faixas e reproduções recentes.')}</p>
      <a class="spotify-connect-button" href="/api/spotify/auth"><i class="fab fa-spotify"></i> Conectar com Spotify</a>
      <small>O acesso é somente para leitura. Sua senha nunca é compartilhada com este site.</small>
    </section>`;
}

function formatDate(value) {
  if (!value) return 'Horário não informado';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Horário não informado';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  }).format(date);
}

function renderArtists(artists) {
  const container = document.getElementById('top-artists');
  if (!artists?.length) {
    container.innerHTML = '<p class="loading-text">O Spotify ainda não retornou artistas para este período.</p>';
    return;
  }
  container.innerHTML = artists.map((artist, index) => `
    <a href="${escapeHtml(spotifyUrl(artist))}" target="_blank" rel="noopener noreferrer" class="music-card" title="Abrir ${escapeHtml(artist.name)} no Spotify">
      <div class="music-rank">${String(index + 1).padStart(2, '0')}</div>
      ${imageMarkup(spotifyImage(artist), `Artista ${artist.name}`)}
      <div class="music-card-info"><div class="music-card-title">${escapeHtml(artist.name)}</div>
      <div class="music-card-plays">Artista em destaque <i class="fab fa-spotify spotify-icon"></i></div></div>
    </a>`).join('');
}

function renderAlbums(albums) {
  const container = document.getElementById('top-albums');
  if (!albums?.length) {
    container.innerHTML = '<p class="loading-text">Não foi possível montar um ranking de álbuns neste período.</p>';
    return;
  }
  container.innerHTML = albums.map((album, index) => {
    const artistNames = (album.artists || []).map(artist => artist.name).join(', ') || 'Artista desconhecido';
    const href = album.url || `https://open.spotify.com/search/${encodeURIComponent(`${album.name} ${artistNames}`)}`;
    return `
      <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="music-card" title="Abrir ${escapeHtml(album.name)} no Spotify">
        <div class="music-rank">${String(index + 1).padStart(2, '0')}</div>
        ${imageMarkup(album.image, `Capa do álbum ${album.name}`)}
        <div class="music-card-info"><div class="music-card-title">${escapeHtml(album.name)}</div>
        <div class="music-card-subtitle">${escapeHtml(artistNames)}</div>
        <div class="music-card-plays">${album.tracksInTop} ${album.tracksInTop === 1 ? 'faixa' : 'faixas'} no ranking <i class="fab fa-spotify spotify-icon"></i></div></div>
      </a>`;
  }).join('');
}

function renderTracks(tracks) {
  const container = document.getElementById('top-tracks');
  if (!tracks?.length) {
    container.innerHTML = '<p class="loading-text">O Spotify ainda não retornou faixas para este período.</p>';
    return;
  }
  container.innerHTML = tracks.map((track, index) => {
    const artist = (track.artists || []).map(item => item.name).join(', ');
    return `<a href="${escapeHtml(spotifyUrl(track))}" target="_blank" rel="noopener noreferrer" class="music-list-item">
      <div class="recent-index">${String(index + 1).padStart(2, '0')}</div>
      ${imageMarkup(spotifyImage(track), `Capa de ${track.name}`, 'music-list-img')}
      <div class="music-list-details"><div class="music-list-title">${escapeHtml(track.name)}</div><div class="music-list-artist">${escapeHtml(artist)}</div><div class="music-list-album">${escapeHtml(track.album?.name || '')}</div></div>
      <div class="music-list-meta"><i class="fab fa-spotify spotify-icon" aria-hidden="true"></i></div></a>`;
  }).join('');
}

function renderRecent(recent) {
  const container = document.getElementById('recent-tracks');
  if (!recent?.length) {
    container.innerHTML = '<p class="loading-text">Nenhuma reprodução recente foi retornada pelo Spotify.</p>';
    return;
  }
  container.innerHTML = recent.map((entry, index) => {
    const track = entry.track || {};
    const artist = (track.artists || []).map(item => item.name).join(', ');
    return `<a href="${escapeHtml(spotifyUrl(track))}" target="_blank" rel="noopener noreferrer" class="music-list-item">
      <div class="recent-index">${String(index + 1).padStart(2, '0')}</div>
      ${imageMarkup(spotifyImage(track), `Capa de ${track.name || 'música'}`, 'music-list-img')}
      <div class="music-list-details"><div class="music-list-title">${escapeHtml(track.name || 'Faixa sem título')}</div><div class="music-list-artist">${escapeHtml(artist)}</div><div class="music-list-album">${escapeHtml(track.album?.name || '')}</div></div>
      <div class="music-list-meta"><time><i class="far fa-clock"></i> ${formatDate(entry.played_at)}</time><i class="fab fa-spotify spotify-icon" aria-hidden="true"></i></div></a>`;
  }).join('');
}

async function loadSpotifyData(range = currentSpotifyRange) {
  currentSpotifyRange = range;
  const status = document.getElementById('spotify-status');
  status.innerHTML = '<p class="loading-text spotify-loading"><i class="fas fa-spinner fa-spin"></i> Sincronizando sua biblioteca com o Spotify...</p>';
  try {
    const url = new URL(SPOTIFY_DATA_ENDPOINT, window.location.origin);
    url.searchParams.set('range', range);
    const response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
    const data = await response.json();
    if (response.status === 401 || data?.code === 'AUTH_REQUIRED') {
      renderConnectPanel(data?.error || 'A conta Spotify do proprietário ainda precisa ser configurada.', true);
      const link = document.querySelector('.spotify-connect-button');
      if (link) link.remove();
      return;
    }
    if (!response.ok) throw new Error(data?.error || `Spotify HTTP ${response.status}`);

    status.innerHTML = '<div class="spotify-sync-note"><i class="fas fa-check-circle"></i> Dados sincronizados com o Spotify <span>•</span> Atualizados ao abrir esta página</div>';
    ['section-artists', 'section-albums', 'section-tracks', 'section-recent'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = false;
    });
    renderArtists(data.artists);
    renderAlbums(data.albums);
    renderTracks(data.tracks);
    renderRecent(data.recent);
  } catch (error) {
    console.error('Erro ao sincronizar com o Spotify:', error);
    renderConnectPanel(error.message || 'Não foi possível consultar o Spotify. Tente novamente mais tarde.', true);
  }
}

window.filterMusicSection = filterMusicSection;

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  if (params.get('spotify_error')) {
    const messages = {
      authorization_denied: 'A autorização foi cancelada. Você pode conectar sua conta quando quiser.',
      invalid_state: 'Não foi possível validar a autorização. Tente conectar novamente.',
      token_exchange: 'O Spotify não concluiu a autorização. Confira a URL de redirecionamento no painel de desenvolvedor.',
      callback: 'Ocorreu um erro ao finalizar a conexão com o Spotify.'
    };
    renderConnectPanel(messages[params.get('spotify_error')] || 'Não foi possível conectar sua conta.', true);
    history.replaceState({}, document.title, window.location.pathname);
    return;
  }
  if (params.get('spotify') === 'connected') history.replaceState({}, document.title, window.location.pathname);

  const rangeSelect = document.getElementById('spotify-range');
  if (rangeSelect) rangeSelect.addEventListener('change', () => loadSpotifyData(rangeSelect.value));
  loadSpotifyData(rangeSelect?.value || 'medium_term');
});
