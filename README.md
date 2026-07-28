# Portfolio Wired Soul — versão estruturada

Esta versão reorganiza o projeto para facilitar leitura e manutenção manual, sem alterar o comportamento visual ou funcional.

## Estrutura

```text
Portfolio_Wired_Soul_v8_Estruturado/
├── index.html
├── sobre.html
├── servicos.html
├── portfolio.html
├── musica.html
├── lain.html
├── css/
│   ├── 01-foundation.css
│   ├── 02-layout-components.css
│   ├── 03-pages-responsive.css
│   ├── 04-refinements.css
│   └── wired.css
├── js/
│   ├── app.js
│   ├── lastfm.js
│   ├── wired-access.js
│   └── wired.js
└── assets/
    ├── icons/
    │   └── favicon.png
    └── images/
        ├── Logo.png
        ├── Will.jpeg
        ├── Lain.png
        ├── QR CODE WPP.jpeg
        └── Port*.jpg
```

## Onde editar

- **Visual geral, cabeçalho e base:** `css/01-foundation.css`
- **Cards, layouts e componentes:** `css/02-layout-components.css`
- **Páginas e responsividade original:** `css/03-pages-responsive.css`
- **Ajustes feitos nas versões v3–v7:** `css/04-refinements.css`
- **Project Lain:** `css/wired.css` e `js/wired.js`
- **Menu, easter eggs, formulários e portfólio:** `js/app.js`
- **Last.fm / Minha Essência:** `js/lastfm.js`
- **Bloqueio de acesso à Wired:** `js/wired-access.js`

## Observação importante sobre o CSS

Os quatro arquivos principais de CSS são carregados nessa ordem. O arquivo `04-refinements.css` contém sobrescritas acumuladas durante o desenvolvimento e, por isso, deve continuar sendo o último.

## Teste local

Use Live Server no VS Code ou outro servidor local. Isso garante o funcionamento consistente do `localStorage`, da API da Last.fm e dos formulários.


## Versão v9 — polimento técnico

- Menu mobile reconstruído com abertura lateral, backdrop, Escape e controle de foco.
- Revisão dos breakpoints para telas pequenas.
- Microinterações discretas em botões, cards, logo e cabeçalho.
- Feedback visual de validação nos formulários.
- Lazy loading e decodificação assíncrona em imagens não prioritárias.
- Suporte a `prefers-reduced-motion`.
- Conteúdo, contatos e página Project Lain preservados.


## Revisão v10.1 — menu mobile

Corrigido o recorte causado por `overflow: hidden` e o conflito entre `position: fixed` e `backdrop-filter` no cabeçalho móvel. A página Project Lain e os conteúdos foram preservados.


## Revisão v11

- Ajuste responsivo da transição de entrada na Wired.
- Revisão da página Wired em telas estreitas e telas com pouca altura.
- Redução adaptativa da carga de partículas em dispositivos móveis.
- Pausa automática das animações quando a aba fica em segundo plano.
- Redimensionamento do canvas agrupado por `requestAnimationFrame`.
- Ajustes de pintura, rolagem interna e áreas de toque.
- Nenhum texto ou conteúdo editorial foi alterado.
