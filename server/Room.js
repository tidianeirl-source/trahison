/**
 * =====================================================================
 *  server/Room.js — UNE SALLE (le lobby + la partie en cours)
 * =====================================================================
 *
 *  Une salle possède :
 *   - un code unique (ex : TRH-5821)
 *   - une liste de joueurs (avec leur statut "Prêt")
 *   - un hôte (le créateur, ou le suivant s'il part)
 *   - des paramètres modifiables par l'hôte
 *   - éventuellement une partie en cours (this.game)
 */
const crypto = require('crypto');
const config = require('./config');
const Game = require('./Game');
const { UserError } = require('./errors');

/** Transforme une valeur en nombre entier compris entre min et max. */
function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Nettoie un pseudo : 1 à 16 caractères, sans balises. */
function cleanName(name) {
  const clean = String(name || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!clean) throw new UserError('Choisissez un pseudo.');
  return clean;
}

class Room {
  /**
   * @param {string} code   code de la salle
   * @param {import('socket.io').Server} io
   * @param {() => void} onEmpty  appelé quand la salle est vide (pour la supprimer)
   */
  constructor(code, io, onEmpty) {
    this.code = code;
    this.io = io;
    this.onEmpty = onEmpty;
    this.players = new Map(); // id → { id, secret, name, color, ready, socketId, connected, ... }
    this.hostId = null;
    this.settings = { ...config.DEFAULT_SETTINGS };
    this.state = 'lobby'; // 'lobby' ou 'playing'
    this.game = null;
  }

  /** Nom du "canal" Socket.IO qui regroupe tous les joueurs de la salle. */
  get channel() {
    return `room:${this.code}`;
  }

  /* ------------------------------------------------------------------
   *  Entrées / sorties de joueurs
   * ------------------------------------------------------------------ */
  addPlayer(name, socket) {
    if (this.state !== 'lobby') throw new UserError('Une partie est déjà en cours dans cette salle.');
    if (this.players.size >= this.settings.maxPlayers) throw new UserError('La salle est pleine.');

    const player = {
      id: crypto.randomUUID(),
      // "secret" = mot de passe de session, permet de revenir après
      // avoir rechargé la page. Il n'est envoyé qu'au joueur concerné.
      secret: crypto.randomBytes(16).toString('hex'),
      name: this.uniqueName(cleanName(name)),
      color: this.freeColor(),
      ready: false,
      socketId: null,
      connected: false,
      disconnectTimer: null,
    };
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    this.attachSocket(player, socket);
    this.broadcastLobby();
    return player;
  }

