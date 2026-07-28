/**
 * app.js
 * Comportamentos compartilhados entre as páginas do portfólio.
 *
 * Inclui:
 * - menu responsivo;
 * - navegação ativa e animações de entrada;
 * - easter eggs e desbloqueio do Project Lain;
 * - filtros e lightbox do portfólio;
 * - envio dos formulários de contato.
 */

document.addEventListener('DOMContentLoaded', () => {
  // ========================================================
  // Navegação e menu mobile
  // ========================================================
  const menu = document.getElementById('navMenu');
  const toggle = document.getElementById('menuToggle');

  if (toggle && menu) {
    const breakpoint = window.matchMedia('(max-width: 980px)');
    const backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'mobile-menu-backdrop';
    backdrop.setAttribute('aria-label', 'Fechar menu');
    document.body.appendChild(backdrop);

    const icon = toggle.querySelector('i');
    let previousFocus = null;

    /*
     * Em navegadores móveis, backdrop-filter/transform no cabeçalho pode fazer
     * um elemento position:fixed se comportar como se estivesse preso ao header.
     * Durante o modo mobile, o menu é movido somente em runtime para o body.
     * A marcação HTML original permanece intacta e é restaurada no desktop.
     */
    const originalParent = menu.parentNode;
    const originalNextSibling = menu.nextSibling;

    function syncMenuPortal() {
      if (breakpoint.matches) {
        if (menu.parentNode !== document.body) document.body.appendChild(menu);
      } else if (menu.parentNode !== originalParent) {
        originalParent.insertBefore(menu, originalNextSibling);
      }
    }

    syncMenuPortal();

    function setMenu(open, returnFocus = false) {
      syncMenuPortal();
      const shouldOpen = Boolean(open && breakpoint.matches);
      menu.classList.toggle('active', shouldOpen);
      backdrop.classList.toggle('is-visible', shouldOpen);
      document.body.classList.toggle('menu-open', shouldOpen);
      document.documentElement.classList.toggle('menu-is-open', shouldOpen);
      toggle.setAttribute('aria-expanded', String(shouldOpen));
      toggle.setAttribute('aria-label', shouldOpen ? 'Fechar menu' : 'Abrir menu');
      if (icon) icon.className = shouldOpen ? 'fas fa-times' : 'fas fa-bars';

      if (shouldOpen) {
        previousFocus = document.activeElement;
        window.requestAnimationFrame(() => menu.querySelector('a')?.focus());
      } else if (returnFocus && previousFocus instanceof HTMLElement) {
        previousFocus.focus();
      }
    }

    toggle.addEventListener('click', () => setMenu(!menu.classList.contains('active'), true));
    backdrop.addEventListener('click', () => setMenu(false, true));

    menu.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => setMenu(false, false));
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.classList.contains('active')) {
        setMenu(false, true);
      }

      if (event.key === 'Tab' && menu.classList.contains('active')) {
        const focusable = [toggle, ...menu.querySelectorAll('a[href], button:not([disabled])')];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    breakpoint.addEventListener('change', event => {
      setMenu(false, false);
      syncMenuPortal();
    });
  }


  // ========================================================
  // Informações globais e animações de entrada
  // ========================================================
  document.querySelectorAll('[data-year]').forEach(el => el.textContent = new Date().getFullYear());
  const page = document.body.dataset.page;
  document.querySelectorAll('nav [data-page]').forEach(link => {
    if (link.dataset.page === page) link.classList.add('active-link');
  });

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => { if (entry.isIntersecting) entry.target.classList.add('visible'); });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));


  // ========================================================
  // Sistema de sinais e acesso ao Project Lain
  // ========================================================
  const STORAGE_KEY = 'wiredSignalsV3';
  const LEGACY_KEY = 'wiredSignalsV2';
  const REQUIRED_SIGNALS = ['eye', 'portrait', 'quote', 'memory', 'human', 'image', 'frequency'];
  const MINIMUM_TO_UNLOCK = 6;
  let found = [];
  try {
    found = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]');
    found = [...new Set([...found, ...legacy.filter(item => REQUIRED_SIGNALS.includes(item))])];
  } catch (error) { found = []; }

  const status = document.getElementById('signalStatus');
  const progress = document.getElementById('signalProgress');
  const hint = document.getElementById('signalHint');
  const wired = document.getElementById('wiredNav');

  function toast(title, text, wiredTone = false) {
    const region = document.getElementById('toastRegion');
    if (!region) return;
    const item = document.createElement('div');
    item.className = `toast${wiredTone ? ' wired-toast' : ''}`;
    item.innerHTML = `<strong>${title}</strong><span>${text}</span>`;
    region.appendChild(item);
    window.setTimeout(() => item.remove(), 4200);
  }

  const countFound = () => REQUIRED_SIGNALS.filter(signal => found.includes(signal)).length;

  function resetSignals(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    const resetButton = document.getElementById('resetSignals');
    if (resetButton) {
      resetButton.disabled = true;
      resetButton.classList.add('is-resetting');
    }

    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_KEY);
    found = [];

    /*
     * A mensagem é criada antes da sincronização remover o botão.
     * Isso evita que o elemento desapareça sob o toque e seja interpretado
     * por alguns navegadores móveis como um segundo toque para aplicar zoom.
     */
    toast('MEMÓRIA LIMPA', 'Os fragmentos foram apagados. O sinal voltou ao início.', true);

    window.requestAnimationFrame(() => {
      syncSignals();
    });
  }

  function syncSignals() {
    document.querySelectorAll('.signal-trigger').forEach(el => {
      el.classList.toggle('signal-found', found.includes(el.dataset.signal));
    });
    const count = countFound();
    const unlocked = count >= MINIMUM_TO_UNLOCK;
    const visibleCount = Math.min(count, MINIMUM_TO_UNLOCK);
    if (status) status.textContent = `SIGNAL ${visibleCount}/${MINIMUM_TO_UNLOCK}`;
    if (progress) progress.style.width = `${Math.min(100, count / MINIMUM_TO_UNLOCK * 100)}%`;
    if (hint) {
      hint.textContent = unlocked ? 'Project Lain // acesso liberado' : 'Project Lain';
    }
    if (wired) {
      wired.classList.toggle('unlocked', unlocked);
      wired.setAttribute('data-progress', `${visibleCount}/${MINIMUM_TO_UNLOCK}`);
      const icon = wired.querySelector('i');
      if (icon) icon.className = unlocked ? 'fas fa-lock-open' : 'fas fa-lock';
      let reset = document.getElementById('resetSignals');
      if (unlocked && !reset) {
        reset = document.createElement('button');
        reset.id = 'resetSignals';
        reset.className = 'reset-signals';
        reset.type = 'button';
        reset.innerHTML = '<i class="fas fa-rotate-left"></i> Resetar sinais';
        reset.setAttribute('aria-label', 'Resetar sinais encontrados');
        reset.addEventListener('click', resetSignals, { passive: false });
        reset.addEventListener('touchend', event => {
          event.preventDefault();
          reset.click();
        }, { passive: false });
        document.body.appendChild(reset);
      } else if (!unlocked && reset) reset.remove();
    }
  }

  function addSignal(id) {
    if (!REQUIRED_SIGNALS.includes(id) || found.includes(id)) return;
    found.push(id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(found));
    syncSignals();
    const count = countFound();
    const unlocked = count >= MINIMUM_TO_UNLOCK;
    const messages = [
      'Um ruído sem origem atravessou a interface.',
      'Uma memória permaneceu mesmo depois da janela fechar.',
      'Conexão não é o mesmo que presença.',
      'Alguém parece estar observando do outro lado.',
      'Os dados chegaram. O significado, ainda não.',
      'O sinal deixou de ser apenas uma interferência.'
    ];
    toast(`FRAGMENTO ${Math.min(count, MINIMUM_TO_UNLOCK)}/${MINIMUM_TO_UNLOCK}`, unlocked ? 'Project Lain foi desbloqueado. A conexão agora pode ser iniciada.' : messages[Math.min(count - 1, messages.length - 1)], true);
  }

  document.querySelectorAll('.signal-trigger').forEach(el => {
    el.addEventListener('click', event => {
      if (el.tagName === 'A' && el.dataset.signal === 'eye') event.preventDefault();
      addSignal(el.dataset.signal);
    });
  });

  if (wired) wired.addEventListener('click', event => {
    if (countFound() < MINIMUM_TO_UNLOCK) {
      event.preventDefault();
      toast('SIGNAL LOCKED', `${MINIMUM_TO_UNLOCK - countFound()} fragmento(s) ainda separam você da Wired. Procure pelas interferências nas outras páginas.`, true);
      return;
    }
    event.preventDefault();
    startWired();
  });

  function startWired() {
    const overlay = document.getElementById('wiredTransition');
    const text = document.getElementById('bootText');
    if (!overlay || !text) { location.href = 'lain.html?access=connected'; return; }
    document.body.classList.add('transitioning');
    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    const messages = ['INITIALIZING NAVI...', 'SEARCHING FOR HUMAN PRESENCE...', 'MEMORY IS NOT A DATABASE...', 'SIGNAL ACCEPTED...', 'CONNECTED // THE WIRED'];
    let index = 0;
    text.textContent = messages[index];
    const timer = window.setInterval(() => {
      index += 1;
      if (index < messages.length) text.textContent = messages[index];
      else { window.clearInterval(timer); location.href = 'lain.html?access=connected'; }
    }, 900);
  }
  syncSignals();


  // ========================================================
  // Portfólio: filtros de visualização
  // ========================================================
  const toggles = document.querySelectorAll('.view-toggle');
  if (toggles.length) {
    const mobile = document.getElementById('portfolioMobile');
    const desktop = document.getElementById('portfolioDesktop');
    toggles.forEach(button => button.addEventListener('click', () => {
      toggles.forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      const filter = button.dataset.filter;
      mobile?.classList.toggle('is-hidden', filter === 'desktop');
      desktop?.classList.toggle('is-hidden', filter === 'mobile');
    }));
  }


  // ========================================================
  // Formulários de contato
  // ========================================================
  document.querySelectorAll('[data-contact-form]').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const statusLine = form.querySelector('[data-form-status]');
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = 'Enviando... <i class="fas fa-circle-notch fa-spin"></i>';
    if (statusLine) { statusLine.className = 'form-status'; statusLine.textContent = 'Conectando ao canal de contato...'; }
    try {
      const response = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
      const data = await response.json();
      if (!response.ok || data.success === false) throw new Error(data.message || 'Falha no envio');
      form.reset();
      if (statusLine) { statusLine.className = 'form-status success'; statusLine.textContent = 'Mensagem enviada. Obrigado pelo contato!'; }
      toast('MENSAGEM ENVIADA', 'Seu contato foi transmitido com sucesso.');
    } catch (error) {
      if (statusLine) { statusLine.className = 'form-status error'; statusLine.textContent = 'Não foi possível enviar agora. Use o e-mail ou WhatsApp ao lado.'; }
      toast('FALHA NA TRANSMISSÃO', 'Tente novamente ou fale diretamente pelo WhatsApp.');
    } finally { button.disabled = false; button.innerHTML = original; }
  }));


  // ========================================================
  // Portfólio: visualização ampliada das artes
  // ========================================================
  const dialog = document.getElementById('artLightbox');
  if (dialog) {
    const image = dialog.querySelector('img');
    document.querySelectorAll('[data-lightbox]').forEach(button => button.addEventListener('click', () => {
      image.src = button.dataset.lightbox;
      image.alt = button.getAttribute('aria-label') || 'Arte ampliada';
      dialog.showModal();
    }));
    dialog.querySelector('[data-close-lightbox]')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  }
});
