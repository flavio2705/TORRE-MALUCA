'use strict';
/* Testes locais (sem pagamento real): node smoke.js */
process.env.PORT = '3199';
delete process.env.MP_ACCESS_TOKEN;
delete process.env.DATABASE_URL;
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
  assert.match(await page.text(), /TORRE/);
  console.log('ok página inicial');

  // health: sem token, automático desligado e dito claramente
  const health = await j('/api/health');
  assert.equal(health.body.paymentAutomatic, false);
  console.log('ok health sem token');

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

  // loja com preços oficiais
  const shop = await j('/api/shop');
  const prices = Object.fromEntries(shop.body.products.map(p => [p.id, p.price]));
  assert.deepEqual(prices, { premium: 15, coins600: 4.9, coins1800: 9.9, coins5000: 13.99 });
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

  // baú 1x/dia
  const chest1 = await j('/api/chest', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(chest1.status, 200);
  const chest2 = await j('/api/chest', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(chest2.status, 409);
  console.log('ok baú grátis 1x/dia');

  console.log('\nTODOS OS TESTES PASSARAM');
  process.exit(0);
})().catch(e => { console.error('FALHOU:', e); process.exit(1); });
