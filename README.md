# Portfolio Wired Rebuild

Abra com servidor local para testar corretamente:

```bash
python -m http.server 8000
```

Depois acesse `http://localhost:8000`.

## Easter eggs
Na página inicial, descubra os três sinais clicando no olho do menu, no retrato e na frase abaixo dos botões. O progresso é salvo em `localStorage` com a chave `wiredSignalsV2`.

Para resetar, execute no console:

```js
localStorage.removeItem('wiredSignalsV2'); location.reload();
```

## Portfólio
A página `portfolio.html` possui alternância entre Mobile, Desktop e Comparar todos, além de visualização ampliada das artes.
