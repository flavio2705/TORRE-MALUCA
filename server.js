'use strict';
// Servidor local para testar no computador: `npm start` e abra http://localhost:3000
// Na Vercel quem roda é o index.js (este arquivo só liga a porta aqui).
const app = require('./index');

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`Torre Maluca em http://localhost:${PORT}`));
}

module.exports = app;
