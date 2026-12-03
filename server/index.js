/**
 * =====================================================================
 *  server/index.js — POINT DE DÉPART DU SERVEUR
 * =====================================================================
 *  Lancer avec :  npm start
 *
 *  Ce fichier :
 *   1. crée un serveur web (Express) qui envoie les pages du jeu
 *      (dossier public/) et la carte partagée (dossier shared/) ;
 *   2. branche Socket.IO pour la communication en temps réel ;
 *   3. affiche les adresses à donner à vos amis.
 */
const path = require('path');
const http = require('http');
const os = require('os');
const express = require('express');
const { Server } = require('socket.io');

const config = require('./config');
const RoomManager = require('./RoomManager');
const registerSocketHandlers = require('./socketHandlers');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  // Limite la taille des messages reçus (protection basique)
  maxHttpBufferSize: 10_000,
});

// Fichiers du jeu (HTML, CSS, JS du navigateur)
app.use(express.static(path.join(__dirname, '..', 'public')));
// Carte et règles partagées entre client et serveur
app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));

const manager = new RoomManager(io);

// Petite page de santé, utile pour les hébergeurs
app.get('/health', (req, res) => res.json({ ok: true, rooms: manager.rooms.size }));

io.on('connection', (socket) => registerSocketHandlers(io, socket, manager));

/** Liste les adresses IP locales (pour jouer en réseau local / Wi-Fi). */
function localAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

server.listen(config.PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  🔪  TRAHISON — serveur démarré');
  console.log('  ─────────────────────────────────────────────');
  console.log(`  Sur cet ordinateur :   http://localhost:${config.PORT}`);
  for (const ip of localAddresses()) {
    console.log(`  Même Wi-Fi / réseau :   http://${ip}:${config.PORT}`);
  }
  console.log(`  Joueurs minimum :      ${config.MIN_PLAYERS}`);
  console.log('  Arrêter le serveur :   Ctrl + C');
  console.log('');
});
