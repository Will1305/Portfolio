# Atualização v18 — GitHub privado + Cloudflare Workers

Esta versão mantém o site em `public/`, a API segura em `src/index.js` e habilita explicitamente:

- `workers_dev: true`
- `preview_urls: true`

Assim, após o próximo deploy, a Cloudflare deve criar a URL pública no formato:

`https://portfolio-wired-soul.<seu-subdominio>.workers.dev`

## 1. Atualizar o GitHub pelo navegador

1. Extraia o ZIP da v18.
2. Abra o repositório privado `Portfolio` no GitHub.
3. Clique em **Add file > Upload files**.
4. Arraste **o conteúdo interno** da pasta v18, não a pasta externa.
5. Confirme que serão enviados na raiz:
   - `public/`
   - `src/`
   - `package.json`
   - `wrangler.jsonc`
   - `ATUALIZACAO_GITHUB_CLOUDFLARE.md`
6. Em **Commit changes**, use: `Habilita URL publica workers.dev`.
7. Confirme o commit diretamente na branch `main`.

O arquivo essencial alterado é `wrangler.jsonc`. O restante é mantido para entregar o projeto completo.

## 2. Aguardar o deploy automático

1. Abra a Cloudflare.
2. Entre em **Workers e Pages > portfolio-wired-soul > Implantações**.
3. Aguarde o novo commit aparecer.
4. Confirme as etapas verdes: Cloning, Installing, Building e Deploying.

As configurações continuam:

- Build command: `npm install`
- Deploy command: `npx wrangler deploy`
- Root directory/Caminho: `/`

## 3. Conferir o segredo

Em **Configurações > Variáveis e segredos**, confirme:

- Tipo: `Secreto`
- Nome: `LASTFM_API_KEY`
- Valor: criptografado

Não adicione a chave ao `wrangler.jsonc`, GitHub ou JavaScript público.

## 4. Localizar a URL

Depois do novo deploy:

1. Abra **Configurações > Domínios e rotas** ou a aba **Domínios**.
2. Procure a rota `workers.dev`.
3. A URL deve ter formato semelhante a:
   `https://portfolio-wired-soul.<seu-subdominio>.workers.dev`

Também pode aparecer na aba **Visão geral**, substituindo “Nenhum URL habilitado”.

## 5. Se ainda mostrar “Nenhum URL habilitado”

1. Abra **Configurações > Domínios e rotas**.
2. Clique em **Adicionar**.
3. Escolha **workers.dev** ou **Habilitar workers.dev**.
4. Confirme a ativação pública.

A configuração `workers_dev: true` evita que a rota seja desativada novamente no próximo deploy.

## 6. Testar

Abra a página inicial pela URL `workers.dev`.

Teste a API trocando apenas o domínio:

`https://SEU-DOMINIO.workers.dev/api/lastfm?method=user.getrecenttracks&user=Banana_Cosmica&limit=1`

O resultado esperado é um JSON da Last.fm sem a chave exposta na URL.
