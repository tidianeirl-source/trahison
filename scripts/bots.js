/**
 * =====================================================================
 *  scripts/bots.js — DES JOUEURS ROBOTS POUR TESTER SEUL(E)
 * =====================================================================
 *
 *  Pas assez d'amis sous la main pour tester ? Lancez des robots qui
 *  rejoignent votre salle, se mettent "Prêt", se promènent et votent.
 *
 *  Utilisation (le serveur doit déjà tourner dans un autre terminal) :
 *      npm run bots -- TRH-1234 3
 *  → 3 robots rejoignent la salle TRH-1234.
 *
 *  Option : SERVER_URL=http://192.168.1.20:3000 npm run bots -- TRH-1234 3
 *
 *  Les robots sont volontairement simples : ils marchent au hasard,
 *  ne font pas de tâches, et votent blanc. Ils ne trichent pas : ils
 *  utilisent exactement les mêmes messages qu'un vrai navigateur.
 */
const { io } = require('socket.io-client');
const World = require('../shared/world');

const code = process.argv[2];
const count = Math.min(14, Math.max(1, Number(process.argv[3]) || 3));
const url = process.env.SERVER_URL || 'http://localhost:3000';

if (!code) {
  console.log('Usage : npm run bots -- <CODE_SALLE> [nombre]');
  console.log('Exemple : npm run bots -- TRH-1234 3');
  process.exit(1);
}

const NAMES = ['Robot Alpha', 'Robot Bravo', 'Robot Charlie', 'Robot Delta', 'Robot Echo',
  'Robot Fox', 'Robot Golf', 'Robot Hotel', 'Robot India', 'Robot Juliet', 'Robot Kilo',
  'Robot Lima', 'Robot Mike', 'Robot Nova'];

function createBot(index) {
  const socket = io(url, { transports: ['websocket'] });
  const bot = { name: NAMES[index], x: 0, y: 0, dir: { x: 0, y: 0 }, playing: false, alive: true, timer: null };

  socket.on('connect', () => {
    socket.emit('room:join', { code, name: bot.name }, (res) => {
      if (!res.ok) {
        console.log(`❌ ${bot.name} : ${res.error}`);
        socket.close();
        return;
      }
      console.log(`🤖 ${bot.name} a rejoint ${res.code}`);
      socket.emit('lobby:ready', { ready: true });
    });
  });

  socket.on('game:init', (data) => {
    bot.x = data.me.x;
    bot.y = data.me.y;
    bot.alive = data.you.alive;
    console.log(`🤖 ${bot.name} est ${data.me.role === 'killer' ? 'TUEUR' : 'innocent'} (affiché pour vous seulement)`);
    clearInterval(bot.timer);
    bot.timer = setInterval(() => walk(bot, socket), 100);
  });

  socket.on('game:state', (snap) => { bot.playing = snap.phase === 'playing'; });
  socket.on('game:correct', ({ x, y }) => { bot.x = x; bot.y = y; });
  socket.on('game:you', (you) => { bot.alive = you.alive; });
  socket.on('meeting:end', ({ x, y }) => { bot.x = x; bot.y = y; });

  // Pendant une réunion : un petit message, puis vote blanc.
  socket.on('meeting:start', () => {
    if (!bot.alive) return;
    setTimeout(() => socket.emit('meeting:chat', { text: 'Bip bip… je réparais des trucs.' }, () => {}), 1000 + Math.random() * 3000);
  });
  socket.on('meeting:stage', ({ stage }) => {
    if (stage === 'vote' && bot.alive) {
      setTimeout(() => socket.emit('meeting:vote', { targetId: 'skip' }, () => {}), 1000 + Math.random() * 2000);
    }
  });

  socket.on('game:over', (data) => {
    clearInterval(bot.timer);
    console.log(`🏁 Partie terminée : victoire des ${data.winner === 'innocents' ? 'innocents' : 'tueurs'}`);
    // Les robots se remettent "Prêt" pour la partie suivante
    setTimeout(() => socket.emit('lobby:ready', { ready: true }), 1500);
  });
}

/** Marche aléatoire en respectant les murs (comme un vrai client). */
function walk(bot, socket) {
  if (!bot.playing) return;
  if (Math.random() < 0.05 || (!bot.dir.x && !bot.dir.y)) {
    const a = Math.random() * Math.PI * 2;
    bot.dir = { x: Math.cos(a), y: Math.sin(a) };
  }
  const step = World.RULES.PLAYER_SPEED * 0.1 * 0.8;
  const nx = bot.x + bot.dir.x * step;
  const ny = bot.y + bot.dir.y * step;
  if (World.isWalkable(nx, ny)) {
    bot.x = nx;
    bot.y = ny;
    socket.emit('game:move', { x: bot.x, y: bot.y });
  } else {
    bot.dir = { x: 0, y: 0 }; // mur : on changera de direction
  }
}

console.log(`Connexion de ${count} robot(s) à ${url}, salle ${code}…`);
for (let i = 0; i < count; i++) setTimeout(() => createBot(i), i * 200);
