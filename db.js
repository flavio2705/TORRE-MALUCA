'use strict';
/**
 * Armazenamento:
 * - Produção (Vercel): Postgres gratuito (Neon) via DATABASE_URL.
 * - Local/sem banco: arquivo data.json (só para testar no computador;
 *   na hospedagem o disco é temporário, por isso o banco é obrigatório lá).
 */
const fs = require('fs');
const path = require('path');

const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let pool = null;
let schemaReady = null;

function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({
      connectionString: DATABASE_URL,
      ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: false },
      max: 3,
    });
  }
  return pool;
}

async function ensureSchema() {
  if (!DATABASE_URL) return;
  if (!schemaReady) {
    schemaReady = (async () => {
      const p = getPool();
      await p.query(`CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY, nickname TEXT UNIQUE NOT NULL,
        pass_hash TEXT NOT NULL, state JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await p.query(`CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY, player_id TEXT NOT NULL, product_id TEXT NOT NULL,
        amount NUMERIC(10,2) NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
        preference_id TEXT, payment_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(), confirmed_at TIMESTAMPTZ)`);
      await p.query(`CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    })();
  }
  return schemaReady;
}

// ---- fallback em arquivo (desenvolvimento local) ----
const FILE = path.join(process.env.VERCEL ? '/tmp' : __dirname, 'data.json');
function readFile() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch { return { players: {}, orders: {}, settings: {} }; }
}
function writeFile(d) { fs.writeFileSync(FILE, JSON.stringify(d, null, 2)); }

const db = {
  usingPostgres: !!DATABASE_URL,

  async getPlayerByNickname(nickname) {
    if (DATABASE_URL) {
      await ensureSchema();
      const r = await getPool().query('SELECT * FROM players WHERE lower(nickname)=lower($1)', [nickname]);
      return r.rows[0] ? rowToPlayer(r.rows[0]) : null;
    }
    const d = readFile();
    return Object.values(d.players).find(p => p.nickname.toLowerCase() === nickname.toLowerCase()) || null;
  },
  async getPlayerById(id) {
    if (DATABASE_URL) {
      await ensureSchema();
      const r = await getPool().query('SELECT * FROM players WHERE id=$1', [id]);
      return r.rows[0] ? rowToPlayer(r.rows[0]) : null;
    }
    return readFile().players[id] || null;
  },
  async createPlayer(player) {
    if (DATABASE_URL) {
      await ensureSchema();
      await getPool().query(
        'INSERT INTO players (id, nickname, pass_hash, state) VALUES ($1,$2,$3,$4)',
        [player.id, player.nickname, player.passHash, JSON.stringify(player.state)]);
      return player;
    }
    const d = readFile(); d.players[player.id] = player; writeFile(d); return player;
  },
  async savePlayerState(id, state) {
    if (DATABASE_URL) {
      await ensureSchema();
      await getPool().query('UPDATE players SET state=$2 WHERE id=$1', [id, JSON.stringify(state)]);
      return;
    }
    const d = readFile(); if (d.players[id]) { d.players[id].state = state; writeFile(d); }
  },
  async listPlayers() {
    if (DATABASE_URL) {
      await ensureSchema();
      const r = await getPool().query('SELECT id, nickname, state FROM players');
      return r.rows.map(rowToPlayer);
    }
    return Object.values(readFile().players);
  },

  async createOrder(order) {
    if (DATABASE_URL) {
      await ensureSchema();
      await getPool().query(
        `INSERT INTO orders (id, player_id, product_id, amount, status, preference_id, payment_id)
         VALUES ($1,$2,$3,$4,'pending',$5,$6)`,
        [order.id, order.playerId, order.productId, order.amount,
          order.preferenceId || null,
          order.paymentId != null ? String(order.paymentId) : null]);
      return order;
    }
    const d = readFile(); d.orders[order.id] = { ...order, status: 'pending' }; writeFile(d);
    return d.orders[order.id];
  },
  async getOrder(id) {
    if (DATABASE_URL) {
      await ensureSchema();
      const r = await getPool().query('SELECT * FROM orders WHERE id=$1', [id]);
      return r.rows[0] ? rowToOrder(r.rows[0]) : null;
    }
    return readFile().orders[id] || null;
  },
  async listPendingOrders() {
    if (DATABASE_URL) {
      await ensureSchema();
      const r = await getPool().query(
        "SELECT * FROM orders WHERE status='pending' AND created_at > now() - interval '7 days' ORDER BY created_at DESC LIMIT 100");
      return r.rows.map(rowToOrder);
    }
    return Object.values(readFile().orders).filter(o => o.status === 'pending');
  },
  /** Marca confirmado uma única vez. Retorna true só para quem venceu a corrida. */
  async confirmOrderOnce(id, paymentId) {
    if (DATABASE_URL) {
      await ensureSchema();
      const r = await getPool().query(
        `UPDATE orders SET status='confirmed', payment_id=$2, confirmed_at=now()
         WHERE id=$1 AND status='pending' RETURNING id`, [id, String(paymentId || '')]);
      return r.rowCount === 1;
    }
    const d = readFile();
    const o = d.orders[id];
    if (!o || o.status !== 'pending') return false;
    o.status = 'confirmed'; o.paymentId = String(paymentId || '');
    o.confirmedAt = new Date().toISOString(); writeFile(d);
    return true;
  },

  async getSetting(key) {
    if (DATABASE_URL) {
      await ensureSchema();
      const r = await getPool().query('SELECT value FROM settings WHERE key=$1', [key]);
      return r.rows[0] ? r.rows[0].value : null;
    }
    return readFile().settings[key] || null;
  },
  async setSetting(key, value) {
    if (DATABASE_URL) {
      await ensureSchema();
      await getPool().query(
        'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2',
        [key, value]);
      return;
    }
    const d = readFile(); d.settings[key] = value; writeFile(d);
  },
};

function rowToPlayer(r) {
  return { id: r.id, nickname: r.nickname, passHash: r.pass_hash, state: r.state };
}
function rowToOrder(r) {
  return {
    id: r.id, playerId: r.player_id, productId: r.product_id,
    amount: Number(r.amount), status: r.status,
    preferenceId: r.preference_id, paymentId: r.payment_id,
    createdAt: r.created_at, confirmedAt: r.confirmed_at,
  };
}

module.exports = db;
