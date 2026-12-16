/**
 * Minha Essência — ListenBrainz
 * Artistas e álbuns mais ouvidos do mês + reproduções recentes vêm de /api/music.
 * Capas e fotos de artistas são resolvidas pelo Worker em /api/cover.
 */
const MUSIC_ENDPOINT = '/api/music';
const COVER_ENDPOINT = '/api/cover';

function filterMusicSection(type, btnElement) {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.classList.remove('active');
    btn.setAttribute('aria-pressed', 'false');
  });
  if (btnElement) {
    btnElement.classList.add('active');
    btnElement.setAttribute('aria-pressed', 'true');
  }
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

const formatNumber = value => Number(value || 0).toLocaleString('pt-BR');
const spotifySearch = query => `https://open.spotify.com/search/${encodeURIComponent(query)}`;
const coverEndpoint = params => `${COVER_ENDPOINT}?${new URLSearchParams(params)}`;

/**
 * Monta a <img> com cadeia de fontes:
 *   1) capa direta do Cover Art Archive (quando o ListenBrainz informa o MBID);
 *   2) /api/cover (Deezer → iTunes → Spotify);
 *   3) ícone de placeholder (tratado em handleImageError).
 */
function imageMarkup({ direct, lookup, alt, className, icon }) {
  const first = direct || lookup;
  const second = direct ? lookup : '';
  return `<img class="${className}" src="${escapeHtml(first)}"${second ? ` data-fallback="${escapeHtml(second)}"` : ''} data-icon="${icon}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
}

function handleImageError(event) {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.icon) return;

  if (img.dataset.fallback) {
    const next = img.dataset.fallback;
    delete img.dataset.fallback;
    img.src = next;
    return;
  }

  const placeholder = document.createElement('div');
  placeholder.className = `${img.className} music-image-empty`;
  placeholder.setAttribute('role', 'img');
  placeholder.setAttribute('aria-label', img.alt || 'Imagem indisponível');
  placeholder.innerHTML = `<i class="fas fa-${img.dataset.icon}" aria-hidden="true"></i>`;
  img.replaceWith(placeholder);
}
// Eventos "error" não borbulham; a captura no document cobre as imagens criadas depois.
document.addEventListener('error', handleImageError, true);

function monthLabel(range) {
  const date = new Date();
  if (range === 'month') date.setMonth(date.getMonth() - 1, 1);
  const name = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date);
  return `${range === 'month' ? 'Último mês' : 'Este mês'} · ${name}`;
}

function periodLabel(section) {
  if (section.range === 'recent') {
    return `Baseado nas últimas ${formatNumber(section.sample)} reproduções`;
  }
  return monthLabel(section.range);
}

function setNote(id, text) {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = text || '';
  element.hidden = !text;
}

function showMessage(container, message, isError = true) {
  container.innerHTML = `<p class="loading-text${isError ? ' is-error' : ''}">${escapeHtml(message)}</p>`;
}

function renderArtists(section) {
  const container = document.getElementById('top-artists');
  setNote('note-artists', '');
  if (!section?.items?.length) {
    showMessage(container, section?.error || 'Ainda não há artistas para este período. As estatísticas podem estar sendo processadas.');
    return;
  }
  setNote('note-artists', periodLabel(section));
  container.innerHTML = section.items.map((artist, index) => {
    const name = artist.name || 'Artista desconhecido';
    return `<a href="${spotifySearch(name)}" target="_blank" rel="noopener noreferrer" class="music-card" title="Buscar ${escapeHtml(name)} no Spotify">
      <div class="music-rank">${String(index + 1).padStart(2, '0')}</div>
      ${imageMarkup({ lookup: coverEndpoint({ type: 'artist', artist: name }), alt: `Foto de ${name}`, className: 'music-card-img', icon: 'user' })}
      <div class="music-card-info"><div class="music-card-title">${escapeHtml(name)}</div>
      <div class="music-card-plays"><i class="fas fa-play"></i> ${formatNumber(artist.listens)} execuções <i class="fab fa-spotify spotify-icon"></i></div></div></a>`;
  }).join('');
}

function renderAlbums(section) {
  const container = document.getElementById('top-albums');
  setNote('note-albums', '');
  if (!section?.items?.length) {
    showMessage(container, section?.error || 'Ainda não há álbuns para este período. As estatísticas podem estar sendo processadas.');
    return;
  }
  setNote('note-albums', periodLabel(section));
  container.innerHTML = section.items.map((album, index) => {
    const name = album.name || 'Álbum desconhecido';
    const artist = album.artist || 'Artista desconhecido';
    return `<a href="${spotifySearch(`${name} ${artist}`)}" target="_blank" rel="noopener noreferrer" class="music-card" title="Buscar ${escapeHtml(name)} no Spotify">
      <div class="music-rank">${String(index + 1).padStart(2, '0')}</div>
      ${imageMarkup({ direct: album.image, lookup: coverEndpoint({ type: 'album', artist, album: name }), alt: `Capa de ${name}`, className: 'music-card-img', icon: 'compact-disc' })}
      <div class="music-card-info"><div class="music-card-title">${escapeHtml(name)}</div><div class="music-card-subtitle">${escapeHtml(artist)}</div>
      <div class="music-card-plays"><i class="fas fa-play"></i> ${formatNumber(album.listens)} execuções <i class="fab fa-spotify spotify-icon"></i></div></div></a>`;
  }).join('');
}

function formatListenDate(timestamp) {
  if (!timestamp) return 'Horário não informado';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  }).format(new Date(Number(timestamp) * 1000));
}

function renderRecent(section) {
  const container = document.getElementById('recent-tracks');
  if (!section?.items?.length) {
    showMessage(container, section?.error || 'Nenhuma reprodução recente encontrada.');
    return;
  }
  container.innerHTML = section.items.map((item, index) => {
    const track = item.track || 'Faixa sem título';
    const artist = item.artist || 'Artista desconhecido';
    const album = item.album || '';
    const lookup = coverEndpoint(album
      ? { type: 'track', artist, album, track }
      : { type: 'track', artist, track });
    return `<a href="${spotifySearch(`${track} ${artist}`)}" target="_blank" rel="noopener noreferrer" class="music-list-item" title="Buscar ${escapeHtml(track)} no Spotify">
      <div class="recent-index">${String(index + 1).padStart(2, '0')}</div>
      ${imageMarkup({ direct: item.image, lookup, alt: `Capa de ${track}`, className: 'music-list-img', icon: 'music' })}
      <div class="music-list-details"><div class="music-list-title">${escapeHtml(track)}</div><div class="music-list-artist">${escapeHtml(artist)}</div>${album ? `<div class="music-list-album">${escapeHtml(album)}</div>` : ''}</div>
      <div class="music-list-meta"><time><i class="far fa-clock"></i> ${formatListenDate(item.listenedAt)}</time><i class="fab fa-spotify spotify-icon" aria-hidden="true"></i></div></a>`;
  }).join('');
}

async function loadMusic() {
  try {
    const response = await fetch(MUSIC_ENDPOINT, { headers: { Accept: 'application/json' } });
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('A resposta do servidor não é válida. Verifique se o Worker foi publicado no Cloudflare.');
    }
    if (!response.ok || data?.error) throw new Error(data?.error || `Erro HTTP ${response.status}`);

    renderArtists(data.artists);
    renderAlbums(data.albums);
    renderRecent(data.recent);
  } catch (error) {
    console.error('Erro ao carregar dados do ListenBrainz:', error);
    const message = error.message || 'Não foi possível sincronizar com o ListenBrainz agora.';
    ['top-artists', 'top-albums', 'recent-tracks'].forEach(id => {
      const container = document.getElementById(id);
      if (container) showMessage(container, message);
    });
  }
}

document.addEventListener('DOMContentLoaded', loadMusic);
