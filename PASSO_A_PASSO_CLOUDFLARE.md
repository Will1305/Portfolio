# Publicação do Wired Soul no Cloudflare Pages

## O que foi alterado

- A chave da Last.fm foi removida do JavaScript executado no navegador.
- `js/lastfm.js` agora consulta a rota interna `/api/lastfm`.
- `functions/api/lastfm.js` consulta a Last.fm no servidor da Cloudflare.
- A chave real deve existir somente como secret `LASTFM_API_KEY` no painel da Cloudflare.
- Nenhuma estrutura visual, HTML ou CSS do site foi alterada.

> O `Shared secret` da Last.fm não é necessário para as consultas públicas usadas neste site. Não o cadastre no projeto.

## 1. Antes de enviar ao GitHub

Confirme que estes arquivos não contêm a chave real:

- `js/lastfm.js`
- `.dev.vars.example`
- qualquer arquivo `.env` ou `.dev.vars`

O arquivo `.gitignore` já impede o envio de `.env` e `.dev.vars`.

## 2. Atualizar o repositório privado

Na pasta do projeto, execute:

```bash
git add .
git commit -m "Protege chave da Last.fm com Cloudflare Pages Function"
git push origin main
```

O repositório pode continuar como **Private** no GitHub.

## 3. Criar o projeto no Cloudflare Pages

1. Entre no painel da Cloudflare.
2. Abra **Workers & Pages**.
3. Clique em **Create application**.
4. Escolha **Pages** e depois **Connect to Git** ou **Import an existing Git repository**.
5. Conecte sua conta do GitHub.
6. Autorize apenas o repositório privado do Wired Soul, se essa opção aparecer.
7. Selecione o repositório e clique em **Begin setup**.

Use esta configuração:

- **Production branch:** `main`
- **Framework preset:** `None`
- **Build command:** `exit 0`
- **Build output directory:** `.`
- **Root directory:** deixe vazio, desde que `index.html` esteja na raiz do repositório

Depois, clique em **Save and Deploy**.

## 4. Cadastrar a chave como secret

Após criar o projeto:

1. Abra o projeto no Cloudflare Pages.
2. Vá em **Settings**.
3. Abra **Variables and Secrets**.
4. Clique em **Add**.
5. Nome: `LASTFM_API_KEY`
6. Valor: cole sua API key atual da Last.fm.
7. Marque **Encrypt** para salvar como secret.
8. Salve para o ambiente **Production**.
9. Cadastre também no ambiente **Preview** caso queira testar branches e pull requests.

Não é necessário cadastrar o `Shared secret`.

## 5. Fazer um novo deploy

O secret precisa existir antes do deploy que irá utilizá-lo.

1. Abra **Deployments** no projeto.
2. No último deployment, use **Retry deployment**.

Outra opção é fazer um novo commit vazio:

```bash
git commit --allow-empty -m "Ativa secret da Last.fm no Cloudflare"
git push origin main
```

## 6. Testar

Abra:

```text
https://SEU-PROJETO.pages.dev/musica.html
```

Também teste diretamente:

```text
https://SEU-PROJETO.pages.dev/api/lastfm?method=user.getrecenttracks&user=Banana_Cosmica&limit=1&extended=1
```

O resultado deve ser JSON da Last.fm, mas a chave nunca deve aparecer na URL, no código-fonte ou na aba Network do navegador.

## 7. Como ficará a hospedagem

- **GitHub:** guarda o código em repositório privado.
- **Cloudflare Pages:** hospeda o site público e executa a função protegida.
- Cada `git push` na branch `main` gera automaticamente uma nova publicação.
- O endereço público será `https://nome-do-projeto.pages.dev`.

O GitHub Pages deixa de ser necessário. Se ele estiver ativo no repositório antigo, você pode desativá-lo em **GitHub > Settings > Pages** depois de confirmar que a versão da Cloudflare está funcionando.

## 8. Teste local opcional

Para testar também a Function localmente, instale Node.js e execute na raiz do projeto:

```bash
copy .dev.vars.example .dev.vars
```

Edite `.dev.vars` e coloque sua chave real. Depois:

```bash
npx wrangler pages dev .
```

Abra o endereço informado pelo terminal. O arquivo `.dev.vars` não será enviado ao GitHub porque está no `.gitignore`.
