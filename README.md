# Torre Maluca — como publicar (grátis)

Este é o jogo completo, pronto para hospedar fora do Muse, com
**confirmação automática de pagamento do Mercado Pago**: o jogador paga
(Pix ou cartão) e o Premium/moedas liberam sozinhos na conta dele.

Você só precisa fazer 4 coisas, nesta ordem. Leva uns 15 minutos.

---

## 1. Criar a conta gratuita na hospedagem (Vercel)

1. Abra **vercel.com** no celular.
2. Toque em **Sign Up** e entre com sua conta do Google ou GitHub.
3. Escolha o plano **Hobby** (grátis). Não pede cartão.

## 2. Subir o jogo

O jeito mais simples pelo celular é pelo GitHub:

1. Abra **github.com**, crie uma conta grátis (se ainda não tiver).
2. Toque em **+ → New repository**, nome: `torre-maluca`, deixe **Public**,
   toque em **Create repository**.
3. Na página do repositório, toque em **uploading an existing file**
   (ou **Add file → Upload files**).
4. Descompacte o arquivo `torre-maluca-host.zip` no celular e envie
   **todos os arquivos e pastas de dentro dele** (api, lib, public, test,
   package.json, vercel.json, server.js, README.md, .env.example).
   ⚠️ Envie o conteúdo, não o zip fechado.
5. Toque em **Commit changes**.
6. Volte na Vercel: **Add New → Project → Import** no repositório
   `torre-maluca`. Não mude nada nas opções.
7. **Ainda não toque em Deploy.** Primeiro os passos 3 e 4 abaixo —
   se já tiver tocado, sem problema: depois é só fazer **Redeploy**.

> Tem computador? Jeito alternativo: descompacte o zip, abra a pasta no
> terminal e rode `npx vercel` (ele pede login e publica). Depois
> `npx vercel --prod` para a versão final.

## 3. Criar o banco de dados gratuito (onde ficam as contas dos jogadores)

1. Na Vercel, abra o projeto `torre-maluca`.
2. Toque em **Storage → Create Database** (ou **Marketplace → Neon**).
3. Escolha **Neon / Postgres**, plano **Free**, e confirme.
4. A Vercel liga o banco ao projeto sozinha e cria a variável
   `DATABASE_URL` (ou `POSTGRES_URL`) — o jogo aceita as duas.
   Você não precisa copiar nada.

Sem esse banco, o jogo abre mas as contas não ficam salvas de verdade.
Com ele, progresso, moedas e Premium valem em qualquer aparelho.

## 4. Colar sua credencial do Mercado Pago

É isso que liga a confirmação automática.

1. Na Vercel, no projeto, toque em **Settings → Environment Variables**.
2. Adicione uma variável:
   - **Key (nome):** `MP_ACCESS_TOKEN`
   - **Value (valor):** o seu **Access Token de produção** do Mercado Pago
     (aquele que começa com `APP_USR-`, em mercadopago.com.br/developers →
     Suas integrações → sua aplicação → Credenciais de produção).
3. Marque **Production** (e Preview, se aparecer) e toque em **Save**.

🔒 Esse token é segredo: cole só aí no painel da Vercel.
Nunca mande ele no chat, nem coloque dentro dos arquivos do jogo.

## 5. Publicar e pegar o link

1. Na Vercel, toque em **Deploy** (ou **Deployments → ⋯ → Redeploy**
   se o projeto já existia).
2. Espere terminar (1–2 minutos) e toque em **Visit**.
3. O link do jogo é o endereço que abre, tipo
   `https://torre-maluca-xxxx.vercel.app` — é esse que você divulga.

## 6. Testar antes de divulgar (importante)

1. Abra o link, crie uma conta de jogador e jogue uma partida.
2. Na Loja → Moedas, compre o pacote de **R$ 4,90** pagando de verdade
   (Pix). Em poucos segundos tem que aparecer
   **"Pagamento confirmado! Já liberou na tua conta 🎉"**
   e as 600 moedas caírem.
3. Se confirmar sozinho, está tudo certo: pode divulgar.
   Se não confirmar, confira se o `MP_ACCESS_TOKEN` foi colado certo
   (sem espaços) e se você fez **Redeploy** depois de colar.

---

## O que já está pronto no jogo

- 25 fases temáticas travadas em sequência (fases bloqueadas escondidas),
  metas de andares + perfeitos, Fácil/Médio/Hard.
- Blocos com personalidade e dificuldade próprias (gelo e gelatina bem
  difíceis), obstáculos (pássaros, drones, meteoros…), bloco bônus,
  baú grátis 1x por dia, 5 vidas (25 no Premium).
- Loja: power-ups, visuais de gancho/fundo/bloco com prévia animada,
  10 itens exclusivos do Premium.
- Preços: **Premium R$ 15,00/mês** (25 vidas, moedas em 1,5x, reviver
  grátis 1x por partida, guia no Hard), moedas **600/R$ 4,90**,
  **1.800/R$ 9,90**, **5.000/R$ 13,99**.
- Conta de jogador com apelido, progresso salvo no servidor e ranking.
- Pagamento: o servidor cria a cobrança no Mercado Pago ligada ao
  pedido; o aviso automático (webhook) e a conferência na tela
  confirmam o pagamento aprovado com o valor exato e liberam uma
  única vez. Se algo falhar, os links antigos do Mercado Pago
  continuam como reserva na tela de erro.

## Para testar no computador (opcional)

```
npm install
npm run dev     # abre em http://localhost:3000
npm test        # testes automáticos (sem pagamento real)
```

Sem `DATABASE_URL`, o teste local guarda os dados num arquivo
`data.json`. Sem `MP_ACCESS_TOKEN`, a compra mostra erro claro e o
link reserva. Na Vercel, os dois precisam estar configurados (passos
3 e 4).

## Estrutura dos arquivos

- `public/index.html` — o jogo inteiro (telas, canvas, loja).
- `api/index.js` — entrada das rotas na Vercel.
- `lib/handler.js` — contas, progresso, loja, pedidos, webhook.
- `lib/mercadopago.js` — cobrança e conferência no Mercado Pago.
- `lib/db.js` — banco de dados (Postgres gratuito; arquivo no teste local).
- `lib/catalog.js` / `lib/shop.js` — preços e itens da loja.
- `server.js` — servidor só para testar no computador.
