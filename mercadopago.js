'use strict';
/**
 * Mercado Pago — Pix direto (QR + copia e cola na tela do jogo, pagável
 * de qualquer banco, sem login no Mercado Pago) e Checkout Pro para cartão,
 * com confirmação automática.
 * O Access Token vem SOMENTE da variável de ambiente MP_ACCESS_TOKEN
 * (colada pelo dono no painel da hospedagem). Nunca embutir no código.
 */
const API = 'https://api.mercadopago.com';

function token() { return process.env.MP_ACCESS_TOKEN || ''; }
function configured() { return token().length > 10; }

async function mpFetch(path, options = {}) {
  const res = await fetch(API + path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token()}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* mantém null */ }
  if (!res.ok) {
    const err = new Error(`Mercado Pago respondeu ${res.status}`);
    err.status = res.status; err.body = data;
    throw err;
  }
  return data;
}

/** Cria a preferência de pagamento ligada ao pedido (external_reference = id do pedido). */
async function createPreference({ orderId, title, amount, baseUrl }) {
  const body = {
    items: [{
      id: orderId, title, quantity: 1, currency_id: 'BRL',
      unit_price: Number(amount.toFixed(2)),
    }],
    external_reference: orderId,
    notification_url: `${baseUrl}/api/webhook`,
    back_urls: {
      success: `${baseUrl}/?pagamento=ok&pedido=${orderId}`,
      pending: `${baseUrl}/?pagamento=pendente&pedido=${orderId}`,
      failure: `${baseUrl}/?pagamento=falhou&pedido=${orderId}`,
    },
    auto_return: 'approved',
    statement_descriptor: 'TORRE MALUCA',
  };
  const pref = await mpFetch('/checkout/preferences', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': orderId },
    body: JSON.stringify(body),
  });
  return { preferenceId: pref.id, initPoint: pref.init_point };
}

/**
 * Cria um pagamento Pix direto (POST /v1/payments, payment_method_id "pix").
 * A API exige payer.email; quem chama decide o e-mail (genérico do jogo ou
 * o do jogador, se o genérico for recusado). Retorna o QR code (imagem
 * base64) e o código copia e cola para mostrar na própria tela do jogo.
 */
async function createPixPayment({ orderId, title, amount, baseUrl, payerEmail, payerName, expiresInMinutes = 30 }) {
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);
  const body = {
    transaction_amount: Number(amount.toFixed(2)),
    description: title,
    payment_method_id: 'pix',
    external_reference: orderId,
    notification_url: `${baseUrl}/api/webhook`,
    date_of_expiration: expiresAt.toISOString(),
    payer: {
      email: payerEmail,
      ...(payerName ? { first_name: String(payerName).slice(0, 40) } : {}),
    },
    metadata: { order_id: orderId, game: 'torre-maluca' },
  };
  const payment = await mpFetch('/v1/payments', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': orderId },
    body: JSON.stringify(body),
  });
  const data = payment && payment.point_of_interaction
    && payment.point_of_interaction.transaction_data;
  if (!data || !data.qr_code || !data.qr_code_base64) {
    const err = new Error('Mercado Pago não retornou o QR code do Pix.');
    err.body = payment;
    throw err;
  }
  return {
    paymentId: payment.id,
    status: payment.status,
    statusDetail: payment.status_detail || null,
    qrCode: data.qr_code,
    qrCodeBase64: data.qr_code_base64,
    ticketUrl: data.ticket_url || null,
    expiresAt: payment.date_of_expiration || expiresAt.toISOString(),
  };
}

/** Cancela um pagamento Pix ainda pendente (ex.: jogador trocou pra cartão). */
async function cancelPayment(paymentId) {
  return mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'cancelled' }),
  });
}

/** O erro foi por causa do e-mail do pagador? (aí pedimos o e-mail do jogador) */
function isPayerEmailError(err) {
  const text = JSON.stringify((err && err.body) || '') + ' ' + ((err && err.message) || '');
  return /payer/i.test(text) && /(e-?mail|forbidden)/i.test(text);
}

async function getPayment(paymentId) {
  return mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`);
}

/** Busca pagamentos de um pedido pela external_reference (verificação ativa). */
async function searchPaymentsByReference(orderId) {
  const data = await mpFetch(
    `/v1/payments/search?external_reference=${encodeURIComponent(orderId)}&sort=date_created&criteria=desc`);
  return (data && data.results) || [];
}

module.exports = {
  configured, createPreference, createPixPayment, cancelPayment,
  isPayerEmailError, getPayment, searchPaymentsByReference,
};
