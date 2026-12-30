'use strict';
const crypto = require('crypto');
const db = require('./db');
const auth = require('./auth');
const mp = require('./mercadopago');
const { PRODUCTS } = require('./catalog');
const { POWERUPS, VISUALS } = require('./shop');
const S = require('./state');

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}
function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}
async function requirePlayer(req, res) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const playerId = await auth.verifyToken(token);
  if (!playerId) { send(res, 401, { error: 'Entre na sua conta para continuar.' }); return null; }
  const player = await db.getPlayerById(playerId);
  if (!player) { send(res, 401, { error: 'Conta não encontrada. Entre de novo.' }); return null; }
  return player;
}

/** Jogador logado, se houver token válido; senão null (sem bloquear). */
async function optionalPlayer(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const playerId = await auth.verifyToken(token);
  if (!playerId) return null;
  return db.getPlayerById(playerId);
}
/** IP só como hash (anti-spam), nunca guardado/exposto em claro. */
function clientIpHash(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = fwd || (req.socket && req.socket.remoteAddress) || '';
  if (!ip) return null;
  return crypto.createHash('sha256').update('torre-maluca-feedback:' + ip).digest('hex');
}

/* Contador de visitas: dia no fuso do dono (America/Boa_Vista), pra
   "hoje" bater com o dia dele, e teto de sessões por dispositivo/dia. */
const VISIT_DAILY_CAP = 20;
function visitDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Boa_Vista',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/* ================= recuperação de senha =================
   Código simples e sequencial (TORRE01, TORRE02...), como o Flávio pediu.
   Como ele é previsível, a proteção é a trava contra chute: erro conta
   por conta E por IP, e o bloqueio cresce a cada erro depois do limite
   (15 min, 30 min, 1 h... até 24 h na conta). Quem sabe a senha entra
   normal e gera código novo, o que limpa a trava da conta — o jogador
   legítimo nunca fica preso pra sempre. Erro é sempre genérico: não
   revela se o apelido existe (a trava é por apelido hasheado, exista
   a conta ou não, e apelido inexistente confere contra um hash falso). */
const RECOVERY_ACCOUNT_MAX_FAILS = 5;
const RECOVERY_IP_MAX_FAILS = 15;
const RECOVERY_DECAY_MS = 24 * 60 * 60 * 1000; // erro velho (>24 h) zera a contagem
let dummyRecoveryHash = null;
function recoveryGuardKeys(req, nickname) {
  const acct = 'acct:' + crypto.createHash('sha256')
    .update('torre-maluca-recovery:' + String(nickname || '').trim().toLowerCase())
    .digest('hex');
  const ipHash = clientIpHash(req);
  return { acct, ip: ipHash ? 'ip:' + ipHash : null };
}
function freshGuard(guard, now) {
  if (!guard) return { fails: 0, lockedUntil: null, lastFailAt: null };
  const locked = guard.lockedUntil && guard.lockedUntil > now;
  if (!locked && guard.lastFailAt && now - guard.lastFailAt > RECOVERY_DECAY_MS) {
    return { fails: 0, lockedUntil: null, lastFailAt: null };
  }
  return guard;
}
async function recoveryLockRemainingMs(keys, now) {
  let remaining = 0;
  for (const key of [keys.acct, keys.ip]) {
    if (!key) continue;
    const guard = freshGuard(await db.getRecoveryGuard(key), now);
    if (guard.lockedUntil && guard.lockedUntil > now) {
      remaining = Math.max(remaining, guard.lockedUntil - now);
    }
  }
  return remaining;
}
async function recordRecoveryFailure(key, maxFails, baseLockMs, capLockMs, now) {
  if (!key) return 0;
  const guard = freshGuard(await db.getRecoveryGuard(key), now);
  guard.fails += 1;
  guard.lastFailAt = now;
  if (guard.fails >= maxFails) {
    const lockMs = Math.min(capLockMs,
      baseLockMs * 2 ** (guard.fails - maxFails));
    guard.lockedUntil = now + lockMs;
  }
  await db.saveRecoveryGuard(key, guard);
  return guard.lockedUntil && guard.lockedUntil > now
    ? guard.lockedUntil - now : 0;
}
function recoveryLockedResponse(res, remainingMs) {
  const minutes = Math.max(1, Math.ceil(remainingMs / 60000));
  const wait = minutes >= 60
    ? `${Math.ceil(minutes / 60)} h` : `${minutes} min`;
  return send(res, 429, {
    error: `Muitas tentativas erradas. Espera ${wait} e tenta de novo.`,
  });
}
/** Emite o próximo código da sequência e grava só o hash dele. */
async function issueRecoveryCode(playerId) {
  const code = auth.formatRecoveryCode(await db.nextRecoverySeq());
  await db.setPlayerRecovery(playerId, auth.hashRecoveryCode(code));
  return code;
}
/** Conta antiga sem código ganha o dela ao logar (mostra uma vez só). */
async function ensureRecoveryCode(player) {
  if (player.recoveryHash) return null;
  const code = auth.formatRecoveryCode(await db.nextRecoverySeq());
  const saved = await db.setPlayerRecoveryIfMissing(
    player.id, auth.hashRecoveryCode(code));
  return saved ? code : null;
}
/**
 * Leitura dos feedbacks é só do dono: chave definida na variável de
 * ambiente OWNER_KEY da hospedagem (nunca no código). Aceita o cabeçalho
 * x-owner-key ou ?key= (pra abrir fácil no navegador do celular).
 */
