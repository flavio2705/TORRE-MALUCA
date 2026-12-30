'use strict';
const crypto = require('crypto');
const db = require('./db');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

let cachedSecret = null;
async function sessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  let secret = await db.getSetting('session_secret');
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    await db.setSetting('session_secret', secret);
  }
  cachedSecret = secret;
  return secret;
}

async function signToken(playerId) {
  const payload = Buffer.from(JSON.stringify({
    sub: playerId, exp: Date.now() + 1000 * 60 * 60 * 24 * 90,
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', await sessionSecret())
    .update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
async function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', await sessionSecret())
    .update(payload).digest('base64url');
  if (sig.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.sub || data.exp < Date.now()) return null;
    return data.sub;
  } catch { return null; }
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken };
