/**
 * wired-access.js
 * Bloqueia o acesso direto ao Project Lain até que os sinais sejam encontrados.
 * Este arquivo precisa ser carregado no <head>, sem defer.
 */

(function () {
  const params = new URLSearchParams(location.search);
  let accessGranted = params.get('access') === 'connected';

  try {
    const storedSignals = JSON.parse(
      localStorage.getItem('wiredSignalsV3') || '[]'
    );

    accessGranted = accessGranted || storedSignals.length >= 6;
  } catch (error) {
    // Se o armazenamento estiver indisponível, mantém o acesso bloqueado.
  }

  if (!accessGranted) {
    document.documentElement.innerHTML = `
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Layer Locked</title>
        <style>
          html, body {
            height: 100%;
            margin: 0;
            background: #020503;
            color: #00ff66;
            font-family: "Courier New", monospace;
          }

          body {
            display: grid;
            place-items: center;
          }

          .box {
            max-width: 620px;
            margin: 20px;
            padding: 38px;
            border: 1px solid #00ff66;
            box-shadow: 0 0 45px #00ff6633;
            text-align: center;
          }

          .box h1 {
            font-size: clamp(1.7rem, 4vw, 2.5rem);
          }

          a {
            display: inline-block;
            margin-top: 15px;
            padding: 12px 18px;
            border: 1px solid #00f3ff;
            color: #00f3ff;
            text-decoration: none;
          }
        </style>
      </head>
      <body>
        <div class="box">
          <small>ACCESS DENIED // LAYER LOCKED</small>
          <h1>O Wired não é um destino. É uma descoberta.</h1>
          <p>Retorne ao portfólio e encontre os fragmentos ocultos entre as páginas.</p>
          <a href="index.html">RETORNAR AO MUNDO REAL</a>
        </div>
      </body>
    `;

    document.close();
  }
})();