function ownerKeyOk(req, url) {
  const expected = process.env.OWNER_KEY || '';
  if (!expected) return null; // não configurada
  const given = String(req.headers['x-owner-key'] || url.searchParams.get('key') || '');
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * A tela do dono: abrindo o link de leitura no navegador, ele vê uma
 * página bonita no estilo do jogo — não JSON cru. Pedido que não é de
 * navegador (Accept application/json ou ?format=json) continua JSON.
 */
function wantsHtml(req, url) {
  const format = url.searchParams.get('format');
  if (format === 'json') return false;
  if (format === 'html') return true;
  return String(req.headers.accept || '').includes('text/html');
}
function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; " +
    'font-src https://fonts.gstatic.com; base-uri \'none\'; form-action \'none\'');
  res.end(html);
}
/** Escapa texto de jogador antes de ir pra página (sem XSS). */
function escHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function starsHtml(rating) {
  if (rating == null) return '<span class="sem-estrela">sem estrelas</span>';
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return `<span class="estrelas" aria-label="${rating} de 5 estrelas">` +
    '★'.repeat(full) + '<span class="vazia">' + '☆'.repeat(5 - full) + '</span></span>';
}
function feedbackDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Boa_Vista',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(d).replace(',', ' ·');
}
function feedbackPageShell(title, inner) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escHtml(title)} · Torre Maluca</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&amp;family=Nunito:wght@700;800;900&amp;display=swap" rel="stylesheet">
<style>
  :root{ --ink:#17203d; --paper:#fff8ec; --yellow:#ffc531; --orange:#ff7a1a;
    --pink:#ff4d7e; --teal:#12c2a0; --muted:#5a6484;
    --card-line:rgba(23,32,61,.22); }
  *{ box-sizing:border-box; }
  body{ margin:0; min-height:100vh; padding:28px 14px 44px;
    font-family:'Nunito',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
    font-weight:800; color:var(--ink);
    background:
      radial-gradient(2px 2px at 12% 18%, rgba(255,246,227,.9) 50%, transparent 51%),
      radial-gradient(2px 2px at 82% 10%, rgba(255,246,227,.7) 50%, transparent 51%),
      radial-gradient(1.5px 1.5px at 64% 26%, rgba(255,246,227,.8) 50%, transparent 51%),
      radial-gradient(1.5px 1.5px at 30% 8%, rgba(255,246,227,.6) 50%, transparent 51%),
      radial-gradient(2px 2px at 92% 34%, rgba(255,246,227,.55) 50%, transparent 51%),
      linear-gradient(180deg,#1b2350 0%,#141a3d 55%,#0f1430 100%); }
  .painel{ max-width:560px; margin:0 auto; background:rgba(255,248,236,.97);
    border:3px solid rgba(23,32,61,.9); border-radius:28px;
    box-shadow:0 8px 0 rgba(23,32,61,.9), 0 30px 50px rgba(0,0,0,.45);
    padding:22px 18px 26px; animation:panel-in .32s cubic-bezier(.2,1.4,.4,1); }
  @keyframes panel-in{ from{ transform:translateY(36px) scale(.97); opacity:.4; }
    to{ transform:none; opacity:1; } }
  h1.logo{ text-align:center; font-family:'Fredoka',sans-serif; font-weight:700;
    font-size:34px; letter-spacing:.5px; margin:2px 0 0; color:var(--ink); }
  h1.logo span{ color:var(--orange); display:inline-block; transform:rotate(-2deg); }
  .subtitulo{ text-align:center; font-family:'Fredoka',sans-serif; font-weight:600;
    font-size:19px; margin:4px 0 0; }
  .resumo{ display:flex; gap:10px; margin:18px 0 4px; }
  .resumo .caixa{ flex:1; text-align:center; background:#fff;
    border:2.5px solid var(--card-line); border-radius:18px; padding:12px 6px 10px; }
  .resumo .numero{ font-family:'Fredoka',sans-serif; font-weight:700; font-size:30px;
    line-height:1.1; }
  .resumo .rotulo{ color:var(--muted); font-size:12.5px; font-weight:900;
    text-transform:uppercase; letter-spacing:.6px; }
  .estrelas{ color:var(--yellow); font-size:20px; letter-spacing:2px;
    text-shadow:0 1px 0 #c47f00; white-space:nowrap; }
  .estrelas .vazia{ color:#d8d2c2; text-shadow:none; }
  .resumo .estrelas{ font-size:24px; }
  .sem-estrela{ color:var(--muted); font-size:13px; font-weight:900; }
  .item{ background:#fff; border:2.5px solid var(--card-line); border-radius:18px;
    padding:13px 15px 11px; margin:12px 0 0; }
  .item .topo{ display:flex; align-items:center; justify-content:space-between;
    gap:10px; flex-wrap:wrap; }
  .apelido{ font-family:'Fredoka',sans-serif; font-weight:700; font-size:17px;
    overflow-wrap:anywhere; }
  .mensagem{ margin:7px 0 0; font-size:15.5px; line-height:1.45;
    overflow-wrap:anywhere; white-space:pre-wrap; }
  .mensagem.vazia{ color:var(--muted); font-style:italic; }
  .meta{ display:flex; gap:7px; flex-wrap:wrap; margin:10px 0 0; }
  .selo{ font-size:12px; font-weight:900; padding:3px 10px; border-radius:999px;
    border:2px solid var(--card-line); color:var(--muted); background:var(--paper); }
  .selo.fase{ color:#07332a; background:var(--teal); border-color:#0a8a71; }
  .vazio{ text-align:center; color:var(--muted); margin:22px 6px 8px;
    font-size:15.5px; line-height:1.5; }
  .icone{ width:74px; height:74px; margin:14px auto 4px; border-radius:50%;
    background:var(--yellow); border:3px solid rgba(23,32,61,.9);
    box-shadow:0 5px 0 rgba(23,32,61,.9); display:flex; align-items:center;
    justify-content:center; font-size:34px; animation:quica 1.6s ease-in-out infinite; }
  @keyframes quica{ 0%,100%{ transform:translateY(0); } 50%{ transform:translateY(-6px); } }
  .erro-texto{ text-align:center; color:var(--muted); margin:10px 8px 6px;
    font-size:15.5px; line-height:1.55; }
  .rodape{ text-align:center; color:rgba(255,246,227,.75); font-size:12.5px;
    font-weight:900; margin:18px 0 0; }
</style>
</head>
<body>
<main class="painel">
${inner}
</main>
<p class="rodape">Torre Maluca · só o dono vê esta tela 🔒</p>
</body>
</html>`;
}
function feedbackErrorPage(message) {
  return feedbackPageShell('Feedback dos jogadores', `
  <h1 class="logo">TORRE <span>MALUCA</span></h1>
  <div class="icone" aria-hidden="true">🔒</div>
  <p class="subtitulo">Feedback dos jogadores</p>
  <p class="erro-texto">${escHtml(message)}</p>`);
}
function feedbackListPage(feedback, averageRating) {
  const media = averageRating == null ? '—'
    : averageRating.toFixed(1).replace('.', ',');
  const itens = feedback.map(f => `
  <article class="item">
    <div class="topo">
      <span class="apelido">${escHtml(f.nickname || 'Anônimo')}</span>
      ${starsHtml(f.rating)}
    </div>
    ${f.message
      ? `<p class="mensagem">${escHtml(f.message)}</p>`
      : '<p class="mensagem vazia">Sem mensagem, só a avaliação.</p>'}
    <div class="meta">
      ${f.phase != null ? `<span class="selo fase">Fase ${escHtml(f.phase)}</span>` : ''}
      ${feedbackDate(f.createdAt) ? `<span class="selo">${escHtml(feedbackDate(f.createdAt))}</span>` : ''}
    </div>
  </article>`).join('');
  return feedbackPageShell('Feedback dos jogadores', `
  <h1 class="logo">TORRE <span>MALUCA</span></h1>
  <p class="subtitulo">💬 Feedback dos jogadores</p>
  <div class="resumo">
    <div class="caixa">
      <div class="numero">${media}</div>
      ${starsHtml(averageRating)}
      <div class="rotulo">média das estrelas</div>
    </div>
    <div class="caixa">
      <div class="numero">${feedback.length}</div>
      <div class="rotulo">${feedback.length === 1 ? 'feedback' : 'feedbacks'}</div>
    </div>
  </div>
  ${feedback.length ? itens
    : '<p class="vazio">Ainda não chegou nenhum feedback.<br>Quando os jogadores avaliarem pelo botão no menu, aparece aqui. 🙂</p>'}`);
}

/**
 * Confirma um pedido se houver pagamento aprovado com valor exato.
 * Idempotente: a troca pending→confirmed acontece uma única vez;
 * só quem vence credita o produto.
 */
async function confirmOrderIfPaid(order, payment) {
  if (!order || order.status !== 'pending' || !payment) return false;
  if (payment.status !== 'approved') return false;
  if (String(payment.external_reference || '') !== order.id) return false;
  if (Math.abs(Number(payment.transaction_amount) - order.amount) > 0.009) return false;
  const won = await db.confirmOrderOnce(order.id, payment.id);
  if (!won) return false;
  const player = await db.getPlayerById(order.playerId);
  if (player) {
    S.grantProduct(player.state, order.productId);
    await db.savePlayerState(player.id, player.state);
  }
  return true;
}

/**
 * Verificação ativa: busca os pagamentos do pedido na API.
 * Retorna { order, payment } — payment é o pagamento mais recente
 * (para a tela saber se o Pix expirou/foi recusado/cancelado).
 */
async function checkOrder(order) {
  if (!order || order.status !== 'pending' || !mp.configured()) {
    return { order, payment: null };
  }
  try {
    const payments = await mp.searchPaymentsByReference(order.id);
    for (const payment of payments) {
      if (await confirmOrderIfPaid(order, payment)) {
        return { order: await db.getOrder(order.id), payment };
      }
    }
    return { order, payment: payments[0] || null };
  } catch (e) {
    console.error('checkOrder falhou:', e.message);
    return { order, payment: null };
  }
}

const routes = {
  'POST /api/register': async (req, res) => {
    const { nickname, password } = await readBody(req);
    const name = String(nickname || '').trim();
    if (name.length < 3 || name.length > 20) {
      return send(res, 400, { error: 'Apelido precisa ter de 3 a 20 letras.' });
    }
    if (String(password || '').length < 4) {
      return send(res, 400, { error: 'Senha precisa ter pelo menos 4 caracteres.' });
    }
    if (await db.getPlayerByNickname(name)) {
      return send(res, 409, { error: 'Esse apelido já existe. Entre com sua senha ou escolha outro.' });
    }
    // Código de recuperação da conta nova: próximo da sequência
    // (TORRE01, TORRE02...). Só o hash fica guardado; o código puro
    // vai nesta resposta pra tela mostrar uma vez e o jogador guardar.
    const recoveryCode = auth.formatRecoveryCode(await db.nextRecoverySeq());
    const player = {
      id: crypto.randomUUID(), nickname: name,
      passHash: auth.hashPassword(String(password)),
      recoveryHash: auth.hashRecoveryCode(recoveryCode),
      state: S.defaultState(),
    };
    await db.createPlayer(player);
    send(res, 201, {
      token: await auth.signToken(player.id), nickname: name,
      state: S.publicState(player.state), recoveryCode,
    });
  },

  'POST /api/login': async (req, res) => {
    const { nickname, password } = await readBody(req);
    const player = await db.getPlayerByNickname(String(nickname || '').trim());
    if (!player || !auth.verifyPassword(String(password || ''), player.passHash)) {
      return send(res, 401, { error: 'Apelido ou senha errados.' });
    }
    // Conta antiga, de antes do código existir: ganha o dela agora e
    // a tela mostra uma vez pra guardar.
    const recoveryCode = await ensureRecoveryCode(player);
    send(res, 200, {
      token: await auth.signToken(player.id), nickname: player.nickname,
      state: S.publicState(player.state),
      ...(recoveryCode ? { recoveryCode } : {}),
    });
  },

  // Esqueceu a senha: apelido + código de recuperação + senha nova.
  // Acertou: troca a senha, já entra e recebe código novo (o usado
  // não serve de novo). Errou: erro genérico e conta na trava.
  'POST /api/recover': async (req, res) => {
    const { nickname, code, password } = await readBody(req);
    const name = String(nickname || '').trim();
    if (String(password || '').length < 4) {
      return send(res, 400, { error: 'Senha nova precisa ter pelo menos 4 caracteres.' });
    }
    const now = Date.now();
    const keys = recoveryGuardKeys(req, name);
    const lockedMs = await recoveryLockRemainingMs(keys, now);
    if (lockedMs > 0) return recoveryLockedResponse(res, lockedMs);

    const player = name ? await db.getPlayerByNickname(name) : null;
    if (!dummyRecoveryHash) dummyRecoveryHash = auth.hashRecoveryCode('TORRE00');
    const ok = auth.verifyRecoveryCode(
      code, (player && player.recoveryHash) || dummyRecoveryHash);
    if (!player || !player.recoveryHash || !ok) {
      const acctLock = await recordRecoveryFailure(keys.acct,
        RECOVERY_ACCOUNT_MAX_FAILS, 15 * 60 * 1000, 24 * 60 * 60 * 1000, now);
      const ipLock = await recordRecoveryFailure(keys.ip,
        RECOVERY_IP_MAX_FAILS, 30 * 60 * 1000, 6 * 60 * 60 * 1000, now);
      const lockMs = Math.max(acctLock, ipLock);
      if (lockMs > 0) return recoveryLockedResponse(res, lockMs);
      return send(res, 401, { error: 'Apelido ou código errados.' });
    }

    const recoveryCode = auth.formatRecoveryCode(await db.nextRecoverySeq());
    const swapped = await db.replacePasswordIfRecoveryMatches(
      player.id, player.recoveryHash,
      auth.hashPassword(String(password)),
      auth.hashRecoveryCode(recoveryCode));
    if (!swapped) { // código já usado em outra tentativa ao mesmo tempo
      return send(res, 401, { error: 'Apelido ou código errados.' });
    }
    await db.clearRecoveryGuard(keys.acct);
    if (keys.ip) await db.clearRecoveryGuard(keys.ip);
    send(res, 200, {
      token: await auth.signToken(player.id), nickname: player.nickname,
      state: S.publicState(player.state), recoveryCode,
    });
  },

  // Logado gera código novo (perdeu o antigo): segue a sequência,
  // o antigo para de valer e a trava da conta é limpa.
  'POST /api/recovery/new': async (req, res) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    const recoveryCode = await issueRecoveryCode(player.id);
    const keys = recoveryGuardKeys(req, player.nickname);
    await db.clearRecoveryGuard(keys.acct);
    send(res, 200, { recoveryCode });
  },

  // App aberto já logado (conta antiga): se ainda não tem código,
  // emite e devolve pra mostrar uma vez; se já tem, não devolve nada.
  'POST /api/recovery/ensure': async (req, res) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    const recoveryCode = await ensureRecoveryCode(player);
    send(res, 200, {
      hasRecoveryCode: true,
      ...(recoveryCode ? { recoveryCode } : {}),
    });
  },

  'GET /api/me': async (req, res) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    send(res, 200, {
      nickname: player.nickname, state: S.publicState(player.state),
      hasRecoveryCode: !!player.recoveryHash,
    });
  },

  'POST /api/sync': async (req, res) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    const body = await readBody(req);
    S.refreshLives(player.state);
    S.mergeProgress(player.state, body.progress);
    let credited = 0;
    if (body.coinsEarned) credited = S.creditGameplayCoins(player.state, body.coinsEarned);
    if (body.useLife) {
      if (player.state.lives > 0) {
        player.state.lives -= 1;
        if (player.state.lives === S.maxLives(player.state) - 1) {
          player.state.livesUpdatedAt = Date.now();
        }
      }
    }
    if (body.usePowerup) {
      const id = String(body.usePowerup);
      if ((player.state.inventory[id] || 0) > 0) player.state.inventory[id] -= 1;
    }
    await db.savePlayerState(player.id, player.state);
    send(res, 200, { state: S.publicState(player.state), credited });
  },

  'POST /api/chest': async (req, res) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    const today = new Date().toISOString().slice(0, 10);
    if (player.state.lastChestDay === today) {
      return send(res, 409, { error: 'Baú grátis já aberto hoje. Volta amanhã!' });
    }
    player.state.lastChestDay = today;
    let coins = 50 + Math.floor(Math.random() * 61); // 50–110
    if (S.isPremium(player.state)) coins = Math.round(coins * 1.5);
    player.state.coins += coins;
    await db.savePlayerState(player.id, player.state);
    send(res, 200, { coins, state: S.publicState(player.state) });
  },

  'POST /api/buy-with-coins': async (req, res) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    const { itemId } = await readBody(req);
    const powerup = POWERUPS.find(p => p.id === itemId);
    const visual = VISUALS.find(v => v.id === itemId);
    const item = powerup || visual;
    if (!item) return send(res, 404, { error: 'Item não encontrado.' });
    if (item.premiumOnly && !S.isPremium(player.state)) {
      return send(res, 403, { error: 'Item exclusivo do Premium.' });
    }
    if (visual && player.state.ownedVisuals.includes(visual.id)) {
      player.state.equipped[visual.slot] = visual.id;
      await db.savePlayerState(player.id, player.state);
      return send(res, 200, { state: S.publicState(player.state), equipped: true });
    }
    if (player.state.coins < item.price) {
      return send(res, 402, { error: 'Moedas insuficientes.' });
    }
    player.state.coins -= item.price;
    if (powerup) {
      player.state.inventory[powerup.id] = (player.state.inventory[powerup.id] || 0) + 1;
      if (powerup.id === 'refill') {
        player.state.lives = S.maxLives(player.state);
        player.state.livesUpdatedAt = Date.now();
      }
    } else {
      player.state.ownedVisuals.push(visual.id);
      player.state.equipped[visual.slot] = visual.id;
    }
    await db.savePlayerState(player.id, player.state);
    send(res, 200, { state: S.publicState(player.state) });
  },

  'GET /api/shop': async (req, res) => {
    send(res, 200, {
      products: Object.values(PRODUCTS),
      powerups: POWERUPS, visuals: VISUALS,
      paymentAutomatic: mp.configured(),
    });
  },

  'GET /api/ranking': async (req, res) => {
    const players = await db.listPlayers();
    const ranking = players.map(p => ({
      nickname: p.nickname,
      phase: p.state.unlockedPhase || 1,
      stars: Object.values(p.state.stars || {}).reduce((a, b) => a + b, 0),
      best: S.bestOverall(p.state.best), // maior recorde, qualquer dificuldade
    })).sort((a, b) => b.phase - a.phase || b.stars - a.stars || b.best - a.best)
      .slice(0, 20);
    send(res, 200, { ranking });
  },

  'POST /api/orders': async (req, res) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    const { productId, method, email, replacesOrderId } = await readBody(req);
    const product = PRODUCTS[productId];
    if (!product) return send(res, 404, { error: 'Produto não encontrado.' });
    if (!mp.configured()) {
      // Sem MP_ACCESS_TOKEN na hospedagem: erro claro + link reserva.
      return send(res, 503, {
        error: 'Pagamento automático ainda não configurado (falta MP_ACCESS_TOKEN na hospedagem).',
        fallbackLink: product.fallbackLink,
      });
    }
    // Trocando de forma de pagar / gerando Pix novo: confere o pedido antigo
    // antes (se já pagou, não gera cobrança nova) e cancela o Pix pendente
    // dele, pra ninguém pagar duas vezes.
    let replacedCancelled = null;
    if (replacesOrderId) {
      const old = await db.getOrder(String(replacesOrderId));
      if (old && old.playerId === player.id && old.status === 'pending') {
        const checked = await checkOrder(old);
        if (checked.order.status === 'confirmed') {
          const fresh = await db.getPlayerById(player.id);
          return send(res, 200, {
            alreadyConfirmed: true, orderId: old.id,
            state: S.publicState(fresh.state),
          });
        }
        if (old.paymentId) {
          try {
            await mp.cancelPayment(old.paymentId);
            replacedCancelled = true;
          } catch (e) {
            console.error('cancelPayment falhou:', e.status, e.message);
            replacedCancelled = false;
          }
        }
      }
    }
    const orderId = `tm-${crypto.randomUUID()}`;

    if (method === 'card') {
      // Alternativa secundária: cartão pela página do Mercado Pago.
      let preference;
      try {
        preference = await mp.createPreference({
          orderId, title: product.title, amount: product.price, baseUrl: baseUrl(req),
        });
      } catch (e) {
        console.error('createPreference falhou:', e.status, e.message);
        return send(res, 502, {
          error: 'Não consegui abrir o pagamento agora. Tenta de novo em instantes.',
          fallbackLink: product.fallbackLink,
        });
      }
      await db.createOrder({
        id: orderId, playerId: player.id, productId: product.id,
        amount: product.price, preferenceId: preference.preferenceId,
      });
      return send(res, 201, {
        orderId, method: 'card', initPoint: preference.initPoint,
        automatic: true, replacedCancelled,
      });
    }

    // Caminho principal: Pix direto, QR + copia e cola na tela do jogo,
    // pagável de qualquer banco, sem entrar no Mercado Pago.
    // A API exige payer.email: primeiro tentamos um e-mail genérico do
    // próprio jogo (jogador não digita nada); se o Mercado Pago recusar,
    // pedimos o e-mail do jogador e ele tenta de novo.
    const givenEmail = String(email || '').trim().toLowerCase();
    if (givenEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(givenEmail)) {
      return send(res, 400, {
        error: 'Esse e-mail parece inválido. Confere e tenta de novo.',
        needEmail: true,
      });
    }
    const payerEmail = givenEmail || `pix.${orderId.slice(3, 15)}@example.com`;
    let pix;
    try {
      pix = await mp.createPixPayment({
        orderId, title: product.title, amount: product.price,
        baseUrl: baseUrl(req), payerEmail, payerName: player.nickname,
        expiresInMinutes: 30,
      });
    } catch (e) {
      console.error('createPixPayment falhou:', e.status, e.message,
        JSON.stringify(e.body || {}).slice(0, 500));
      if (mp.isPayerEmailError(e)) {
        return send(res, 422, {
          error: givenEmail
            ? 'O Mercado Pago recusou esse e-mail. Tenta outro e-mail pra gerar o Pix.'
            : 'Pra gerar o Pix, o Mercado Pago pede um e-mail. Digita o teu aqui:',
          needEmail: true,
        });
      }
      return send(res, 502, {
        error: 'Não consegui gerar o Pix agora. Tenta de novo em instantes.',
        fallbackLink: product.fallbackLink,
      });
    }
    await db.createOrder({
      id: orderId, playerId: player.id, productId: product.id,
      amount: product.price, paymentId: pix.paymentId,
    });
    send(res, 201, {
      orderId, method: 'pix', automatic: true, replacedCancelled,
      pix: {
        paymentId: pix.paymentId, qrCode: pix.qrCode,
        qrCodeBase64: pix.qrCodeBase64, expiresAt: pix.expiresAt,
      },
    });
  },

  'GET /api/orders/check': async (req, res, url) => {
    const player = await requirePlayer(req, res);
    if (!player) return;
    const orderId = url.searchParams.get('id') || '';
    const found = await db.getOrder(orderId);
    if (!found || found.playerId !== player.id) {
      return send(res, 404, { error: 'Pedido não encontrado.' });
    }
    const { order, payment } = await checkOrder(found);
    const fresh = await db.getPlayerById(player.id);
    send(res, 200, {
      status: order.status,
      paymentStatus: payment ? payment.status : null,
      paymentStatusDetail: payment ? (payment.status_detail || null) : null,
      state: S.publicState(fresh.state),
    });
  },

  // Webhook do Mercado Pago: o aviso traz só o id; sempre confirmamos na API.
  'POST /api/webhook': async (req, res, url) => {
    const body = await readBody(req);
    const type = body.type || url.searchParams.get('type') || '';
    const paymentId = (body.data && body.data.id) || url.searchParams.get('data.id') || '';
    // Responde 200 rápido; processa sem travar a resposta do Mercado Pago.
    send(res, 200, { ok: true });
    if (type !== 'payment' || !paymentId || !mp.configured()) return;
    try {
      const payment = await mp.getPayment(paymentId);
      const order = await db.getOrder(String(payment.external_reference || ''));
      await confirmOrderIfPaid(order, payment);
    } catch (e) {
      console.error('webhook falhou:', e.message);
    }
  },

  // Feedback dos jogadores: estrelas (1–5, opcional) e/ou texto livre.
  // Logado vai com o apelido da conta; sem conta também pode (anônimo),
  // pra não perder nenhuma dica. Anti-spam: no máximo 5 por hora do
  // mesmo jogador/aparelho.
  'POST /api/feedback': async (req, res) => {
    const body = await readBody(req);
    let rating = null;
    if (body.rating != null && body.rating !== '') {
      rating = Number(body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return send(res, 400, { error: 'Avaliação precisa ser de 1 a 5 estrelas.' });
      }
    }
    const message = String(body.message || '').trim();
    if (message.length > 1000) {
      return send(res, 400, { error: 'Mensagem muito longa (máximo 1000 letras). Resume um pouquinho 🙂' });
    }
    if (!rating && !message) {
      return send(res, 400, { error: 'Escolhe uma estrela ou escreve alguma coisa 🙂' });
    }
    let phase = Number(body.phase);
    phase = Number.isInteger(phase) && phase >= 1 && phase <= 25 ? phase : null;
    const player = await optionalPlayer(req);
    const ipHash = clientIpHash(req);
    const recent = await db.countRecentFeedback({
      playerId: player ? player.id : null, ipHash, windowMs: 60 * 60 * 1000,
    });
    if (recent >= 5) {
      return send(res, 429, {
        error: 'Calma aí 😅 Já recebemos vários feedbacks teus agora há pouco. Tenta de novo mais tarde!',
      });
    }
    const fb = await db.createFeedback({
      id: `fb-${crypto.randomUUID()}`,
      playerId: player ? player.id : null,
      nickname: player ? player.nickname : 'Anônimo',
      rating, message, phase, ipHash,
    });
    send(res, 201, { ok: true, id: fb.id });
  },

  // Só o dono lê os feedbacks (OWNER_KEY na hospedagem). Nunca público.
  // No navegador, página bonita no estilo do jogo; fora dele, JSON.
  'GET /api/feedback': async (req, res, url) => {
    const html = wantsHtml(req, url);
    const ok = ownerKeyOk(req, url);
    if (ok === null) {
      const error = 'Leitura de feedback ainda não configurada (falta OWNER_KEY na hospedagem).';
      return html ? sendHtml(res, 503, feedbackErrorPage(error))
        : send(res, 503, { error });
    }
    if (!ok) {
      const error = 'Chave do dono errada ou faltando. Confere o link e tenta de novo. 🔑';
      return html ? sendHtml(res, 401, feedbackErrorPage(error))
        : send(res, 401, { error: 'Chave do dono errada ou faltando.' });
    }
    const rawLimit = url.searchParams.get('limit');
    let limit = rawLimit == null ? 100 : Number(rawLimit);
    limit = Number.isInteger(limit) ? Math.min(200, Math.max(1, limit)) : 100;
    const feedback = await db.listFeedback(limit);
    const rated = feedback.filter(f => f.rating != null);
    const averageRating = rated.length
      ? Math.round((rated.reduce((a, f) => a + f.rating, 0) / rated.length) * 10) / 10
      : null;
    if (html) return sendHtml(res, 200, feedbackListPage(feedback, averageRating));
    send(res, 200, { count: feedback.length, averageRating, feedback });
  },

  // Contador de visitas (bastidor, invisível pro jogador): o cliente
  // manda 1x por sessão um id aleatório do dispositivo; aqui só fica
  // o hash dele + o dia, sem IP e sem dado pessoal. Teto por
  // dispositivo/dia pra recarregar sem parar não inflar o número.
  'POST /api/visit': async (req, res) => {
    const { deviceId } = await readBody(req);
    const id = String(deviceId || '');
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(id)) {
      return send(res, 400, { error: 'Visita inválida.' });
    }
    const deviceHash = crypto.createHash('sha256')
      .update('torre-maluca-visit:' + id).digest('hex');
    const day = visitDay();
    const counted = await db.recordVisit(deviceHash, day, VISIT_DAILY_CAP);
    const stats = await db.getVisitStats(day);
    send(res, 200, { ok: true, counted, dia: day, ...stats });
  },

  // Leitura pública dos totais (pro monitoramento do dono consultar):
  // só números, nenhum id/hash de dispositivo sai daqui.
  'GET /api/visits': async (req, res) => {
    const day = visitDay();
    const stats = await db.getVisitStats(day);
    send(res, 200, { dia: day, ...stats });
  },

  'GET /api/health': async (req, res) => {
    send(res, 200, {
      ok: true,
      database: db.usingPostgres ? 'postgres' : 'arquivo-local (só para teste)',
      paymentAutomatic: mp.configured(),
    });
  },
};

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const key = `${req.method} ${url.pathname}`;
  const route = routes[key];
  if (!route) return send(res, 404, { error: 'Rota não encontrada.' });
  try {
    await route(req, res, url);
  } catch (e) {
    console.error(key, e);
    if (!res.writableEnded) {
      send(res, 500, { error: 'Erro interno. Tenta de novo em instantes.' });
    }
  }
}

module.exports = { handler, confirmOrderIfPaid, checkOrder };
