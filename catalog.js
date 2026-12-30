'use strict';
// Catálogo oficial da loja (preços definidos pelo Flávio — não alterar sem ele pedir).
const PRODUCTS = {
  premium: {
    id: 'premium', kind: 'premium', title: 'Torre Premium — 1 mês',
    price: 15.00, coins: 0,
    fallbackLink: 'https://mpago.la/2VVtJPW',
    perks: ['25 vidas', 'Moedas em 1,5x', 'Reviver grátis 1x por partida',
      'Guia de mira no Hard', '10 itens exclusivos na loja'],
  },
  coins600: {
    id: 'coins600', kind: 'coins', title: '600 moedas — Torre Maluca',
    price: 4.90, coins: 600, fallbackLink: 'https://mpago.la/2313M7D',
  },
  coins1800: {
    id: 'coins1800', kind: 'coins', title: '1.800 moedas — Torre Maluca',
    price: 9.90, coins: 1800, fallbackLink: 'https://mpago.la/1bAdTyQ',
  },
  coins5000: {
    id: 'coins5000', kind: 'coins', title: '5.000 moedas — Torre Maluca',
    price: 13.99, coins: 5000, fallbackLink: 'https://mpago.la/1WZSy8o',
  },
};
module.exports = { PRODUCTS };
