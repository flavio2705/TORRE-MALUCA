'use strict';
/**
 * Torre Maluca — entrada do servidor (todos os arquivos na raiz, sem pastas).
 *
 * Na Vercel: ela detecta este arquivo (index.js importando express) e roda
 * o jogo inteiro como uma única função — página + rotas /api/*.
 * No computador: `npm start` (server.js) abre em http://localhost:3000
 */
const path = require('path');
const express = require('express');
const { handler } = require('./handler');

const app = express();

// API do jogo (conta, loja, pedidos, webhook do Mercado Pago).
// Sem express.json(): quem lê o corpo da requisição é o handler.js.
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return handler(req, res);
  return next();
});

// Página do jogo.
app.get(['/', '/index.html'], (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// PWA instalável: manifesto, service worker e ícones (lista fechada,
// nenhum outro arquivo do servidor é exposto).
const PWA_FILES = {
  '/manifest.webmanifest': 'application/manifest+json; charset=utf-8',
  '/sw.js': 'text/javascript; charset=utf-8',
  '/icon-192.png': 'image/png',
  '/icon-512.png': 'image/png',
  '/icon-maskable-512.png': 'image/png',
  '/apple-touch-icon.png': 'image/png',
};
app.get(Object.keys(PWA_FILES), (req, res) => {
  res.set('Content-Type', PWA_FILES[req.path]);
  // sw.js e manifesto sempre frescos, para atualização do app chegar;
  // ícones podem ficar em cache por uma semana.
  res.set('Cache-Control', req.path.endsWith('.png')
    ? 'public, max-age=604800'
    : 'no-cache');
  if (req.path === '/sw.js') res.set('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, req.path.slice(1)));
});

app.use((req, res) => {
  res.status(404).send('Não encontrado');
});

module.exports = app;
