/**
 * lastfm.js
 * Integração da página Minha Essência com a API pública da Last.fm.
 *
 * Responsável por carregar artistas, álbuns e músicas recentes,
 * além de criar os links correspondentes para busca no Spotify.
 */

const LASTFM_API_ENDPOINT = '/api/lastfm';
        const USERNAME = 'Banana_Cosmica';

        function buildLastFmUrl(method, parameters = {}) {
            const url = new URL(LASTFM_API_ENDPOINT, window.location.origin);
            url.searchParams.set('method', method);

            Object.entries(parameters).forEach(([key, value]) => {
                if (value !== undefined && value !== null && value !== '') {
                    url.searchParams.set(key, String(value));
                }
            });

            return url.toString();
        }

        function filterMusicSection(type, btnElement) {
            document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
            btnElement.classList.add('active');

            const secArtists = document.getElementById('section-artists');
            const secAlbums = document.getElementById('section-albums');
            const secRecent = document.getElementById('section-recent');

            // Esconde todas as seções por padrão
            secArtists.style.display = 'none';
            secAlbums.style.display = 'none';
            secRecent.style.display = 'none';

            // Exibe de acordo com a opção selecionada
            if (type === 'all') {
                secArtists.style.display = 'block';
                secAlbums.style.display = 'block';
                secRecent.style.display = 'block';
            } else if (type === 'artists') {
                secArtists.style.display = 'block';
            } else if (type === 'albums') {
                secAlbums.style.display = 'block';
            } else if (type === 'recent') {
                secRecent.style.display = 'block';
            }
        }

        function getSpotifySearchUrl(query) {
            return `https://open.spotify.com/search/${encodeURIComponent(query)}`;
        }

        function buildSpotifyLookupUrl(type, query) {
            const url = new URL('/api/spotify', window.location.origin);
            url.searchParams.set('type', type);
            url.searchParams.set('q', query);
            return url.toString();
        }

        // Busca o link direto (página real) de um artista no Spotify.
        // Se não encontrar, cai de volta para uma busca simples.
        async function getSpotifyArtistUrl(artistName) {
            try {
                const res = await fetch(buildSpotifyLookupUrl('artist', artistName));
                const data = await res.json();
                return data.url || getSpotifySearchUrl(artistName);
            } catch (e) {
                console.error('Erro ao buscar link do artista no Spotify:', artistName, e);
                return getSpotifySearchUrl(artistName);
            }
        }

        // Busca o link direto (página real) de um álbum no Spotify.
        async function getSpotifyAlbumUrl(albumName, artistName) {
            try {
                const query = `album:${albumName} artist:${artistName}`;
                const res = await fetch(buildSpotifyLookupUrl('album', query));
                const data = await res.json();
                return data.url || getSpotifySearchUrl(`${albumName} ${artistName}`);
            } catch (e) {
                console.error('Erro ao buscar link do álbum no Spotify:', albumName, e);
                return getSpotifySearchUrl(`${albumName} ${artistName}`);
            }
        }

        // Busca o link direto (página real) de uma música no Spotify.
        async function getSpotifyTrackUrl(trackName, artistName) {
            try {
                const query = `track:${trackName} artist:${artistName}`;
                const res = await fetch(buildSpotifyLookupUrl('track', query));
                const data = await res.json();
                return data.url || getSpotifySearchUrl(`${trackName} ${artistName}`);
            } catch (e) {
                console.error('Erro ao buscar link da música no Spotify:', trackName, e);
                return getSpotifySearchUrl(`${trackName} ${artistName}`);
            }
        }

        async function getArtistAlbumImage(artistName) {
            try {
                const url = buildLastFmUrl('artist.gettopalbums', { artist: artistName, limit: 1 });
                const res = await fetch(url);
                const data = await res.json();
                if (data.topalbums && data.topalbums.album && data.topalbums.album.length > 0) {
                    const album = data.topalbums.album[0];
                    if (album.image && album.image[3]['#text']) {
                        return album.image[3]['#text'];
                    }
                }
            } catch (e) {
                console.error('Erro ao buscar imagem para:', artistName, e);
            }
            return 'https://via.placeholder.com/300/020c1b/00d2ff?text=' + encodeURIComponent(artistName);
        }

        async function fetchTopArtists() {
            const url = buildLastFmUrl('user.gettopartists', { user: USERNAME, period: 'overall', limit: 8 });
            const container = document.getElementById('top-artists');

            try {
                const response = await fetch(url);
                const data = await response.json();
                const artists = data.topartists.artist;
                let htmlBuffer = '';
                
                for (const artist of artists) {
                    const imgUrl = await getArtistAlbumImage(artist.name);
                    const spotifyUrl = await getSpotifyArtistUrl(artist.name);

                    htmlBuffer += `
                        <a href="${spotifyUrl}" target="_blank" rel="noopener noreferrer" class="music-card" title="Ouvir ${artist.name} no Spotify">
                            <img class="music-card-img" src="${imgUrl}" alt="${artist.name}" loading="lazy">
                            <div class="music-card-info">
                                <div class="music-card-title">${artist.name}</div>
                                <div class="music-card-plays">
                                    <i class="fas fa-play"></i> ${parseInt(artist.playcount).toLocaleString('pt-BR')} execuções
                                    <i class="fab fa-spotify spotify-icon"></i>
                                </div>
                            </div>
                        </a>
                    `;
                }
                container.innerHTML = htmlBuffer;
            } catch (error) {
                container.innerHTML = '<p class="loading-text">Erro ao carregar artistas.</p>';
            }
        }

        async function fetchTopAlbums() {
            const url = buildLastFmUrl('user.gettopalbums', { user: USERNAME, period: 'overall', limit: 8 });
            const container = document.getElementById('top-albums');

            try {
                const response = await fetch(url);
                const data = await response.json();
                const albums = data.topalbums.album;
                let htmlBuffer = '';

                for (const album of albums) {
                    const imgUrl = (album.image && album.image[3]['#text'] !== '') 
                        ? album.image[3]['#text'] 
                        : 'https://via.placeholder.com/300/020c1b/00d2ff?text=' + encodeURIComponent(album.name);

                    const spotifyUrl = await getSpotifyAlbumUrl(album.name, album.artist.name);

                    htmlBuffer += `
                        <a href="${spotifyUrl}" target="_blank" rel="noopener noreferrer" class="music-card" title="Ouvir ${album.name} no Spotify">
                            <img class="music-card-img" src="${imgUrl}" alt="${album.name}" loading="lazy">
                            <div class="music-card-info">
                                <div class="music-card-title">${album.name}</div>
                                <div class="music-card-subtitle">${album.artist.name}</div>
                                <div class="music-card-plays">
                                    <i class="fas fa-play"></i> ${parseInt(album.playcount).toLocaleString('pt-BR')} execuções
                                    <i class="fab fa-spotify spotify-icon"></i>
                                </div>
                            </div>
                        </a>
                    `;
                }
                container.innerHTML = htmlBuffer;
            } catch (error) {
                container.innerHTML = '<p class="loading-text">Erro ao carregar álbuns.</p>';
            }
        }

        function escapeHtml(value = '') {
            return String(value).replace(/[&<>"']/g, character => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
            })[character]);
        }

        function formatScrobbleTime(track) {
            const isNowPlaying = track['@attr'] && track['@attr'].nowplaying === 'true';
            if (isNowPlaying) return 'Transmitindo agora';

            const uts = track.date && track.date.uts ? Number(track.date.uts) * 1000 : null;
            if (!uts) return 'Horário não informado';

            return new Intl.DateTimeFormat('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
            }).format(new Date(uts));
        }

        async function fetchRecentTracks() {
            const url = buildLastFmUrl('user.getrecenttracks', { user: USERNAME, limit: 10, extended: 1 });
            const container = document.getElementById('recent-tracks');

            try {
                const response = await fetch(url);
                if (!response.ok) throw new Error(`Last.fm HTTP ${response.status}`);

                const data = await response.json();
                const tracks = data?.recenttracks?.track || [];

                if (!Array.isArray(tracks) || tracks.length === 0) {
                    container.innerHTML = '<p class="loading-text">Nenhuma reprodução recente encontrada.</p>';
                    return;
                }

                const itemsHtml = await Promise.all(tracks.map(async (track, index) => {
                    const artistName = typeof track.artist === 'string'
                        ? track.artist
                        : (track.artist?.name || track.artist?.['#text'] || 'Artista desconhecido');
                    const trackName = track.name || 'Faixa sem título';
                    const albumName = typeof track.album === 'string'
                        ? track.album
                        : (track.album?.['#text'] || '');
                    const images = Array.isArray(track.image) ? track.image : [];
                    const imgUrl = [...images].reverse().find(image => image?.['#text'])?.['#text']
                        || 'https://via.placeholder.com/160/020c1b/00d2ff?text=Music';
                    const isNowPlaying = track['@attr']?.nowplaying === 'true';
                    const spotifyUrl = await getSpotifyTrackUrl(trackName, artistName);

                    return `
                        <a href="${spotifyUrl}" target="_blank" rel="noopener noreferrer"
                           class="music-list-item ${isNowPlaying ? 'is-now-playing' : ''}"
                           title="Ouvir ${escapeHtml(trackName)} no Spotify">
                            <div class="recent-index">${String(index + 1).padStart(2, '0')}</div>
                            <img class="music-list-img" src="${imgUrl}" alt="Capa de ${escapeHtml(trackName)}" loading="lazy">
                            <div class="music-list-details">
                                <div class="music-list-title">${escapeHtml(trackName)}</div>
                                <div class="music-list-artist">${escapeHtml(artistName)}</div>
                                ${albumName ? `<div class="music-list-album">${escapeHtml(albumName)}</div>` : ''}
                            </div>
                            <div class="music-list-meta">
                                ${isNowPlaying
                                    ? '<span class="now-playing-pill"><i class="fas fa-wave-square"></i> Tocando agora</span>'
                                    : `<time><i class="far fa-clock"></i> ${formatScrobbleTime(track)}</time>`}
                                <i class="fab fa-spotify spotify-icon" aria-hidden="true"></i>
                            </div>
                        </a>
                    `;
                }));
                container.innerHTML = itemsHtml.join('');
            } catch (error) {
                console.error('Erro ao carregar músicas recentes:', error);
                container.innerHTML = '<p class="loading-text">Não foi possível sincronizar as músicas recentes agora.</p>';
            }
        }

        document.addEventListener('DOMContentLoaded', () => {
            fetchTopArtists();
            fetchTopAlbums();
            fetchRecentTracks();
        });
