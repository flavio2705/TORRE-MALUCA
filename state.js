'use strict';
const { PRODUCTS } = require('./catalog');

const FREE_LIVES = 5;
const PREMIUM_LIVES = 25;
const LIFE_RECHARGE_MS = 120 * 60 * 1000; // 1 vida a cada 120 minutos (pedido do Flávio)

function defaultState() {
  return {
    coins: 120,
    lives: FREE_LIVES,
    livesUpdatedAt: Date.now(),
    unlockedPhase: 1,          // maior fase liberada (1..25)
    stars: {},                 // { "1": 3, ... }
    best: {},                  // recorde de andares por fase
    inventory: {},             // power-ups { revive: 1, ... }
    ownedVisuals: ['hook-basic', 'bg-basic', 'block-basic'],
    equipped: { hook: 'hook-basic', bg: 'bg-basic', block: 'block-basic' },
    premiumUntil: 0,           // timestamp; 0 = sem Premium
    lastChestDay: '',          // 'YYYY-MM-DD' do baú grátis (1x/dia)
    difficulty: 'easy',
  };
}

function isPremium(state) { return state.premiumUntil > Date.now(); }
function maxLives(state) { return isPremium(state) ? PREMIUM_LIVES : FREE_LIVES; }

/** Recarrega vidas pelo tempo passado. */
function refreshLives(state) {
  const max = maxLives(state);
  const now = Date.now();
  if (state.lives >= max) { state.lives = Math.min(state.lives, max); state.livesUpdatedAt = now; return state; }
  if (!Number.isFinite(state.livesUpdatedAt) || state.livesUpdatedAt > now) {
    state.livesUpdatedAt = now; return state;
  }
  const elapsed = now - state.livesUpdatedAt;
  const gained = Math.floor(elapsed / LIFE_RECHARGE_MS);
  if (gained > 0) {
    state.lives = Math.min(max, state.lives + gained);
    state.livesUpdatedAt = state.lives >= max ? now
      : state.livesUpdatedAt + gained * LIFE_RECHARGE_MS;
  }
  return state;
}

/**
 * Aceita o progresso vindo do jogo, com tetos de sanidade.
 * Moedas/inventário/visuais pagos NÃO são aceitos daqui: quem manda neles
 * é o servidor (compra confirmada e ações de gastar/comprar com moedas).
 * Aqui só entram progresso de fases, recordes, dificuldade e equipados
 * que o jogador realmente possui.
 */
function mergeProgress(state, incoming) {
  if (!incoming || typeof incoming !== 'object') return state;
  const clampInt = (v, min, max, fallback) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  // Fase liberada: avança no máximo 1 por sincronização (venceu a anterior).
  const wanted = clampInt(incoming.unlockedPhase, 1, 25, state.unlockedPhase);
  if (wanted > state.unlockedPhase) state.unlockedPhase = Math.min(wanted, state.unlockedPhase + 1);
  if (incoming.stars && typeof incoming.stars === 'object') {
    for (const [k, v] of Object.entries(incoming.stars)) {
      const phase = clampInt(k, 1, 25, 0);
      if (phase) state.stars[phase] = Math.max(state.stars[phase] || 0, clampInt(v, 0, 3, 0));
    }
  }
  if (incoming.best && typeof incoming.best === 'object') {
    for (const [k, v] of Object.entries(incoming.best)) {
      const phase = clampInt(k, 1, 25, 0);
      if (phase) state.best[phase] = Math.max(state.best[phase] || 0, clampInt(v, 0, 500, 0));
    }
  }
  if (['easy', 'medium', 'hard'].includes(incoming.difficulty)) {
    state.difficulty = incoming.difficulty;
  }
  if (incoming.equipped && typeof incoming.equipped === 'object') {
    for (const slot of ['hook', 'bg', 'block']) {
      const item = incoming.equipped[slot];
      if (typeof item === 'string' && state.ownedVisuals.includes(item)) {
        state.equipped[slot] = item;
      }
    }
  }
  return state;
}

/** Credita moedas ganhas jogando, com teto por sincronização e multiplicador Premium. */
function creditGameplayCoins(state, claimed) {
  const n = Math.floor(Number(claimed) || 0);
  if (n <= 0) return 0;
  const capped = Math.min(n, 300);
  const total = Math.floor(capped * (isPremium(state) ? 1.5 : 1));
  state.coins += total;
  return total;
}

/** Libera o produto de um pedido confirmado. Chamado uma única vez por pedido. */
function grantProduct(state, productId) {
  const product = PRODUCTS[productId];
  if (!product) return state;
  if (product.kind === 'premium') {
    const base = Math.max(Date.now(), state.premiumUntil || 0);
    state.premiumUntil = base + 30 * 24 * 60 * 60 * 1000;
    state.lives = PREMIUM_LIVES;
    state.livesUpdatedAt = Date.now();
  } else if (product.kind === 'coins') {
    state.coins += product.coins;
  }
  return state;
}

function publicState(state) {
  refreshLives(state);
  const max = maxLives(state);
  return {
    ...state, premium: isPremium(state), maxLives: max,
    // Pro relógio do cliente bater com a recarga real do servidor,
    // mesmo se o relógio do aparelho estiver um pouco diferente.
    lifeRechargeMs: LIFE_RECHARGE_MS,
    nextLifeAt: state.lives < max ? state.livesUpdatedAt + LIFE_RECHARGE_MS : null,
    serverNow: Date.now(),
  };
}

module.exports = {
  FREE_LIVES, PREMIUM_LIVES, LIFE_RECHARGE_MS,
  defaultState, isPremium, maxLives, refreshLives,
  mergeProgress, creditGameplayCoins, grantProduct, publicState,
};
