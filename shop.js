'use strict';
// Itens compráveis com moedas do jogo + exclusivos Premium (10).
const POWERUPS = [
  { id: 'revive', name: 'Reviver', desc: 'Volta pra partida quando a torre cair.', price: 80, icon: '❤️' },
  { id: 'wide', name: 'Bloco Largo', desc: 'Próximo bloco vem bem mais largo.', price: 60, icon: '🧱' },
  { id: 'calm', name: 'Vento Calmo', desc: 'Sem vento por 10 andares.', price: 50, icon: '🍃' },
  { id: 'guide', name: 'Guia Preciso', desc: 'Linha de mira por 10 andares.', price: 40, icon: '🎯' },
  { id: 'shield', name: 'Escudo Anti-Pássaro', desc: 'Obstáculos não empurram seu bloco por 10 andares.', price: 70, icon: '🛡️' },
  { id: 'magnet', name: 'Ímã Perfeito', desc: 'Encaixes quase perfeitos viram perfeitos.', price: 90, icon: '🧲' },
  { id: 'slow', name: 'Tempo Lento', desc: 'Guindaste mais lento por 10 andares.', price: 60, icon: '🐢' },
  { id: 'steel', name: 'Bloco de Aço', desc: 'Próximo bloco não encolhe no erro.', price: 110, icon: '⚙️' },
  { id: 'double', name: 'Moedas em Dobro', desc: 'Dobra as moedas desta partida.', price: 50, icon: '🪙' },
  { id: 'refill', name: 'Recarregar Vidas', desc: 'Enche suas vidas na hora.', price: 100, icon: '🔋' },
  { id: 'anchor', name: 'Âncora Antigelo', desc: 'Gelo e gelatina não escorregam nesta partida.', price: 0, icon: '⚓', premiumOnly: true },
  { id: 'firm', name: 'Forma Firme', desc: 'Blocos firmes: sem tremida nem quique.', price: 0, icon: '💪', premiumOnly: true },
];

const VISUALS = [
  { id: 'hook-basic', slot: 'hook', name: 'Clássico', desc: 'O de sempre.', price: 0, color: '#f59e0b' },
  { id: 'hook-gold', slot: 'hook', name: 'Dourado', desc: 'Gancho banhado a ouro.', price: 250, color: '#facc15' },
  { id: 'hook-neon', slot: 'hook', name: 'Neon', desc: 'Brilha no escuro da cidade.', price: 350, color: '#22d3ee' },
  { id: 'hook-robot', slot: 'hook', name: 'Robô', desc: 'Braço mecânico do futuro.', price: 450, color: '#94a3b8' },
  { id: 'hook-pirate', slot: 'hook', name: 'Pirata', desc: 'Âncora de navio pirata.', price: 550, color: '#b45309' },
  { id: 'hook-rainbow', slot: 'hook', name: 'Arco-Íris', desc: 'Cada balanço, uma cor.', price: 700, color: '#a855f7' },
  { id: 'hook-fire', slot: 'hook', name: 'Fogo', desc: 'Deixa rastro de faíscas.', price: 900, color: '#ef4444' },
  { id: 'hook-diamond', slot: 'hook', name: 'Diamante', desc: 'Exclusivo Premium. Brilho de verdade.', price: 0, color: '#e0f2fe', premiumOnly: true },
  { id: 'hook-crown', slot: 'hook', name: 'Coroa Real', desc: 'Exclusivo Premium. Pra realeza da torre.', price: 0, color: '#facc15', premiumOnly: true },
  { id: 'hook-dragon', slot: 'hook', name: 'Dragão', desc: 'Exclusivo Premium. Cospe fumacinha.', price: 0, color: '#16a34a', premiumOnly: true },
  { id: 'bg-basic', slot: 'bg', name: 'Céu da Fase', desc: 'O céu de cada fase.', price: 0, color: '#1e293b' },
  { id: 'bg-sunset', slot: 'bg', name: 'Pôr do Sol', desc: 'Céu laranja de fim de tarde.', price: 300, color: '#fb923c' },
  { id: 'bg-aurora', slot: 'bg', name: 'Aurora', desc: 'Luzes dançando no céu.', price: 450, color: '#34d399' },
  { id: 'bg-candy', slot: 'bg', name: 'Céu de Doces', desc: 'Nuvens de algodão-doce.', price: 500, color: '#f472b6' },
  { id: 'bg-neon', slot: 'bg', name: 'Noite Neon', desc: 'Cidade que nunca dorme.', price: 650, color: '#e879f9' },
  { id: 'bg-galaxy', slot: 'bg', name: 'Galáxia', desc: 'Exclusivo Premium. Entre as estrelas.', price: 0, color: '#312e81', premiumOnly: true },
  { id: 'bg-eclipse', slot: 'bg', name: 'Eclipse', desc: 'Exclusivo Premium. Céu misterioso.', price: 0, color: '#111827', premiumOnly: true },
  { id: 'bg-goldkingdom', slot: 'bg', name: 'Reino Dourado', desc: 'Exclusivo Premium. Tudo que reluz.', price: 0, color: '#b45309', premiumOnly: true },
  { id: 'block-basic', slot: 'block', name: 'Coloridos', desc: 'As carinhas clássicas.', price: 0, color: '#38bdf8' },
  { id: 'block-striped', slot: 'block', name: 'Listrados', desc: 'Listras de obra estilosa.', price: 200, color: '#f97316' },
  { id: 'block-dots', slot: 'block', name: 'Bolinhas', desc: 'Poá em todos os blocos.', price: 300, color: '#f472b6' },
  { id: 'block-neon', slot: 'block', name: 'Neon', desc: 'Blocos que acendem.', price: 500, color: '#22d3ee' },
  { id: 'block-gold', slot: 'block', name: 'Ouro', desc: 'Torre de ouro maciço.', price: 800, color: '#facc15' },
  { id: 'block-crystal', slot: 'block', name: 'Cristal', desc: 'Exclusivo Premium. Transparentes e brilhantes.', price: 0, color: '#bae6fd', premiumOnly: true },
  { id: 'block-galaxy', slot: 'block', name: 'Galáxia', desc: 'Exclusivo Premium. Um universo em cada bloco.', price: 0, color: '#7c3aed', premiumOnly: true },
];

module.exports = { POWERUPS, VISUALS };
