'use strict';
/* Testes locais (sem pagamento real): node smoke.js */
process.env.PORT = '3199';
delete process.env.MP_ACCESS_TOKEN;
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
delete process.env.OWNER_KEY;
const fs = require('fs');
const path = require('path');
const dataFile = path.join(__dirname, 'data.json');
if (fs.existsSync(dataFile)) fs.unlinkSync(dataFile);

const assert = require('assert');
const db = require('./db');
const { confirmOrderIfPaid } = require('./handler');
const { PRODUCTS } = require('./catalog');

(async () => {
  const app = require('./server.js');
  app.listen(3199);
  await new Promise(r => setTimeout(r, 400));
  const base = 'http://localhost:3199';
  const j = async (pathName, options = {}) => {
    const res = await fetch(base + pathName, {
      ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  // página do jogo abre
  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  const pageText = await page.text();
  assert.match(pageText, /TORRE/);
  // partida sem etiqueta de dificuldade (bolinhas + nome do bloco pendurado)
  assert.doesNotMatch(pageText, /etiqueta de dificuldade|diffDots/);
  // economia: meta garante 40 moedas + 10 por estrela; perder não dá consolação
  assert.match(pageText, /let bonus = 40 \+ 10 \* stars/);
  assert.doesNotMatch(pageText, /60 \+ 25 \* \(run\.phase\.n - 1\)|consolation/);
  // recorde separado por fase+dificuldade (menu lê a dificuldade selecionada,
  // partida grava na dificuldade jogada; formato antigo migra pro Fácil)
  assert.match(pageText, /recorde \$\{bestFor\(ph\.n, state\.difficulty\)\} andares/);
  assert.match(pageText, /recordBest\(run\.phase\.n, run\.diffKey, floors\)/);
  assert.doesNotMatch(pageText, /state\.best\[run\.phase\.n\] = Math\.max/);
  // trilha sonora por fase: 25 estilos, começa na partida, para no fim/sair,
  // botão de som manda nela (mute silencia mantendo a fase pra retomar)
  assert.equal((pageText.match(/\['(martelada|violãozinho|flauta|sinos|tambor|synth|oud|bolhas|caixinha|valsa|folk|pad|sanfona|cristais|piano|koto|tambores|eco|robô|lava|lua|galáxia|caos)/g) || []).length >= 25, true);
  assert.match(pageText, /const PHASE_MUSIC = \[/);
  assert.match(pageText, /startMusic\(phase\.n\)/);
  assert.match(pageText, /function finishRun\(won, stars, bonus\) \{\n  run\.over = true;\n  run\.lightningFlash = 0;\n  stopMusic\(\);/);
  assert.match(pageText, /\$\('btn-quit'\)\.onclick = \(\) => \{\n  stopMusic\(\);/);
  assert.match(pageText, /else stopMusic\(false\);/);
  assert.match(pageText, /if \(musicWanted\) startMusic\(musicWanted\)/);
  // trilha de ação: BPM rápido em todas as fases, bateria marcada,
  // baixo pulsante e andamento que acelera com o perigo da altura
  const bpms = [...pageText.matchAll(/\['(?:martelada|violãozinho|flauta|sinos|tambor|synth|oud|bolhas|caixinha|valsa|folk|pad|sanfona|cristais|piano|koto|tambores|eco|robô|lava|lua|galáxia|caos)[^']*',\s*(\d+),/g)]
    .map(m => Number(m[1]));
  assert.equal(bpms.length, 25);
  assert.ok(Math.min(...bpms) >= 126, 'BPM mínimo de ação: ' + Math.min(...bpms));
  assert.match(pageText, /bateria de ação em todas as fases/);
  assert.match(pageText, /baixo pulsante em toda colcheia/);
  assert.match(pageText, /m\.bpmEff = style\.bpm \* \(1 \+ musicIntensity \* \.14\)/);
  // perigo crescente com a altura: vento forte, chuva -> tempestade,
  // obstáculos mais frequentes, guindaste mais rápido (gradual)
  assert.match(pageText, /function dangerFor\(floors, phase\)/);
  assert.match(pageText, /run\.danger = dangerFor\(floors, run\.phase\)/);
  assert.match(pageText, /windFactorFor\(run\.danger\) \* gust/);
  assert.match(pageText, /obstacleIntervalFor\(/);
  assert.match(pageText, /swingFactorFor\(run\.danger \|\| 0\)/);
  assert.match(pageText, /function drawWeather\(ctx\)/);
  assert.match(pageText, /'neve'|'areia'|'corrente'|'estrelas'|'cinzas'/);
  assert.match(pageText, /TEMPESTADE/);
  assert.match(pageText, /sfx\.thunder\(\)/);
  // menu organizado: status numa cápsula, ações secundárias numa lista só,
  // sem rodapé repetindo a dica e sem Premium repetido no subtítulo da loja
  assert.match(pageText, /class="panel menu-panel"/);
  assert.match(pageText, /class="menu-status" aria-label="Moedas e vidas"/);
  assert.match(pageText, /class="menu-actions"/);
  assert.match(pageText, /class="menu-row" id="btn-shop"/);
  assert.match(pageText, /class="menu-row" id="btn-feedback"/);
  assert.match(pageText, /Visuais e power-ups/);
  assert.doesNotMatch(pageText, /menu-footer|Loja · Premium|Toque pra soltar · cada bloco/);
  assert.match(pageText, /\.phases\{ display:flex; flex-wrap:wrap; justify-content:center;/);
  assert.match(pageText, /#menu-backpack:empty\{ display:none; \}/);
  // Premium/login/feedback desenhados (SVG, sem emoji de caixa) e funções iguais
  assert.match(pageText, /const crownIcon = `<svg class="premium-crown"/);
  assert.match(pageText, /premiumBtn\.classList\.toggle\('is-active', !!state\.premium\)/);
  assert.match(pageText, /Premium ativo<\/span>\$\{premiumCheckIcon\}/);
  assert.match(pageText, /const accountAvatarIcon =/);
  assert.match(pageText, /class="saved-seal"/);
  assert.match(pageText, /id="btn-account-exit"/);
  assert.match(pageText, /Entrar ou criar conta · salvar progresso/);
  assert.match(pageText, /class="feedback-stars"/);
  assert.doesNotMatch(pageText, /👑 Premium|👤 \$\{nickname\}|💬 Feedback · conta pra gente/);
  assert.match(pageText, /\$\('ui-premium-btn'\)\.onclick = \(\) => openShop\('coins'\);/);
  assert.match(pageText, /\$\('btn-shop'\)\.onclick = \(\) => openShop\('powerups'\);/);
  assert.match(pageText, /\$\('btn-account'\)\.onclick = \(\) => \{ renderAccount\(\); show\('screen-account'\); \};/);
  // recuperação de senha: código simples sequencial (TORRE01...),
  // tela de guardar com copiar, esqueci minha senha e gerar novo logado
  assert.match(pageText, /id="btn-forgot"/);
  assert.match(pageText, /Esqueci minha senha/);
  assert.match(pageText, /id="overlay-recovery"/);
  assert.match(pageText, /Guarda esse código!/);
  assert.match(pageText, /Se esquecer a senha, é com ele que tu recupera a conta\./);
  assert.match(pageText, /id="btn-copy-recovery"/);
  assert.match(pageText, /placeholder="Código, ex\.: TORRE01"/);
  assert.match(pageText, /id="btn-new-recovery"/);
  assert.match(pageText, /api\('\/api\/recover'/);
  assert.match(pageText, /api\('\/api\/recovery\/new'/);
  assert.match(pageText, /api\('\/api\/recovery\/ensure'/);
  assert.match(pageText, /id="btn-account-code"/);
  assert.match(pageText, /\$\('btn-account-exit'\)\.onclick = async \(\) => \{/);
  assert.match(pageText, /\$\('btn-feedback'\)\.onclick = \(\) => \{/);
  console.log('ok página inicial');

  // health: sem token, automático desligado e dito claramente
  const health = await j('/api/health');
  assert.equal(health.body.paymentAutomatic, false);
  console.log('ok health sem token');

  // contador de visitas: cliente avisa 1x por sessão, servidor guarda
  // só hash do dispositivo + dia; leitura pública só com os totais
  assert.match(pageText, /registerVisit\(\);/);
  assert.match(pageText, /tm_device_id/);
  assert.match(pageText, /tm_visit_counted/);
  // visita do dono não conta: flag ?dono=1 no aparelho e/ou conta
  // Fsg logada. Roda o registerVisit real da página num sandbox.
  const visitFn = pageText.match(
    /function registerVisit\(\) \{[\s\S]*?\n\}\n(?=function saveLocal)/);
  assert.ok(visitFn, 'registerVisit extraível da página');
  const vmVisit = require('vm');
  const runVisit = ({ search = '', local = {}, token: tk = '',
      nickname: nick = '' } = {}) => {
    const localStore = new Map(Object.entries(local));
    const sessionStore = new Map();
    const storage = store => ({
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    });
    const calls = { fetch: 0, replaced: null };
    const sandbox = {
      URLSearchParams, JSON, Date, Math,
      localStorage: storage(localStore),
      sessionStorage: storage(sessionStore),
      location: { search, pathname: '/', hash: '' },
      history: { replaceState: (a, b, url) => { calls.replaced = url; } },
      crypto: { randomUUID: () => 'device-sandbox-0001' },
      fetch: () => { calls.fetch++; return Promise.resolve(); },
      token: tk, nickname: nick,
    };
    vmVisit.runInNewContext(visitFn[0] + '\nregisterVisit();', sandbox);
    return { ...calls, local: Object.fromEntries(localStore) };
  };
  // aparelho comum, sem conta: conta
  assert.equal(runVisit().fetch, 1, 'visita comum conta');
  // ?dono=1 marca o aparelho, limpa a URL e já não conta nessa abertura
  let dono = runVisit({ search: '?dono=1' });
  assert.equal(dono.fetch, 0, '?dono=1 não conta');
  assert.equal(dono.local.tm_owner, '1', '?dono=1 grava a flag');
  assert.equal(dono.replaced, '/', '?dono=1 sai da URL sem recarregar');
  // flag guardada: aberturas seguintes também não contam
  assert.equal(runVisit({ local: dono.local }).fetch, 0,
    'aparelho do dono não conta nas próximas aberturas');
  // ?dono=0 desmarca e volta a contar (pra testar)
  dono = runVisit({ search: '?dono=0', local: dono.local });
  assert.equal(dono.fetch, 1, '?dono=0 volta a contar');
  assert.equal(dono.local.tm_owner, undefined, '?dono=0 remove a flag');
  // conta do dono logada (sessão guardada): não conta, mesmo sem flag
  assert.equal(runVisit({ token: 'tk', nickname: 'Fsg' }).fetch, 0,
    'Fsg logado não conta');
  // outro jogador logado conta normalmente
  assert.equal(runVisit({ token: 'tk', nickname: 'Outro' }).fetch, 1,
    'outro jogador logado conta');
  console.log('ok visita do dono fora do contador (?dono=1 e Fsg logado)');
  let visits = await j('/api/visits');
  assert.equal(visits.status, 200);
  assert.deepEqual(
    [visits.body.total, visits.body.hoje, visits.body.dispositivos_unicos],
    [0, 0, 0]);
  let visit = await j('/api/visit', { method: 'POST',
    body: JSON.stringify({ deviceId: 'aparelho-teste-0001' }) });
  assert.equal(visit.status, 200);
  assert.equal(visit.body.counted, true);
  assert.deepEqual(
    [visit.body.total, visit.body.hoje, visit.body.dispositivos_unicos],
    [1, 1, 1]);
  // mesmo aparelho de novo (outra sessão): conta visita, não dispositivo
  visit = await j('/api/visit', { method: 'POST',
    body: JSON.stringify({ deviceId: 'aparelho-teste-0001' }) });
  assert.deepEqual(
    [visit.body.total, visit.body.hoje, visit.body.dispositivos_unicos],
    [2, 2, 1]);
  // aparelho novo: sobe visita e dispositivo único
  visit = await j('/api/visit', { method: 'POST',
    body: JSON.stringify({ deviceId: 'aparelho-teste-0002' }) });
  assert.deepEqual(
    [visit.body.total, visit.body.hoje, visit.body.dispositivos_unicos,
      visit.body.dispositivos_hoje],
    [3, 3, 2, 2]);
  // id inválido não conta; leitura não expõe id/hash nenhum
  visit = await j('/api/visit', { method: 'POST',
    body: JSON.stringify({ deviceId: 'x' }) });
  assert.equal(visit.status, 400);
  visits = await j('/api/visits');
  assert.equal(visits.body.total, 3);
  assert.doesNotMatch(JSON.stringify(visits.body), /aparelho-teste|device|hash/i);
  // teto por dispositivo/dia: recarregar sem parar não infla
  for (let i = 0; i < 25; i++) {
    visit = await j('/api/visit', { method: 'POST',
      body: JSON.stringify({ deviceId: 'aparelho-teste-0001' }) });
  }
  assert.equal(visit.body.counted, false);
  visits = await j('/api/visits');
  assert.equal(visits.body.total, 21); // 20 do aparelho 1 (teto) + 1 do 2
  console.log('ok contador de visitas (total/hoje/únicos, teto, sem expor id)');

  // cadastro + login
  const reg = await j('/api/register', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteTorre', password: '1234' }) });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  assert.equal(reg.body.state.coins, 120);
  assert.equal(reg.body.state.lives, 5);
  const token = reg.body.token;
  const auth = { Authorization: 'Bearer ' + token };
  const login = await j('/api/login', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteTorre', password: '1234' }) });
  assert.equal(login.status, 200);
  console.log('ok conta (cadastro/login, 120 moedas, 5 vidas)');

  // ---- recuperação de senha: código sequencial TORRE01, TORRE02... ----
  const authLib = require('./auth');
  assert.equal(reg.body.recoveryCode, 'TORRE01'); // primeira conta da sequência
  assert.equal(login.body.recoveryCode, undefined); // quem já tem não vê de novo
  // formato cresce natural quando o número ficar grande
  assert.equal(authLib.formatRecoveryCode(100), 'TORRE100');
  assert.equal(authLib.formatRecoveryCode(1000), 'TORRE1000');
  assert.equal(authLib.normalizeRecoveryCode('torre 01000'), 'TORRE1000');
  assert.equal(authLib.normalizeRecoveryCode('TORRE-7'), 'TORRE07');
  // servidor guarda só o hash, nunca o código puro
  const storedTorre = await db.getPlayerByNickname('TesteTorre');
  assert.match(storedTorre.recoveryHash, /^[0-9a-f]+:[0-9a-f]+$/);
  assert.ok(!fs.readFileSync(dataFile, 'utf8').includes('TORRE01'));

  const regRec = await j('/api/register', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteRecupera', password: 'senha1' }) });
  assert.equal(regRec.status, 201, JSON.stringify(regRec.body));
  assert.equal(regRec.body.recoveryCode, 'TORRE02');
  const ipRec = { 'x-forwarded-for': '10.0.0.1' };
  // código errado e apelido inexistente: mesmo erro genérico, sem revelar
  const wrongCode = await j('/api/recover', { method: 'POST', headers: ipRec,
    body: JSON.stringify({ nickname: 'TesteRecupera', code: 'TORRE99', password: 'senha2' }) });
  assert.equal(wrongCode.status, 401);
  const noSuch = await j('/api/recover', { method: 'POST', headers: ipRec,
    body: JSON.stringify({ nickname: 'NinguemAqui', code: 'TORRE01', password: 'senha2' }) });
  assert.equal(noSuch.status, 401);
  assert.equal(noSuch.body.error, wrongCode.body.error);
  // código certo (aceita "torre 02"): troca a senha, entra e ganha código novo
  const recovered = await j('/api/recover', { method: 'POST', headers: ipRec,
    body: JSON.stringify({ nickname: 'TesteRecupera', code: 'torre 02', password: 'senha2' }) });
  assert.equal(recovered.status, 200, JSON.stringify(recovered.body));
  assert.equal(recovered.body.recoveryCode, 'TORRE03'); // sequência segue
  const authRec = { Authorization: 'Bearer ' + recovered.body.token };
  const meRec = await j('/api/me', { headers: authRec });
  assert.equal(meRec.body.hasRecoveryCode, true);
  const oldPass = await j('/api/login', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteRecupera', password: 'senha1' }) });
  assert.equal(oldPass.status, 401); // senha antiga não vale mais
  const newPass = await j('/api/login', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteRecupera', password: 'senha2' }) });
  assert.equal(newPass.status, 200);
  assert.equal(newPass.body.recoveryCode, undefined);
  // código usado não reutiliza
  const reuse = await j('/api/recover', { method: 'POST', headers: ipRec,
    body: JSON.stringify({ nickname: 'TesteRecupera', code: 'TORRE02', password: 'senha3' }) });
  assert.equal(reuse.status, 401);
  // logado gera código novo: segue a sequência e invalida o anterior
  const genNew = await j('/api/recovery/new', { method: 'POST', headers: authRec, body: '{}' });
  assert.equal(genNew.status, 200, JSON.stringify(genNew.body));
  assert.equal(genNew.body.recoveryCode, 'TORRE04');
  const oldCode = await j('/api/recover', { method: 'POST', headers: ipRec,
    body: JSON.stringify({ nickname: 'TesteRecupera', code: 'TORRE03', password: 'senha3' }) });
  assert.equal(oldCode.status, 401);

  // conta antiga (sem código): ganha o dela ao logar, mostra uma vez só
  await db.createPlayer({
    id: 'conta-antiga-1', nickname: 'ContaAntiga',
    passHash: authLib.hashPassword('1234'),
    state: JSON.parse(JSON.stringify(reg.body.state)),
  });
  const oldLogin = await j('/api/login', { method: 'POST',
    body: JSON.stringify({ nickname: 'ContaAntiga', password: '1234' }) });
  assert.equal(oldLogin.status, 200, JSON.stringify(oldLogin.body));
  assert.equal(oldLogin.body.recoveryCode, 'TORRE05');
  const oldLogin2 = await j('/api/login', { method: 'POST',
    body: JSON.stringify({ nickname: 'ContaAntiga', password: '1234' }) });
  assert.equal(oldLogin2.body.recoveryCode, undefined);
  // conta antiga já logada no app: ensure emite uma vez e depois não repete
  await db.createPlayer({
    id: 'conta-antiga-2', nickname: 'ContaAntiga2',
    passHash: authLib.hashPassword('1234'),
    state: JSON.parse(JSON.stringify(reg.body.state)),
  });
  const authOld2 = { Authorization: 'Bearer ' + await authLib.signToken('conta-antiga-2') };
  const ensured = await j('/api/recovery/ensure',
    { method: 'POST', headers: authOld2, body: '{}' });
  assert.equal(ensured.body.recoveryCode, 'TORRE06');
  const ensured2 = await j('/api/recovery/ensure',
    { method: 'POST', headers: authOld2, body: '{}' });
  assert.equal(ensured2.body.recoveryCode, undefined);
  assert.equal(ensured2.body.hasRecoveryCode, true);
  console.log('ok recuperação (TORRE01/02 sequencial, troca senha, sem reuso, conta antiga)');

  // trava contra chute por conta: 5 erros bloqueiam até o código certo;
  // quem sabe a senha entra, gera código novo e destrava
  const regLock = await j('/api/register', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteTrava', password: 'senha1' }) });
  assert.equal(regLock.body.recoveryCode, 'TORRE07');
  const ipLock = { 'x-forwarded-for': '10.0.0.9' };
  for (let i = 1; i <= 5; i++) {
    const attempt = await j('/api/recover', { method: 'POST', headers: ipLock,
      body: JSON.stringify({ nickname: 'TesteTrava', code: 'TORRE99', password: 'senha2' }) });
    assert.equal(attempt.status, i < 5 ? 401 : 429,
      'tentativa ' + i + ': ' + JSON.stringify(attempt.body));
  }
  const lockedRight = await j('/api/recover', { method: 'POST', headers: ipLock,
    body: JSON.stringify({ nickname: 'TesteTrava', code: 'TORRE07', password: 'senha2' }) });
  assert.equal(lockedRight.status, 429); // nem o certo passa durante a trava
  assert.match(lockedRight.body.error, /Muitas tentativas/);
  const lockLogin = await j('/api/login', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteTrava', password: 'senha1' }) });
  assert.equal(lockLogin.status, 200); // login com senha não é afetado
  const authLock = { Authorization: 'Bearer ' + lockLogin.body.token };
  const genUnlock = await j('/api/recovery/new',
    { method: 'POST', headers: authLock, body: '{}' });
  assert.equal(genUnlock.body.recoveryCode, 'TORRE08');
  const afterUnlock = await j('/api/recover', { method: 'POST', headers: ipLock,
    body: JSON.stringify({ nickname: 'TesteTrava', code: 'TORRE08', password: 'senha2' }) });
  assert.equal(afterUnlock.status, 200, JSON.stringify(afterUnlock.body));
  assert.equal(afterUnlock.body.recoveryCode, 'TORRE09');

  // trava por IP: 15 erros do mesmo aparelho bloqueiam aquele IP,
  // mas de outro IP o código certo continua funcionando
  const ipBad = { 'x-forwarded-for': '10.0.0.10' };
  for (let i = 1; i <= 15; i++) {
    const attempt = await j('/api/recover', { method: 'POST', headers: ipBad,
      body: JSON.stringify({ nickname: 'Chute' + i, code: 'TORRE99', password: 'senha2' }) });
    assert.equal(attempt.status, i < 15 ? 401 : 429,
      'chute IP ' + i + ': ' + JSON.stringify(attempt.body));
  }
  const ipLockedRight = await j('/api/recover', { method: 'POST', headers: ipBad,
    body: JSON.stringify({ nickname: 'TesteTrava', code: 'TORRE09', password: 'senha3' }) });
  assert.equal(ipLockedRight.status, 429);
  const otherIp = await j('/api/recover',
    { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.11' },
      body: JSON.stringify({ nickname: 'TesteTrava', code: 'TORRE09', password: 'senha3' }) });
  assert.equal(otherIp.status, 200, JSON.stringify(otherIp.body));
  assert.equal(otherIp.body.recoveryCode, 'TORRE10');
  console.log('ok trava anti-chute (conta 5 erros, IP 15 erros, legítimo destrava)');

  // loja com preços oficiais
  const shop = await j('/api/shop');
  const prices = Object.fromEntries(shop.body.products.map(p => [p.id, p.price]));
  assert.deepEqual(prices, { premium: 15, coins600: 4.9, coins1800: 9.9, coins5000: 13.99 });
  assert.equal(shop.body.powerups.find(p => p.id === 'refill').price, 200);
  assert.equal(shop.body.powerups.filter(p => p.premiumOnly).length, 2);
  assert.equal(shop.body.visuals.filter(v => v.premiumOnly).length, 8);
  console.log('ok loja (preços oficiais, 10 exclusivos Premium)');

  // compra sem MP_ACCESS_TOKEN: erro claro + link reserva
  const order = await j('/api/orders', { method: 'POST', headers: auth,
    body: JSON.stringify({ productId: 'premium' }) });
  assert.equal(order.status, 503);
  assert.equal(order.body.fallbackLink, PRODUCTS.premium.fallbackLink);
  console.log('ok compra sem token = erro claro + link reserva');

  // webhook simulado: pagamento aprovado com valor exato libera 1x só
  const player = await db.getPlayerByNickname('TesteTorre');
  await db.createOrder({ id: 'tm-teste-1', playerId: player.id,
    productId: 'coins1800', amount: 9.90 });
  const fakePayment = { id: 999001, status: 'approved',
    external_reference: 'tm-teste-1', transaction_amount: 9.90 };
  assert.equal(await confirmOrderIfPaid(await db.getOrder('tm-teste-1'), fakePayment), true);
  assert.equal(await confirmOrderIfPaid(await db.getOrder('tm-teste-1'), fakePayment), false);
  const after = await db.getPlayerById(player.id);
  assert.equal(after.state.coins, 120 + 1800);
  console.log('ok confirmação idempotente (+1.800 moedas uma única vez)');

  // valor errado / não aprovado não libera
  await db.createOrder({ id: 'tm-teste-2', playerId: player.id,
    productId: 'premium', amount: 15.00 });
  assert.equal(await confirmOrderIfPaid(await db.getOrder('tm-teste-2'),
    { id: 1, status: 'approved', external_reference: 'tm-teste-2', transaction_amount: 1.00 }), false);
  assert.equal(await confirmOrderIfPaid(await db.getOrder('tm-teste-2'),
    { id: 2, status: 'pending', external_reference: 'tm-teste-2', transaction_amount: 15.00 }), false);
  assert.equal((await db.getOrder('tm-teste-2')).status, 'pending');
  console.log('ok valor errado/pendente não libera');

  // Premium aprovado: 25 vidas
  assert.equal(await confirmOrderIfPaid(await db.getOrder('tm-teste-2'),
    { id: 3, status: 'approved', external_reference: 'tm-teste-2', transaction_amount: 15.00 }), true);
  const premium = await db.getPlayerById(player.id);
  assert.equal(premium.state.lives, 25);
  assert.ok(premium.state.premiumUntil > Date.now());
  console.log('ok Premium libera com 25 vidas');

  // ---- Pix direto (API do Mercado Pago simulada, sem pagamento real) ----
  process.env.MP_ACCESS_TOKEN = 'TEST-token-falso-so-para-teste-local';
  const realFetch = fetch;
  const mockPayments = {}; // external_reference -> pagamento simulado
  let lastPixBody = null;
  const cancelledIds = [];
  const jsonRes = (status, data) => ({
    ok: status >= 200 && status < 300, status,
    text: async () => JSON.stringify(data),
  });
  global.fetch = async (url, opts = {}) => {
    url = String(url);
    if (!url.startsWith('https://api.mercadopago.com')) return realFetch(url, opts);
    const body = opts.body ? JSON.parse(opts.body) : {};
    if (url.endsWith('/v1/payments') && opts.method === 'POST') {
      lastPixBody = body;
      // simula o Mercado Pago recusando o e-mail genérico do jogo
      if (body.payer.email.endsWith('@example.com')) {
        return jsonRes(403, { message: 'Payer email forbidden', status: 403,
          cause: [{ description: 'payer email forbidden' }] });
      }
      const payment = {
        id: 700000 + Object.keys(mockPayments).length + 1,
        status: 'pending', status_detail: 'pending_waiting_transfer',
        external_reference: body.external_reference,
        transaction_amount: body.transaction_amount,
        date_of_expiration: body.date_of_expiration,
      };
      mockPayments[body.external_reference] = payment;
      return jsonRes(201, { ...payment, point_of_interaction: { type: 'PIX',
        transaction_data: {
          qr_code: '00020126PIX-COPIA-E-COLA-TESTE-' + payment.id,
          qr_code_base64: 'iVBORw0KGgoAAAANSUhEUg==',
          ticket_url: 'https://www.mercadopago.com.br/payments/' + payment.id + '/ticket',
        } } });
    }
    if (url.includes('/v1/payments/search')) {
      const ref = new URL(url).searchParams.get('external_reference');
      return jsonRes(200, { results: mockPayments[ref] ? [mockPayments[ref]] : [] });
    }
    const cancelMatch = url.match(/\/v1\/payments\/(\d+)$/);
    if (cancelMatch && opts.method === 'PUT') {
      cancelledIds.push(cancelMatch[1]);
      const p = Object.values(mockPayments).find(x => String(x.id) === cancelMatch[1]);
      if (p) p.status = 'cancelled';
      return jsonRes(200, p || { id: cancelMatch[1], status: 'cancelled' });
    }
    if (url.endsWith('/checkout/preferences')) {
      return jsonRes(201, { id: 'pref-teste',
        init_point: 'https://www.mercadopago.com.br/checkout/teste' });
    }
    throw new Error('mock sem rota para ' + url);
  };

  // Pix sem e-mail do jogador: genérico recusado -> pede o e-mail (422)
  const pixNoEmail = await j('/api/orders', { method: 'POST', headers: auth,
    body: JSON.stringify({ productId: 'coins600' }) });
  assert.equal(pixNoEmail.status, 422, JSON.stringify(pixNoEmail.body));
  assert.equal(pixNoEmail.body.needEmail, true);
  console.log('ok Pix: e-mail genérico recusado pede o e-mail do jogador');

  // Pix com e-mail: QR + copia e cola, valor exato, expira em ~30 min
  const pix = await j('/api/orders', { method: 'POST', headers: auth,
    body: JSON.stringify({ productId: 'coins600', email: 'jogador@teste.com' }) });
  assert.equal(pix.status, 201, JSON.stringify(pix.body));
  assert.equal(pix.body.method, 'pix');
  assert.match(pix.body.pix.qrCode, /PIX-COPIA-E-COLA-TESTE/);
  assert.ok(pix.body.pix.qrCodeBase64.length > 5);
  assert.equal(lastPixBody.payment_method_id, 'pix');
  assert.equal(lastPixBody.transaction_amount, 4.90);
  assert.equal(lastPixBody.external_reference, pix.body.orderId);
  assert.equal(lastPixBody.payer.email, 'jogador@teste.com');
  assert.match(lastPixBody.notification_url, /\/api\/webhook$/);
  const expiresInMin = (new Date(pix.body.pix.expiresAt) - Date.now()) / 60000;
  assert.ok(expiresInMin > 25 && expiresInMin <= 30, 'expira em ' + expiresInMin);
  console.log('ok Pix criado (QR + copia e cola, R$ 4,90, expira em 30 min)');

  // pendente não libera; aprovado libera 600 uma única vez
  const coinsBefore = (await db.getPlayerById(player.id)).state.coins;
  let check = await j('/api/orders/check?id=' + pix.body.orderId, { headers: auth });
  assert.equal(check.body.status, 'pending');
  assert.equal(check.body.paymentStatus, 'pending');
  assert.equal((await db.getPlayerById(player.id)).state.coins, coinsBefore);
  mockPayments[pix.body.orderId].status = 'approved';
  check = await j('/api/orders/check?id=' + pix.body.orderId, { headers: auth });
  assert.equal(check.body.status, 'confirmed');
  assert.equal((await db.getPlayerById(player.id)).state.coins, coinsBefore + 600);
  check = await j('/api/orders/check?id=' + pix.body.orderId, { headers: auth });
  assert.equal(check.body.status, 'confirmed');
  assert.equal((await db.getPlayerById(player.id)).state.coins, coinsBefore + 600);
  console.log('ok Pix aprovado credita +600 uma única vez (polling idempotente)');

  // Pix expirado/cancelado: tela fica sabendo e dá pra gerar novo
  const pix2 = await j('/api/orders', { method: 'POST', headers: auth,
    body: JSON.stringify({ productId: 'coins600', email: 'jogador@teste.com' }) });
  mockPayments[pix2.body.orderId].status = 'cancelled';
  check = await j('/api/orders/check?id=' + pix2.body.orderId, { headers: auth });
  assert.equal(check.body.status, 'pending');
  assert.equal(check.body.paymentStatus, 'cancelled');
  assert.equal((await db.getPlayerById(player.id)).state.coins, coinsBefore + 600);
  const pix3 = await j('/api/orders', { method: 'POST', headers: auth,
    body: JSON.stringify({ productId: 'coins600', email: 'jogador@teste.com',
      replacesOrderId: pix2.body.orderId }) });
  assert.equal(pix3.status, 201);
  assert.notEqual(pix3.body.orderId, pix2.body.orderId);
  assert.ok(pix3.body.pix.qrCode);
  console.log('ok Pix cancelado/expirado não credita e gera novo');

  // cartão como alternativa: cancela o Pix pendente e abre o Checkout Pro
  const card = await j('/api/orders', { method: 'POST', headers: auth,
    body: JSON.stringify({ productId: 'coins600', method: 'card',
      replacesOrderId: pix3.body.orderId }) });
  assert.equal(card.status, 201, JSON.stringify(card.body));
  assert.equal(card.body.method, 'card');
  assert.match(card.body.initPoint, /mercadopago/);
  assert.ok(cancelledIds.includes(String(mockPayments[pix3.body.orderId].id)));
  assert.equal(mockPayments[pix3.body.orderId].status, 'cancelled');
  console.log('ok cartão cancela o Pix pendente (sem pagar duas vezes)');

  // baú 1x/dia
  const chest1 = await j('/api/chest', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(chest1.status, 200);
  const chest2 = await j('/api/chest', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(chest2.status, 409);
  console.log('ok baú grátis 1x/dia');

  // ---- feedback dos jogadores ----
  // sem OWNER_KEY na hospedagem: leitura desligada e dito claramente
  let fbList = await j('/api/feedback');
  assert.equal(fbList.status, 503);
  process.env.OWNER_KEY = 'chave-teste-do-dono';

  // vazio, estrela inválida e texto gigante não entram
  let fb = await j('/api/feedback', { method: 'POST', body: '{}' });
  assert.equal(fb.status, 400);
  fb = await j('/api/feedback', { method: 'POST',
    body: JSON.stringify({ rating: 9, message: 'oi' }) });
  assert.equal(fb.status, 400);
  fb = await j('/api/feedback', { method: 'POST',
    body: JSON.stringify({ message: 'x'.repeat(1001) }) });
  assert.equal(fb.status, 400);
  console.log('ok feedback vazio/inválido/gigante recusado');

  // logado: estrela + texto, vai com o apelido
  fb = await j('/api/feedback', { method: 'POST', headers: auth,
    body: JSON.stringify({ rating: 5, message: 'Jogo viciante! Quero mais fases.', phase: 3 }) });
  assert.equal(fb.status, 201, JSON.stringify(fb.body));
  // anônimo: só texto
  fb = await j('/api/feedback', { method: 'POST',
    body: JSON.stringify({ message: 'O gelo tá difícil demais kkk <script>alert(1)</script>' }) });
  assert.equal(fb.status, 201, JSON.stringify(fb.body));
  // anônimo: só estrela
  fb = await j('/api/feedback', { method: 'POST',
    body: JSON.stringify({ rating: 4 }) });
  assert.equal(fb.status, 201, JSON.stringify(fb.body));
  console.log('ok feedback enviado (logado, anônimo só texto, anônimo só estrela)');

  // leitura: sem chave e com chave errada recusa; com a certa lista
  fbList = await j('/api/feedback');
  assert.equal(fbList.status, 401);
  fbList = await j('/api/feedback?key=chave-errada');
  assert.equal(fbList.status, 401);
  fbList = await j('/api/feedback?key=chave-teste-do-dono');
  assert.equal(fbList.status, 200, JSON.stringify(fbList.body));
  assert.equal(fbList.body.count, 3);
  assert.equal(fbList.body.averageRating, 4.5);
  assert.equal(fbList.body.feedback[0].rating, 4); // mais recente primeiro
  const loggedFb = fbList.body.feedback.find(f => f.nickname === 'TesteTorre');
  assert.ok(loggedFb);
  assert.equal(loggedFb.rating, 5);
  assert.equal(loggedFb.phase, 3);
  assert.match(loggedFb.message, /viciante/);
  assert.equal(fbList.body.feedback.filter(f => f.nickname === 'Anônimo').length, 2);
  assert.ok(!JSON.stringify(fbList.body).includes('ipHash'));
  assert.ok(!JSON.stringify(fbList.body).includes('ip_hash'));
  // cabeçalho x-owner-key também funciona
  fbList = await j('/api/feedback', { headers: { 'x-owner-key': 'chave-teste-do-dono' } });
  assert.equal(fbList.status, 200);
  console.log('ok leitura do dono (sem chave/errada recusa, certa lista com média)');

  // tela do dono no navegador: página bonita no estilo do jogo, não JSON cru
  const h = async (pathName, headers = {}) => {
    const res = await fetch(base + pathName, { headers });
    return { status: res.status, type: res.headers.get('content-type') || '',
      text: await res.text() };
  };
  const browser = { Accept: 'text/html,application/xhtml+xml' };
  let page2 = await h('/api/feedback?key=chave-teste-do-dono', browser);
  assert.equal(page2.status, 200);
  assert.match(page2.type, /text\/html/);
  assert.match(page2.text, /TORRE/);
  assert.match(page2.text, /Feedback dos jogadores/);
  assert.match(page2.text, /4,5/); // média das estrelas
  assert.match(page2.text, /★/);
  assert.match(page2.text, /TesteTorre/);
  assert.match(page2.text, /Jogo viciante! Quero mais fases\./);
  assert.match(page2.text, /Fase 3/);
  assert.match(page2.text, /\d{2}\/\d{2}\/\d{4}/); // data em pt-BR
  // mensagem de jogador escapada: sem XSS na tela do dono
  assert.match(page2.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.ok(!page2.text.includes('<script>alert'));
  assert.ok(!page2.text.includes('ipHash'));
  // chave errada/sem chave no navegador: erro bonito e sem vazar nada
  for (const pathName of ['/api/feedback?key=chave-errada', '/api/feedback']) {
    page2 = await h(pathName, browser);
    assert.equal(page2.status, 401);
    assert.match(page2.type, /text\/html/);
    assert.match(page2.text, /Chave do dono errada/);
    assert.ok(!page2.text.includes('TesteTorre'));
    assert.ok(!page2.text.includes('viciante'));
  }
  // sem OWNER_KEY configurada: 503 bonito no navegador
  delete process.env.OWNER_KEY;
  page2 = await h('/api/feedback?key=qualquer', browser);
  assert.equal(page2.status, 503);
  assert.match(page2.text, /OWNER_KEY/);
  assert.ok(!page2.text.includes('TesteTorre'));
  process.env.OWNER_KEY = 'chave-teste-do-dono';
  // JSON continua: Accept application/json e ?format=json mesmo no navegador
  fbList = await j('/api/feedback?key=chave-teste-do-dono',
    { headers: { Accept: 'application/json' } });
  assert.equal(fbList.status, 200);
  assert.equal(fbList.body.count, 3);
  page2 = await h('/api/feedback?key=chave-teste-do-dono&format=json', browser);
  assert.equal(page2.status, 200);
  assert.match(page2.type, /application\/json/);
  assert.equal(JSON.parse(page2.text).count, 3);
  console.log('ok tela do dono (HTML bonito, erro sem vazar, JSON intacto)');

  // anti-spam: 5 por hora do mesmo aparelho; o 6º é recusado
  fb = await j('/api/feedback', { method: 'POST',
    body: JSON.stringify({ rating: 3, message: 'quarto' }) });
  assert.equal(fb.status, 201);
  fb = await j('/api/feedback', { method: 'POST',
    body: JSON.stringify({ rating: 3, message: 'quinto' }) });
  assert.equal(fb.status, 201);
  fb = await j('/api/feedback', { method: 'POST',
    body: JSON.stringify({ rating: 3, message: 'sexto, spam!' }) });
  assert.equal(fb.status, 429, JSON.stringify(fb.body));
  fbList = await j('/api/feedback?key=chave-teste-do-dono');
  assert.equal(fbList.body.count, 5); // o spam não foi salvo
  console.log('ok anti-spam (máx. 5/hora, 6º recusado e não salvo)');

  // ---- vidas: encher por 200 moedas, recarga de 120 min, relógio do servidor ----
  const S = require('./state');
  assert.equal(S.LIFE_RECHARGE_MS, 120 * 60 * 1000);
  const unit = { lives: 3, premiumUntil: 0, livesUpdatedAt: Date.now() - 119 * 60 * 1000 };
  S.refreshLives(unit);
  assert.equal(unit.lives, 3); // 119 min ainda não recarrega
  unit.livesUpdatedAt = Date.now() - 120 * 60 * 1000;
  S.refreshLives(unit);
  assert.equal(unit.lives, 4); // 120 min recarrega 1
  unit.lives = 0; unit.livesUpdatedAt = Date.now() - 240 * 60 * 1000;
  S.refreshLives(unit);
  assert.equal(unit.lives, 2); // 2 ciclos = 2 vidas

  const regVidas = await j('/api/register', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteVidas', password: '1234' }) });
  assert.equal(regVidas.status, 201, JSON.stringify(regVidas.body));
  const authVidas = { Authorization: 'Bearer ' + regVidas.body.token };
  const pv = await db.getPlayerByNickname('TesteVidas');
  pv.state.coins = 500; pv.state.lives = 1;
  pv.state.livesUpdatedAt = Date.now() - 60 * 60 * 1000; // metade do ciclo
  await db.savePlayerState(pv.id, pv.state);
  let me = await j('/api/me', { headers: authVidas });
  assert.equal(me.body.state.lives, 1);
  assert.equal(me.body.state.lifeRechargeMs, 120 * 60 * 1000);
  const remaining = me.body.state.nextLifeAt - me.body.state.serverNow;
  assert.ok(remaining > 59 * 60 * 1000 && remaining <= 60 * 60 * 1000,
    'relógio: faltam ~60 min pra próxima vida, veio ' + remaining);
  // encher as vidas cobra exatamente 200 moedas no servidor
  const refill = await j('/api/buy-with-coins', { method: 'POST', headers: authVidas,
    body: JSON.stringify({ itemId: 'refill' }) });
  assert.equal(refill.status, 200, JSON.stringify(refill.body));
  assert.equal(refill.body.state.coins, 300);
  assert.equal(refill.body.state.lives, 5);
  assert.equal(refill.body.state.nextLifeAt, null); // cheio: relógio some
  // gastar 1 vida cheia: relógio recomeça em ~120 min
  const used = await j('/api/sync', { method: 'POST', headers: authVidas,
    body: JSON.stringify({ progress: {}, useLife: true }) });
  assert.equal(used.body.state.lives, 4);
  const remaining2 = used.body.state.nextLifeAt - used.body.state.serverNow;
  assert.ok(remaining2 > 119 * 60 * 1000 && remaining2 <= 120 * 60 * 1000,
    'relógio pós-gasto: faltam ~120 min, veio ' + remaining2);
  // 119 min depois ainda não; 120 min depois recarregou e o relógio some
  const pv2 = await db.getPlayerByNickname('TesteVidas');
  pv2.state.livesUpdatedAt = Date.now() - 119 * 60 * 1000;
  await db.savePlayerState(pv2.id, pv2.state);
  me = await j('/api/me', { headers: authVidas });
  assert.equal(me.body.state.lives, 4);
  assert.ok(me.body.state.nextLifeAt - me.body.state.serverNow <= 60 * 1000);
  pv2.state.livesUpdatedAt = Date.now() - 120 * 60 * 1000;
  await db.savePlayerState(pv2.id, pv2.state);
  me = await j('/api/me', { headers: authVidas });
  assert.equal(me.body.state.lives, 5);
  assert.equal(me.body.state.nextLifeAt, null);
  console.log('ok vidas (encher 200 moedas, recarga 120 min, relógio bate e some cheio)');

  // ---- recorde separado por fase+dificuldade, com migração do antigo ----
  // unidade: formato antigo (número por fase) vira recorde do Fácil
  assert.deepEqual(S.normalizeBest({ 1: 20, 2: 33 }),
    { 1: { easy: 20 }, 2: { easy: 33 } });
  assert.deepEqual(S.normalizeBest({ 1: { easy: 20, medium: 14, hard: 9 } }),
    { 1: { easy: 20, medium: 14, hard: 9 } });
  // fase/dificuldade inválidas fora; andares com teto de sanidade
  assert.deepEqual(S.normalizeBest({ 0: 99, 26: 99, 4: { easy: 999, insane: 88 } }),
    { 4: { easy: 500 } });
  assert.equal(S.bestOverall({ 1: { easy: 20, hard: 9 }, 2: 33 }), 33);
  // estado salvo no formato antigo já sai migrado no publicState
  const legacyState = S.defaultState();
  legacyState.best = { 3: 27 };
  assert.deepEqual(S.publicState(legacyState).best, { 3: { easy: 27 } });
  S.mergeProgress(legacyState, { best: { 3: { hard: 12 } } });
  assert.deepEqual(legacyState.best, { 3: { easy: 27, hard: 12 } });

  // servidor: cliente antigo manda número, cliente novo manda por dificuldade
  const regRecorde = await j('/api/register', { method: 'POST',
    body: JSON.stringify({ nickname: 'TesteRecorde', password: '1234' }) });
  assert.equal(regRecorde.status, 201, JSON.stringify(regRecorde.body));
  const authRecorde = { Authorization: 'Bearer ' + regRecorde.body.token };
  let syncRecorde = await j('/api/sync', { method: 'POST', headers: authRecorde,
    body: JSON.stringify({ progress: { best: { 1: 20, 2: 33 } } }) });
  assert.deepEqual(syncRecorde.body.state.best,
    { 1: { easy: 20 }, 2: { easy: 33 } }); // antigo não some: vira Fácil
  syncRecorde = await j('/api/sync', { method: 'POST', headers: authRecorde,
    body: JSON.stringify({ progress: {
      best: { 1: { easy: 18, medium: 14, hard: 9 }, 2: { medium: 40 } },
      difficulty: 'medium',
    } }) });
  assert.deepEqual(syncRecorde.body.state.best, {
    1: { easy: 20, medium: 14, hard: 9 }, // recorde menor não apaga o maior
    2: { easy: 33, medium: 40 },
  });
  // ranking continua: maior recorde entre fases/dificuldades
  const ranking = await j('/api/ranking');
  const ranked = ranking.body.ranking.find(p => p.nickname === 'TesteRecorde');
  assert.ok(ranked, 'TesteRecorde no ranking');
  assert.equal(ranked.best, 40);
  console.log('ok recorde por dificuldade (migração pro Fácil, merge sem baixar, ranking)');

  // ---- PWA instalável: manifesto, ícones, service worker ----
  const pageHtml = await (await fetch(base + '/')).text();
  assert.match(pageHtml, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(pageHtml, /name="theme-color" content="#141a3d"/);
  assert.match(pageHtml, /id="btn-install"/);
  assert.match(pageHtml, /beforeinstallprompt/);
  assert.match(pageHtml, /Adicionar à Tela de Início/);
  assert.match(pageHtml, /serviceWorker\.register\('\/sw\.js'/);
  assert.match(pageHtml, /Sem internet agora/); // recado bonito de offline
  // atualização automática: checa ao abrir/voltar, recarrega uma vez,
  // nunca no meio da partida
  assert.match(pageHtml, /controllerchange/);
  assert.match(pageHtml, /registration\.update\(\)/);
  assert.match(pageHtml, /visibilitychange/);
  assert.match(pageHtml, /tm_page_tag/); // ETag pega publicação só do index
  assert.match(pageHtml, /Atualizando\.\.\./);
  assert.match(pageHtml, /__tmMaybeReload/);

  const manifestRes = await fetch(base + '/manifest.webmanifest');
  assert.equal(manifestRes.status, 200);
  assert.match(manifestRes.headers.get('content-type'), /application\/manifest\+json/);
  const manifest = await manifestRes.json();
  assert.equal(manifest.name, 'Torre Maluca');
  assert.equal(manifest.short_name, 'Torre Maluca');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'portrait');
  assert.equal(manifest.background_color, '#141a3d');
  assert.equal(manifest.theme_color, '#141a3d');
  const iconSizes = manifest.icons.map(i => i.sizes + ':' + i.purpose);
  assert.ok(iconSizes.includes('192x192:any'));
  assert.ok(iconSizes.includes('512x512:any'));
  assert.ok(iconSizes.includes('512x512:maskable'));

  const pngSize = buf => [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512],
      ['icon-maskable-512.png', 512], ['apple-touch-icon.png', 180]]) {
    const res = await fetch(base + '/' + file);
    assert.equal(res.status, 200, file);
    assert.match(res.headers.get('content-type'), /image\/png/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(1, 4).toString(), 'PNG', file);
    assert.deepEqual(pngSize(buf), [size, size], file);
  }

  const swRes = await fetch(base + '/sw.js');
  assert.equal(swRes.status, 200);
  assert.match(swRes.headers.get('content-type'), /text\/javascript/);
  assert.equal(swRes.headers.get('cache-control'), 'no-cache');
  assert.equal(swRes.headers.get('service-worker-allowed'), '/');
  const swCode = await swRes.text();
  assert.match(swCode, /startsWith\('\/api\/'\)/); // API nunca cacheia
  assert.match(swCode, /torre-maluca-v4/); // versão do cache subiu
  assert.match(swCode, /skipWaiting/);
  assert.match(swCode, /clients\.claim/);
  assert.match(swCode, /cache: 'no-store'/); // página nunca presa em cache velho
  assert.match(swCode, /cache: 'reload'/); // precache sempre fresco

  // arquivos do servidor continuam escondidos
  for (const secret of ['/handler.js', '/state.js', '/db.js', '/auth.js']) {
    assert.equal((await fetch(base + secret)).status, 404, secret);
  }

  // service worker simulado: precache, API fora do cache,
  // página rede-primeiro com reserva offline
  const vm = require('vm');
  const listeners = {};
  const store = new Map();
  const keyOf = req => {
    const u = typeof req === 'string' ? req : req.url;
    return u.startsWith('http') ? new URL(u).pathname : u;
  };
  const precacheOpts = [];
  const fakeCache = {
    addAll: async reqs => reqs.forEach(r => {
      precacheOpts.push(r.cache);
      store.set(keyOf(r), { ok: true, url: keyOf(r) });
    }),
    match: async req => store.get(keyOf(req)),
    put: async (req, res) => store.set(keyOf(req), res),
  };
  let swFetch = async () => { throw new Error('offline'); };
  const deletedCaches = [];
  let skipWaitingCalled = false, claimCalled = false;
  const sandbox = {
    console, URL, Error, Promise, Map,
    Request: class { constructor(url, opts = {}) { this.url = url; this.cache = opts.cache; } },
    fetch: (...a) => swFetch(...a),
    caches: {
      open: async () => fakeCache,
      keys: async () => ['torre-maluca-v3', 'torre-maluca-v4', 'cache-velho'],
      delete: async k => { deletedCaches.push(k); return true; },
    },
  };
  sandbox.self = {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    skipWaiting: async () => { skipWaitingCalled = true; },
    clients: { claim: async () => { claimCalled = true; } },
    location: { origin: base },
  };
  vm.runInNewContext(swCode, sandbox);
  let waited;
  listeners.install({ waitUntil: p => { waited = p; } });
  await waited;
  for (const u of ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png',
      '/icon-512.png', '/icon-maskable-512.png']) {
    assert.ok(store.has(u), 'precache ' + u);
  }
  assert.ok(precacheOpts.every(c => c === 'reload'),
    'precache ignora cache HTTP (sempre fresco)');
  assert.equal(skipWaitingCalled, true, 'install chama skipWaiting');
  listeners.activate({ waitUntil: p => { waited = p; } });
  await waited;
  assert.deepEqual(deletedCaches.sort(), ['cache-velho', 'torre-maluca-v3'],
    'activate limpa caches antigos e mantém o atual');
  assert.equal(claimCalled, true, 'activate assume as páginas (clients.claim)');
  // /api/* não passa pelo service worker (rede direta)
  let responded = false;
  listeners.fetch({
    request: { method: 'GET', url: base + '/api/shop', mode: 'cors' },
    respondWith: () => { responded = true; },
    waitUntil: () => {},
  });
  assert.equal(responded, false);
  // navegação offline: abre a página guardada
  let navPromise;
  listeners.fetch({
    request: { method: 'GET', url: base + '/', mode: 'navigate' },
    respondWith: p => { navPromise = p; },
    waitUntil: () => {},
  });
  assert.equal((await navPromise).url, '/');
  // navegação online: pega a versão nova (no-store) e atualiza o cache
  const fresh = { ok: true, url: 'versao-nova', clone() { return this; } };
  let navFetchOpts = null;
  swFetch = async (url, opts) => { navFetchOpts = opts; return fresh; };
  listeners.fetch({
    request: { method: 'GET', url: base + '/', mode: 'navigate' },
    respondWith: p => { navPromise = p; },
    waitUntil: () => {},
  });
  assert.equal(await navPromise, fresh);
  assert.equal(navFetchOpts && navFetchOpts.cache, 'no-store',
    'página buscada sem cache HTTP');
  await new Promise(r => setTimeout(r, 10));
  assert.equal(store.get('/'), fresh);
  console.log('ok PWA (manifesto, ícones 192/512/maskable, sw rede-primeiro + offline, API fora do cache)');

  // ---- atualização automática da página (harness do bloco real) ----
  const updStart = pageHtml.indexOf('(function autoUpdate()');
  const updEnd = pageHtml.indexOf('\n})();', updStart);
  assert.ok(updStart > 0 && updEnd > updStart, 'bloco autoUpdate presente');
  const updCode = pageHtml.slice(updStart, updEnd + '\n})();'.length);

  function fakePage({ storages, etagRef, clock }) {
    const screens = {
      'screen-menu': true, 'screen-ranking': false, 'screen-shop': false,
      'screen-game': false,
    };
    let overlayActive = false;
    const els = {};
    const elFor = id => els[id] || (els[id] = {
      innerHTML: '',
      classList: {
        contains: c => c === 'active' ? !!screens[id] : false,
        add: () => {}, remove: () => {},
      },
    });
    const handlers = {}, docHandlers = {}, timeouts = [], intervals = [];
    let reloads = 0, regUpdates = 0;
    const swHandlers = {};
    const sandbox2 = {
      console, Promise, Number, String,
      Date: { now: () => clock.now },
      window: {},
      $: elFor,
      document: {
        hidden: false,
        querySelector: sel => sel === '.overlay.active' && overlayActive ? {} : null,
        addEventListener: (n, fn) => { docHandlers[n] = fn; },
      },
      navigator: {
        serviceWorker: {
          controller: {}, // já tinha SW: troca de controle = versão nova
          addEventListener: (n, fn) => { swHandlers[n] = fn; },
          register: async () => ({ update: async () => { regUpdates++; } }),
        },
      },
      location: {
        protocol: 'https:', hostname: 'torre-maluca-two.vercel.app',
        reload: () => { reloads++; },
      },
      localStorage: storages.local,
      sessionStorage: storages.session,
      fetch: async () => ({
        ok: true,
        headers: { get: h => h === 'etag' ? etagRef.value : null },
      }),
      addEventListener: (n, fn) => { handlers[n] = fn; },
      setTimeout: fn => { timeouts.push(fn); return timeouts.length; },
      setInterval: fn => { intervals.push(fn); return intervals.length; },
    };
    vm.runInNewContext(updCode, sandbox2);
    return {
      screens, handlers, docHandlers, swHandlers, timeouts,
      setOverlay: v => { overlayActive = v; },
      reloads: () => reloads,
      regUpdates: () => regUpdates,
      flushTimeouts: () => { while (timeouts.length) timeouts.shift()(); },
      maybeReload: () => sandbox2.window.__tmMaybeReload(),
      toastHtml: () => elFor('toast').innerHTML,
    };
  }
  const mkStorage = () => {
    const m = new Map();
    return { getItem: k => m.has(k) ? m.get(k) : null,
             setItem: (k, v) => m.set(k, String(v)) };
  };
  const tick = () => new Promise(r => setTimeout(r, 10));

  // SW novo chega NO MEIO DA PARTIDA: não recarrega; volta ao menu: recarrega 1x
  {
    const storages = { local: mkStorage(), session: mkStorage() };
    const etagRef = { value: '"v1"' };
    const clock = { now: 1000000 };
    const page = fakePage({ storages, etagRef, clock });
    page.handlers.load(); await tick(); // registra + primeira checagem
    assert.equal(page.regUpdates(), 1, 'registration.update() ao abrir');
    assert.equal(page.reloads(), 0, 'primeira visita não recarrega');
    // partida em andamento
    page.screens['screen-menu'] = false; page.screens['screen-game'] = true;
    page.swHandlers.controllerchange(); // SW novo assumiu
    page.flushTimeouts(); await tick();
    assert.equal(page.reloads(), 0, 'não recarrega no meio da partida');
    // overlay de fim de partida aberto: ainda espera
    page.screens['screen-game'] = false; page.screens['screen-menu'] = true;
    page.setOverlay(true);
    page.maybeReload(); page.flushTimeouts();
    assert.equal(page.reloads(), 0, 'não recarrega com overlay aberto');
    // menu livre: recarrega uma vez, com recadinho
    page.setOverlay(false);
    page.maybeReload();
    assert.match(page.toastHtml(), /Atualizando/);
    page.flushTimeouts();
    assert.equal(page.reloads(), 1, 'recarrega ao voltar pro menu');
    page.swHandlers.controllerchange();
    page.maybeReload(); page.flushTimeouts();
    assert.equal(page.reloads(), 1, 'recarrega uma vez só (sem loop)');
  }
  // Publicação só do index.html: ETag novo ao voltar pro app dispara;
  // trava anti-loop segura recarregamento repetido em 30s
  {
    const storages = { local: mkStorage(), session: mkStorage() };
    const etagRef = { value: '"a"' };
    const clock = { now: 2000000 };
    const page = fakePage({ storages, etagRef, clock });
    page.handlers.load(); await tick();
    assert.equal(page.reloads(), 0);
    etagRef.value = '"b"'; // publicou versão nova
    clock.now += 60000;
    page.docHandlers.visibilitychange(); await tick(); // voltou pro app
    page.flushTimeouts();
    assert.equal(page.reloads(), 1, 'ETag novo recarrega no menu');
    // página recarregada, outra publicação segundos depois: trava segura
    etagRef.value = '"c"';
    clock.now += 5000;
    const page2 = fakePage({ storages, etagRef, clock });
    page2.handlers.load(); await tick();
    page2.flushTimeouts();
    assert.equal(page2.reloads(), 0, 'trava anti-loop: sem recarregar de novo em 30s');
    clock.now += 31000;
    page2.maybeReload(); page2.flushTimeouts();
    assert.equal(page2.reloads(), 1, 'passados 30s, atualização pendente recarrega');
  }
  console.log('ok atualização automática (SW novo + ETag, espera menu, uma vez só, anti-loop)');

  // ---- menu: botões novos clicam igual (harness do renderMenu real) ----
  {
    const menuStart = pageHtml.indexOf('const escapeHtml =');
    const menuEnd = pageHtml.indexOf("\ndocument.querySelectorAll('#ui-diff button')", menuStart);
    assert.ok(menuStart > 0 && menuEnd > menuStart, 'bloco do menu presente');
    const menuCode = pageHtml.slice(menuStart, menuEnd);
    const handlerEnd = pageHtml.indexOf("\n$('btn-send-feedback')", menuEnd);
    assert.ok(handlerEnd > menuEnd, 'handlers do menu presentes');
    const handlerCode = pageHtml.slice(menuEnd + 1, handlerEnd);

    const els = {};
    const makeEl = id => {
      const el = {
        id, textContent: '', style: {}, dataset: {}, children: [], scrollTop: 0,
        attrs: {}, _html: '', _classes: new Set(),
        setAttribute(k, v) { this.attrs[k] = v; },
        appendChild(child) { this.children.push(child); return child; },
      };
      el.classList = {
        toggle: (c, force) => { if (force) el._classes.add(c); else el._classes.delete(c); },
        add: c => el._classes.add(c), remove: c => el._classes.delete(c),
        contains: c => el._classes.has(c),
      };
      Object.defineProperty(el, 'innerHTML', {
        get() { return this._html; },
        set(v) {
          this._html = v;
          if (id === 'ui-phases' && v === '') this.children = [];
          if (id === 'menu-account') {
            delete els['btn-account']; delete els['btn-account-exit'];
            delete els['btn-account-code'];
            if (v.includes('id="btn-account"')) els['btn-account'] = makeEl('btn-account');
            if (v.includes('id="btn-account-exit"')) {
              els['btn-account-exit'] = makeEl('btn-account-exit');
            }
            if (v.includes('id="btn-account-code"')) {
              els['btn-account-code'] = makeEl('btn-account-code');
            }
          }
        },
      });
      return el;
    };
    const elForMenu = id => els[id] || (els[id] = makeEl(id));
    const diffBtns = ['easy', 'medium', 'hard'].map(diff => {
      const b = makeEl('diff-' + diff); b.dataset.diff = diff; return b;
    });
    const calls = { shop: [], show: [], removed: [], confirm: 0 };
    const menuSandbox = {
      console, Promise,
      $: elForMenu,
      document: {
        createElement: () => makeEl(''),
        querySelectorAll: sel => sel === '#ui-diff button' ? diffBtns : [],
      },
      token: 'tok', nickname: 'Fsg', selectedPhase: 2,
      state: { coins: 102, premium: false, unlockedPhase: 3, stars: { 1: 2, 2: 3 },
        difficulty: 'hard', inventory: { refill: 4 } },
      PHASES: Array.from({ length: 25 }, (_, i) => ({
        n: i + 1, name: i === 1 ? 'Praia Tropical' : 'Fase ' + (i + 1),
        floors: 20 + i * 2, perfects: 5 + i, thumb: ['#123456', '#abcdef'],
      })),
      DIFFS: { easy: { label: 'Fácil' }, medium: { label: 'Médio' }, hard: { label: 'Hard' } },
      bestFor: () => 0,
      updateLivesClock: () => {},
      gameConfirm: async () => { calls.confirm++; return true; },
      localStorage: { removeItem: k => calls.removed.push(k) },
      show: id => calls.show.push(id),
      renderAccount: () => {},
      openShop: tab => calls.shop.push(tab),
      saveLocal: () => {}, sync: () => {},
    };
    vm.runInNewContext(menuCode, menuSandbox);
    vm.runInNewContext(handlerCode, menuSandbox);
    menuSandbox.renderMenu();
    // logado, sem Premium: coroa desenhada, nome + selo + sair separado
    assert.match(elForMenu('ui-premium-btn').innerHTML, /premium-crown/);
    assert.match(elForMenu('ui-premium-btn').innerHTML, /<span>Premium<\/span>/);
    assert.equal(elForMenu('ui-premium-btn').classList.contains('is-active'), false);
    assert.match(elForMenu('menu-account').innerHTML, />Fsg</);
    assert.match(elForMenu('menu-account').innerHTML, /saved-seal/);
    assert.ok(els['btn-account-exit'], 'sair é botão separado');
    assert.match(elForMenu('menu-phase-info').innerHTML, /meta 22 andares \+ ★6/);
    assert.match(elForMenu('menu-phase-info').innerHTML, /recorde 0 andares/);
    assert.doesNotMatch(elForMenu('menu-phase-info').innerHTML, /Hard · recorde/);
    // cliques: Premium abre loja (coins), Loja abre power-ups, Feedback abre formulário
    els['ui-premium-btn'].onclick();
    els['btn-shop'].onclick();
    els['btn-feedback'].onclick();
    assert.deepEqual(calls.shop, ['coins', 'powerups']);
    assert.deepEqual(calls.show, ['screen-feedback']);
    // botão Código (logado) abre a tela da conta pra gerar novo código
    assert.ok(els['btn-account-code'], 'botão de código na conta logada');
    els['btn-account-code'].onclick();
    assert.deepEqual(calls.show, ['screen-feedback', 'screen-account']);
    // sair pede confirmação, limpa a conta e o menu vira chamada de login
    await els['btn-account-exit'].onclick();
    assert.equal(calls.confirm, 1);
    assert.deepEqual(calls.removed, ['tm_token', 'tm_nickname']);
    assert.equal(menuSandbox.token, '');
    assert.match(elForMenu('menu-account').innerHTML, /Minha conta/);
    assert.match(elForMenu('menu-account').innerHTML, /salvar progresso/);
    els['btn-account'].onclick();
    assert.deepEqual(calls.show,
      ['screen-feedback', 'screen-account', 'screen-account']);
    // Premium ativo: estado próprio (sem cara de compra) e apelido escapado
    menuSandbox.state.premium = true;
    menuSandbox.token = 'tok'; menuSandbox.nickname = '<b>Fsg</b>';
    menuSandbox.renderMenu();
    assert.equal(elForMenu('ui-premium-btn').classList.contains('is-active'), true);
    assert.match(elForMenu('ui-premium-btn').innerHTML, /Premium ativo/);
    assert.match(elForMenu('ui-premium-btn').innerHTML, /premium-check/);
    assert.match(elForMenu('menu-account').innerHTML, /&lt;b&gt;Fsg&lt;\/b&gt;/);
    assert.doesNotMatch(elForMenu('menu-account').innerHTML, /<b>Fsg<\/b>/);
    console.log('ok menu organizado (Premium/conta/feedback novos, cliques iguais)');
  }

  console.log('\nTODOS OS TESTES PASSARAM');
  process.exit(0);
})().catch(e => { console.error('FALHOU:', e); process.exit(1); });
