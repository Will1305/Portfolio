/**
 * wired.js
 * Interações, partículas, modais, terminal e efeitos sonoros do Project Lain.
 */

/* --- TÚNEL MATRIX 3D E SISTEMA DE BIG BANG --- */
    const canvas = document.getElementById('wired-bg');
    const ctx = canvas.getContext('2d');

    let width = canvas.width = window.innerWidth;
    let height = canvas.height = window.innerHeight;
    const compactDevice = window.matchMedia('(max-width: 700px), (pointer: coarse)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let resizeFrame = 0;
    let animationFrame = 0;
    let animationRunning = true;

    function resizeCanvas() {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    }

    window.addEventListener('resize', () => {
      window.cancelAnimationFrame(resizeFrame);
      resizeFrame = window.requestAnimationFrame(resizeCanvas);
    }, { passive: true });

    const numTunnelParticles = reducedMotion ? 70 : (compactDevice ? 150 : 260);
    const tunnelParticles = [];
    const bigBangParticles = [];
    const chars = '0110100101101110LAINWIREDCONNECTCOPLANDKNIGHTSHUMANSOULLOVELOSTPROTOCOLPSYCHEEGO';

    for (let i = 0; i < numTunnelParticles; i++) {
      tunnelParticles.push({
        x: (Math.random() - 0.5) * width * 2,
        y: (Math.random() - 0.5) * height * 2,
        z: Math.random() * width,
        char: chars.charAt(Math.floor(Math.random() * chars.length))
      });
    }

    function createBigBangParticle(startX, startY) {
      const speed = 20 + Math.random() * 30;
      const angle = Math.random() * Math.PI * 2;
      
      return {
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        decay: 0.005 + Math.random() * 0.01,
        char: chars.charAt(Math.floor(Math.random() * chars.length)),
        size: 14 + Math.random() * 20
      };
    }

    function startBigBangEffect() {
      const lainContainer = document.querySelector('.lain-container');
      const rect = lainContainer.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const amount = reducedMotion ? 100 : (compactDevice ? 260 : 420);
      for (let i = 0; i < amount; i++) {
        bigBangParticles.push(createBigBangParticle(centerX, centerY));
      }

      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(160, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 1.2);
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 1.35);

        const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 1.1, audioCtx.sampleRate);
        const channel = buffer.getChannelData(0);
        for (let i = 0; i < channel.length; i++) channel[i] = (Math.random() * 2 - 1) * (1 - i / channel.length);
        const noise = audioCtx.createBufferSource();
        const noiseGain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1200, audioCtx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(90, audioCtx.currentTime + 1.1);
        noise.buffer = buffer;
        noiseGain.gain.setValueAtTime(.12, audioCtx.currentTime);
        noiseGain.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + 1.1);
        noise.connect(filter); filter.connect(noiseGain); noiseGain.connect(audioCtx.destination); noise.start();
      } catch(e) {}
    }

    function drawWired() {
      ctx.fillStyle = bigBangParticles.length > 0 ? 'rgba(2, 5, 3, 0.4)' : 'rgba(2, 5, 3, 0.2)';
      ctx.fillRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;

      for (let i = 0; i < tunnelParticles.length; i++) {
        let p = tunnelParticles[i];
        p.z -= 5;

        if (p.z <= 0) {
          p.z = width;
          p.x = (Math.random() - 0.5) * width * 2;
          p.y = (Math.random() - 0.5) * height * 2;
        }

        const k = 300 / p.z;
        const px = p.x * k + cx;
        const py = p.y * k + cy;

        if (px >= 0 && px <= width && py >= 0 && py <= height) {
          const size = Math.max(9, (1 - p.z / width) * 24);
          const alpha = (1 - p.z / width);

          ctx.font = `bold ${size}px monospace`;
          ctx.fillStyle = `rgba(0, 255, 102, ${alpha})`;
          ctx.fillText(p.char, px, py);
        }
      }

      for (let i = bigBangParticles.length - 1; i >= 0; i--) {
        let p = bigBangParticles[i];
        
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.98;
        p.vy *= 0.98;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          bigBangParticles.splice(i, 1);
          continue;
        }

        const size = p.size;
        ctx.font = `bold ${size}px monospace`;
        
        const colorPulse = Math.sin(Date.now() * 0.05 + i) * 0.5 + 0.5;
        const r = 0;
        const g = Math.floor(255 * (1 - colorPulse * 0.3));
        const b = Math.floor(102 + colorPulse * 153);

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.alpha})`;
        ctx.shadowBlur = 15 * p.alpha;
        ctx.shadowColor = `rgba(${r}, ${g}, ${b}, ${p.alpha * 0.5})`;
        
        ctx.fillText(p.char, p.x, p.y);
        ctx.shadowBlur = 0;
      }

      if (animationRunning) {
        animationFrame = window.requestAnimationFrame(drawWired);
      }
    }

    function startAnimationLoop() {
      if (animationRunning && !animationFrame) {
        animationFrame = window.requestAnimationFrame(() => {
          animationFrame = 0;
          drawWired();
        });
      }
    }

    document.addEventListener('visibilitychange', () => {
      animationRunning = !document.hidden;

      if (!animationRunning) {
        window.cancelAnimationFrame(animationFrame);
        animationFrame = 0;
        return;
      }

      startAnimationLoop();
    });

    startAnimationLoop();

    function handleLainInteraction(event) {
      const lainImg = document.getElementById('lainImage');

      triggerLainGlitch();
      startBigBangEffect();

      setTimeout(() => {
        lainImg.classList.add('lain-hidden');
      }, 300);

      setTimeout(() => {
        lainImg.classList.remove('lain-hidden');
      }, 2500);
    }

    function triggerLainGlitch() {
      const lainImg = document.getElementById('lainImage');
      lainImg.classList.add('glitch-active');
      
      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.3);
        gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
      } catch(e) {}

      setTimeout(() => {
        lainImg.classList.remove('glitch-active');
      }, 350);
    }

    function openModal(id) {
      document.querySelectorAll('.modal').forEach(m => m.style.display = 'none');
      const target = document.getElementById(id);
      target.style.display = 'block';
      document.body.classList.add('modal-open');

      if(id === 'modalConectar') {
        startDecryption();
      }
    }

    function closeModal(id) {
      document.getElementById(id).style.display = 'none';
      if (![...document.querySelectorAll('.modal')].some(modal => modal.style.display === 'block')) document.body.classList.remove('modal-open');
    }


    const wiredWords = document.getElementById('wiredWords');
    const wordBank = ['LOVE','WIRED','LOST','CONNECTION','HUMAN','AREA 51','SOUL','LAIN','NAVI','MEMORY','PSYCHE','EGO','PROTOCOL','PRESENT','ABSENT','KNIGHTS','RUMORS','REALITY','BODY','SIGNAL','WEIRD','GIRLS','RELIGION','DISTORTION','KIDS','SOCIETY','INFORNOGRAPHY','LANDSCAPE'];
    function emitWiredWord() {
      if (!wiredWords) return;
      const word = document.createElement('span');
      word.className = 'wired-word';
      word.textContent = wordBank[Math.floor(Math.random() * wordBank.length)];
      let left = 5 + Math.random() * 86;
      let top = 10 + Math.random() * 75;
      if (document.body.classList.contains('modal-open') && left > 18 && left < 82 && top > 18 && top < 82) {
        left = Math.random() < .5 ? 3 + Math.random() * 12 : 85 + Math.random() * 10;
      }
      word.style.left = `${left}%`;
      word.style.top = `${top}%`;
      word.style.setProperty('--duration', `${4.5 + Math.random() * 5}s`);
      word.style.setProperty('--dx', `${-25 + Math.random() * 50}px`);
      word.style.setProperty('--dy', `${-15 + Math.random() * 30}px`);
      wiredWords.appendChild(word);
      setTimeout(() => word.remove(), 10000);
    }
    const wordInterval = compactDevice ? 1650 : 1100;
    window.setInterval(() => {
      if (!document.hidden && !reducedMotion) emitWiredWord();
    }, wordInterval);

    const initialWords = reducedMotion ? 1 : (compactDevice ? 3 : 5);
    for (let i = 0; i < initialWords; i++) {
      window.setTimeout(emitWiredWord, i * 450);
    }

    const termInput = document.getElementById('termInput');
    const termOutput = document.getElementById('termOutput');

    const responses = {
      'ajuda': 'Comandos: conectar, quem e voce, onde estou, sentir, layer, navi, knights, duvet',
      'conectar': 'Você busca sinal ou presença humana de verdade?',
      'quem e voce': 'Apenas um eco no Wired. E você, quem é longe da tela?',
      'onde estou': 'Na rede. Mas onde está a sua mente agora?',
      'sentir': 'Dados não transmitem calor humano.',
      'layer': 'Layer 01: Weird | Layer 02: Girls | Layer 03: Psyche | Layer 04: Religion | Layer 05: Distortion | Layer 06: Kids | Layer 07: Society | Layer 08: Rumors | Layer 09: Protocol | Layer 10: Love | Layer 11: Infornography | Layer 12: Landscape | Layer 13: Ego',
      'navi': 'Hardware: Copland OS - Processador de Sintonia Neural. Status: Conectado à rede, desconectado do corpo.',
      'knights': 'Knights of the Eastern Computerex: "Nós apenas libertamos a informação."',
      'duvet': 'Abertura do canal de áudio... Use o botão "Áudio: Duvet" na barra superior.'
    };

    termInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const input = termInput.value.toLowerCase().trim();
        if (!input) return;

        const line = document.createElement('div');
        line.textContent = '> ' + input;
        termOutput.appendChild(line);

        const reply = document.createElement('div');
        reply.style.color = '#00f3ff';
        reply.textContent = responses[input] || `Erro: Comando '${input}' não reconhecido pelo Copland OS. Tente 'ajuda'.`;
        termOutput.appendChild(reply);

        termInput.value = '';
        termOutput.scrollTop = termOutput.scrollHeight;
      }
    });

    function startDecryption() {
      const cryptoText = document.getElementById('cryptoText');
      const targetMsg = "A presença física é insubstituível. Desconecte-se para se conectar.";
      const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&";
      let iteration = 0;

      let interval = setInterval(() => {
        cryptoText.innerText = targetMsg
          .split("")
          .map((char, index) => {
            if (index < iteration) return targetMsg[index];
            return letters[Math.floor(Math.random() * letters.length)];
          })
          .join("");

        if (iteration >= targetMsg.length) clearInterval(interval);
        iteration += 1 / 2;
      }, 30);
    }
