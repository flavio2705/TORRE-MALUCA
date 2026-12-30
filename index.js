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

app.use((req, res) => {
  res.status(404).send('Não encontrado');
});

module.exports = app;
