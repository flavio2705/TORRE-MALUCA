# Torre Maluca — como publicar (grátis, sem pastas)

Este é o jogo completo, com **confirmação automática de pagamento do
Mercado Pago**: o jogador paga por **Pix de qualquer banco** (QR code e
código copia e cola direto na tela do jogo, sem entrar no Mercado Pago;
cartão também dá) e o Premium/moedas liberam sozinhos na conta dele.
Também tem **feedback dos jogadores**: botão "💬 Feedback" no menu, com
estrelas e texto livre, salvo no banco pra você ler (passo 7).
E o jogo é um **app instalável (PWA)**: botão "📲 Baixar o app" no menu
instala na tela inicial do celular, abre em tela cheia e joga offline
(conta, loja e pagamento precisam de internet).

**Todos os arquivos ficam soltos, sem pasta nenhuma.** São estes 20:

```
README.md   auth.js      catalog.js   db.js
handler.js  index.html   index.js     mercadopago.js
package.json  server.js  shop.js      smoke.js
state.js    vercel.json  manifest.webmanifest  sw.js
icon-192.png  icon-512.png  icon-maskable-512.png
apple-touch-icon.png
```

## 1. Trocar os arquivos no GitHub

1. Descompacte o `torre-maluca-plano.zip` no celular.
2. No repositório `TORRE-MALUCA`, toque em **Add file → Upload files**.
3. Selecione **os 20 arquivos soltos** (não precisa criar pasta).
   Arquivo com o mesmo nome é substituído automaticamente.
4. Toque em **Commit changes**.
5. Se sobrar algum arquivo antigo que **não** esteja na lista acima,
   apague ele (abrir o arquivo → ⋯ → Delete file → Commit).

## 2. Importar na Vercel (hospedagem gratuita)

1. Abra **vercel.com**, crie a conta gratuita (plano **Hobby**, sem cartão)
   entrando com o GitHub.
2. **Add New → Project → Import** no repositório `TORRE-MALUCA`.
3. Não mude nada nas opções. **Ainda não toque em Deploy** — primeiro os
   passos 3 e 4. (Se já tiver tocado, sem problema: depois é só Redeploy.)

## 3. Criar o banco de dados gratuito (contas dos jogadores)

1. No projeto da Vercel, toque em **Storage → Create Database**
   (ou **Marketplace → Neon**).
2. Escolha **Neon / Postgres**, plano **Free**, e confirme.
3. A Vercel liga o banco ao projeto sozinha. Você não copia nada.

Sem esse banco o jogo abre, mas as contas não ficam salvas de verdade.
Com ele, progresso, moedas e Premium valem em qualquer aparelho.

## 4. Colar sua credencial do Mercado Pago

É isso que liga a confirmação automática.

1. No projeto da Vercel: **Settings → Environment Variables**.
2. Adicione uma variável:
   - **Key (nome):** `MP_ACCESS_TOKEN`
   - **Value (valor):** seu **Access Token de produção** do Mercado Pago
     (começa com `APP_USR-`, em mercadopago.com.br/developers →
     Suas integrações → sua aplicação → Credenciais de produção).
3. Marque **Production** (e Preview, se aparecer) e toque em **Save**.

🔒 Esse token é segredo: cole só aí no painel da Vercel.
Nunca mande ele no chat, nem coloque dentro dos arquivos do jogo.

## 5. Publicar e pegar o link

1. Na Vercel, toque em **Deploy** (ou **Deployments → ⋯ → Redeploy**).
2. Espere terminar (1–2 minutos) e toque em **Visit**.
3. O link do jogo é o endereço que abre, tipo
   `https://torre-maluca-xxxx.vercel.app` — é esse que você divulga.

## 6. Testar antes de divulgar (importante)

1. Abra o link, crie uma conta de jogador e jogue uma partida.
2. Na Loja → Moedas, compre o pacote de **R$ 4,90** pagando de verdade:
   o QR code e o código copia e cola aparecem na tela do jogo — pague
   pelo Pix de qualquer banco. Em poucos segundos tem que aparecer
   **"Pagamento confirmado! Já liberou na tua conta 🎉"** e as 600 moedas
   caírem.
3. Se confirmar sozinho, está tudo certo: pode divulgar.
   Se não confirmar, confira se o `MP_ACCESS_TOKEN` foi colado certo
   (sem espaços) e se você fez **Redeploy** depois de colar.

## 7. Ler o feedback dos jogadores (só você)

No menu do jogo tem o botão **💬 Feedback**: o jogador avalia com
estrelas e/ou escreve dica, sugestão ou problema (logado vai com o
apelido dele; sem conta também pode). Fica tudo salvo no banco.
Pra você ler, precisa de uma **chave do dono**:

1. No projeto da Vercel: **Settings → Environment Variables**.
2. Adicione uma variável:
   - **Key (nome):** `OWNER_KEY`
   - **Value (valor):** uma senha longa inventada por você
     (ex.: uma frase com números que só você sabe).
3. Marque **Production** (e Preview, se aparecer), toque em **Save**
   e faça **Redeploy** (Deployments → ⋯ → Redeploy).

Pra consultar, abra no navegador do celular (troque pelo seu link
e pela sua chave):

```
https://torre-maluca-two.vercel.app/api/feedback?key=SUA_CHAVE
```

Abre uma tela bonita no estilo do jogo, com a média das estrelas,
o total e a lista dos feedbacks mais recentes (apelido, estrelas,
texto, fase e data). Sem a chave, ninguém vê nada.

🔒 Trate esse link como senha: não divulgue, não mande pra ninguém.
Se aparecer "falta OWNER_KEY", a variável não foi salva ou faltou o
Redeploy. Se aparecer "Chave do dono errada", confira a chave digitada.

## 8. Baixar o jogo como app no celular

O jogador abre o link do jogo e toca em **📲 Baixar o app** no menu:

- **Android (Chrome):** aparece a janela de instalação; confirma e o
  Torre Maluca entra na tela inicial, igual a um app da loja.
- **iPhone (Safari):** o botão ensina o caminho — **Compartilhar →
  Adicionar à Tela de Início**.

Instalado, o jogo abre em tela cheia, com ícone próprio, e dá pra
jogar sem internet. Conta, loja, Pix e feedback continuam precisando
de conexão (sem internet, o jogo avisa com um recado).

---

Preços do jogo: **Premium R$ 15,00/mês** (25 vidas, moedas em 1,5x,
reviver grátis 1x por partida, guia no Hard, 10 itens exclusivos),
moedas **600/R$ 4,90**, **1.800/R$ 9,90**, **5.000/R$ 13,99**.
Vidas: recarrega **1 a cada 120 minutos** (2 horas; relógio contando no menu)
e encher as vidas na hora custa **200 moedas** na loja.
