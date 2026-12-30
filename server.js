'use strict';
// Servidor local para testar no computador: `npm run dev` e abra http://localhost:3000
// Na Vercel quem roda é api/index.js + a pasta public/ (este arquivo não é usado lá).
const http = require('http');
const fs = require('fs');
const path = require('path');
const { handler } = require('./lib/handler');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) return handler(req, res);
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const full = path.join(PUBLIC, file);
  if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.statusCode = 404; return res.end('Não encontrado');
  }
  res.setHeader('Content-Type', TYPES[path.extname(full)] || 'application/octet-stream');
  fs.createReadStream(full).pipe(res);
});
server.listen(PORT, () => console.log(`Torre Maluca em http://localhost:${PORT}`));
