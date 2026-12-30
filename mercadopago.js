'use strict';
/**
 * Mercado Pago — Checkout Pro com confirmação automática.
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

async function getPayment(paymentId) {
  return mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`);
}

/** Busca pagamentos de um pedido pela external_reference (verificação ativa). */
async function searchPaymentsByReference(orderId) {
  const data = await mpFetch(
    `/v1/payments/search?external_reference=${encodeURIComponent(orderId)}&sort=date_created&criteria=desc`);
  return (data && data.results) || [];
}

module.exports = { configured, createPreference, getPayment, searchPaymentsByReference };
