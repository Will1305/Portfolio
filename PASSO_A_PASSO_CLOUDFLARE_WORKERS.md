# Publicação no Cloudflare Workers + Static Assets

## 1. Envie esta versão ao repositório privado

No GitHub, mantenha o repositório como **Private**. Substitua os arquivos antigos pelo conteúdo desta pasta. Não envie sua chave da Last.fm.

## 2. Importe o repositório

No painel da Cloudflare:

1. Entre em **Workers & Pages**.
2. Clique em **Create application**.
3. Na tela **Ship something new**, clique em **Continue with GitHub**.
4. Selecione o repositório privado.
5. Em **Project name**, use exatamente: `portfolio-wired-soul`.
6. Confirme a branch de produção `main`.
7. Se a tela pedir comandos, use:
   - Build command: deixe vazio ou use `npm install`.
   - Deploy command: `npx wrangler deploy`.
   - Root directory: `/` ou deixe vazio.
8. Clique em **Deploy**.

O nome precisa coincidir com o campo `name` do arquivo `wrangler.jsonc`.

## 3. Cadastre a chave protegida

Depois de criar o Worker:

1. Abra o projeto `portfolio-wired-soul`.
2. Entre em **Settings**.
3. Abra **Variables and Secrets**.
4. Clique em **Add**.
5. Nome: `LASTFM_API_KEY`.
6. Valor: sua API key nova da Last.fm.
7. Tipo: **Secret** ou **Encrypt**.
8. Salve.

Não cadastre o `Shared secret`, pois o site não o utiliza.

## 4. Faça um novo deployment

Depois de cadastrar o secret, abra **Deployments** e execute novamente o último deployment, ou faça uma pequena alteração no GitHub e confirme um novo commit.

## 5. Teste

Abra o endereço `workers.dev` fornecido pela Cloudflare e depois:

- `/musica.html`
- `/api/lastfm?method=user.getrecenttracks&user=Banana_Cosmica&limit=1&extended=1`

A segunda URL deve retornar JSON sem mostrar `api_key`.

## Estrutura desta versão

```text
portfolio-wired-soul/
├── public/              # HTML, CSS, JavaScript e imagens do site
├── src/
│   └── index.js         # Worker e proxy protegido da Last.fm
├── wrangler.jsonc       # Configuração Cloudflare
├── package.json
├── .gitignore
└── .dev.vars.example
```