  /** Relie un joueur à sa connexion (socket). */
  attachSocket(player, socket) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
    player.socketId = socket.id;
    player.connected = true;
    socket.join(this.channel);
    socket.data.roomCode = this.code;
    socket.data.playerId = player.id;
  }

  /** Retour d'un joueur après un rechargement de page / coupure réseau. */
  rejoin(playerId, secret, socket) {
    const player = this.players.get(playerId);
    if (!player || player.secret !== secret) throw new UserError('Session expirée.');
    // Si l'ancienne connexion est toujours ouverte (autre onglet), on la coupe.
    if (player.socketId && player.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(player.socketId);
      if (old) {
        old.data.roomCode = null;
        old.leave(this.channel);
        old.emit('room:kicked', { message: 'Vous vous êtes connecté depuis un autre onglet.' });
      }
    }
    this.attachSocket(player, socket);
    this.broadcastLobby();
    if (this.game) this.game.onReconnect(player.id);
    return player;
  }

  /** Connexion perdue : on laisse un délai pour revenir. */
  handleDisconnect(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;
    player.connected = false;
    player.socketId = null;
    if (this.game) this.game.onDisconnect(playerId);

    const grace = this.state === 'lobby' ? config.DISCONNECT_GRACE_LOBBY_MS : config.DISCONNECT_GRACE_GAME_MS;
    player.disconnectTimer = setTimeout(() => this.removePlayer(playerId), grace);
    this.broadcastLobby();
  }

  /** Retire définitivement un joueur de la salle. */
  removePlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;
    clearTimeout(player.disconnectTimer);
    this.players.delete(playerId);
    if (this.game) this.game.onPlayerLeft(playerId);

    if (this.players.size === 0) {
      if (this.game) this.game.stop();
      this.onEmpty();
      return;
    }
    // Si l'hôte part, le joueur suivant devient l'hôte.
    if (this.hostId === playerId) this.hostId = this.players.keys().next().value;
    this.broadcastLobby();
  }

  /** Départ volontaire (bouton "Quitter"). */
  leave(playerId, socket) {
    socket.leave(this.channel);
    socket.data.roomCode = null;
    socket.data.playerId = null;
    this.removePlayer(playerId);
  }

  isConnected(playerId) {
    const p = this.players.get(playerId);
    return Boolean(p && p.connected);
  }

  uniqueName(name) {
    const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) {
      const candidate = `${name.slice(0, 13)} ${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  freeColor() {
    const used = new Set([...this.players.values()].map((p) => p.color));
    return config.COLORS.find((c) => !used.has(c)) || config.COLORS[0];
  }

  /* ------------------------------------------------------------------
   *  Lobby : prêt, paramètres, lancement
   * ------------------------------------------------------------------ */
  setReady(playerId, ready) {
    if (this.state !== 'lobby') return;
    const player = this.players.get(playerId);
    if (player) player.ready = Boolean(ready);
    this.broadcastLobby();
  }

  updateSettings(playerId, s) {
    if (playerId !== this.hostId) throw new UserError("Seul l'hôte peut modifier les paramètres.");
    if (this.state !== 'lobby') throw new UserError('La partie a déjà commencé.');
    if (!s || typeof s !== 'object') return;
    const cur = this.settings;
    const out = { ...cur };

    if ('maxPlayers' in s) {
      out.maxPlayers = clampInt(s.maxPlayers, Math.max(config.MIN_PLAYERS, this.players.size), config.MAX_PLAYERS_LIMIT, cur.maxPlayers);
    }
    if ('killers' in s) out.killers = s.killers === 'auto' ? 'auto' : clampInt(s.killers, 1, 3, 1);
    if ('durationMin' in s) out.durationMin = clampInt(s.durationMin, 3, 30, cur.durationMin);
    if ('difficulty' in s && config.DIFFICULTIES[s.difficulty]) out.difficulty = s.difficulty;
    if ('discussionSec' in s) out.discussionSec = clampInt(s.discussionSec, 0, 180, cur.discussionSec);
    if ('voteSec' in s) out.voteSec = clampInt(s.voteSec, 10, 120, cur.voteSec);
    if ('killCooldownSec' in s) out.killCooldownSec = clampInt(s.killCooldownSec, 10, 60, cur.killCooldownSec);
    if ('emergencyPerPlayer' in s) out.emergencyPerPlayer = clampInt(s.emergencyPerPlayer, 0, 3, cur.emergencyPerPlayer);
    if ('revealRoleOnEject' in s) out.revealRoleOnEject = Boolean(s.revealRoleOnEject);

    this.settings = out;
    this.broadcastLobby();
  }

  start(playerId) {
    if (playerId !== this.hostId) throw new UserError("Seul l'hôte peut lancer la partie.");
    if (this.state !== 'lobby') throw new UserError('La partie a déjà commencé.');
    const players = [...this.players.values()];
    if (players.length < config.MIN_PLAYERS) {
      throw new UserError(`Il faut au moins ${config.MIN_PLAYERS} joueurs.`);
    }
    const notReady = players.filter((p) => p.id !== this.hostId && !p.ready);
    if (notReady.length) {
      throw new UserError(`En attente de : ${notReady.map((p) => p.name).join(', ')}`);
    }
    this.state = 'playing';
    this.game = new Game(this);
    this.broadcastLobby();
    this.game.start();
  }

  /** Appelé par Game à la fin de la partie : retour au lobby. */
  onGameOver() {
    this.state = 'lobby';
    this.game = null;
    for (const p of this.players.values()) p.ready = false;
    this.broadcastLobby();
  }

  /* ------------------------------------------------------------------
   *  Envois de messages
   * ------------------------------------------------------------------ */
  lobbyPayload() {
    return {
      code: this.code,
      hostId: this.hostId,
      state: this.state,
      minPlayers: config.MIN_PLAYERS,
      maxPlayersLimit: config.MAX_PLAYERS_LIMIT,
      settings: this.settings,
      killersPreview: Game.computeKillerCount(Math.max(this.players.size, 1), this.settings.killers),
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        ready: p.ready || p.id === this.hostId,
        connected: p.connected,
        isHost: p.id === this.hostId,
      })),
    };
  }

  broadcastLobby() {
    this.broadcast('lobby:update', this.lobbyPayload());
  }

  /** Envoie un message à TOUS les joueurs de la salle. */
  broadcast(event, data) {
    this.io.to(this.channel).emit(event, data);
  }

  /** Envoie un message à UN SEUL joueur (utilisé pour les infos secrètes). */
  emitTo(playerId, event, data) {
    const p = this.players.get(playerId);
    if (p && p.connected && p.socketId) this.io.to(p.socketId).emit(event, data);
  }
}

module.exports = Room;
