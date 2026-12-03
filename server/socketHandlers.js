/**
 * =====================================================================
 *  server/socketHandlers.js — LES MESSAGES ÉCHANGÉS AVEC LES JOUEURS
 * =====================================================================
 *
 *  Chaque navigateur ouvre une connexion temps réel (WebSocket) avec le
 *  serveur grâce à Socket.IO. Ce fichier liste tous les messages que le
 *  client peut envoyer, et ce que le serveur fait en retour.
 *
 *  Convention : la plupart des messages ont une "réponse" (callback)
 *  de la forme { ok: true, ... } ou { ok: false, error: "message" }.
 */
const { UserError } = require('./errors');

module.exports = function registerSocketHandlers(io, socket, manager) {
  /**
   * Enveloppe de sécurité : exécute le traitement, attrape les erreurs
   * et renvoie toujours une réponse propre au client.
   */
  const handle = (fn) => (data, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    try {
      const result = fn(data || {});
      reply({ ok: true, ...(result || {}) });
    } catch (err) {
      if (!(err instanceof UserError)) console.error('Erreur inattendue :', err);
      reply({ ok: false, error: err instanceof UserError ? err.message : 'Erreur du serveur.' });
    }
  };

  /** La salle et l'identifiant du joueur liés à cette connexion. */
  function context() {
    const room = socket.data.roomCode ? manager.getRoom(socket.data.roomCode) : null;
    if (!room || !room.players.has(socket.data.playerId)) {
      throw new UserError("Vous n'êtes dans aucune salle.");
    }
    return { room, playerId: socket.data.playerId };
  }

  function gameContext() {
    const ctx = context();
    if (!ctx.room.game) throw new UserError("Aucune partie en cours.");
    return { ...ctx, game: ctx.room.game };
  }

  /** Si la connexion était déjà dans une salle, on la quitte. */
  function leaveCurrentRoom() {
    const room = socket.data.roomCode ? manager.getRoom(socket.data.roomCode) : null;
    if (room && room.players.has(socket.data.playerId)) room.leave(socket.data.playerId, socket);
  }

  /* ------------------------- SALLES ------------------------------- */

  socket.on('room:create', handle(({ name }) => {
    leaveCurrentRoom();
    const room = manager.createRoom();
    const player = room.addPlayer(name, socket);
    return { code: room.code, playerId: player.id, secret: player.secret };
  }));

  socket.on('room:join', handle(({ code, name }) => {
    const room = manager.getRoom(code);
    if (!room) throw new UserError('Aucune salle avec ce code.');
    leaveCurrentRoom();
    const player = room.addPlayer(name, socket);
    return { code: room.code, playerId: player.id, secret: player.secret };
  }));

  socket.on('room:rejoin', handle(({ code, playerId, secret }) => {
    const room = manager.getRoom(code);
    if (!room) throw new UserError("Cette salle n'existe plus.");
    const player = room.rejoin(playerId, secret, socket);
    return { code: room.code, playerId: player.id };
  }));

  socket.on('room:leave', handle(() => {
    leaveCurrentRoom();
  }));

  /* ------------------------- LOBBY -------------------------------- */

  socket.on('lobby:ready', handle(({ ready }) => {
    const { room, playerId } = context();
    room.setReady(playerId, ready);
  }));

  socket.on('lobby:settings', handle(({ settings }) => {
    const { room, playerId } = context();
    room.updateSettings(playerId, settings);
  }));

  socket.on('lobby:start', handle(() => {
    const { room, playerId } = context();
    room.start(playerId);
  }));

  /* ------------------------- PARTIE ------------------------------- */

  // Les déplacements sont très fréquents : pas de réponse, pas de log.
  socket.on('game:move', (data) => {
    const room = socket.data.roomCode ? manager.getRoom(socket.data.roomCode) : null;
    if (room && room.game) room.game.handleMove(socket.data.playerId, data);
  });

  socket.on('game:taskStart', handle(({ taskId }) => {
    const { game, playerId } = gameContext();
    return game.handleTaskStart(playerId, taskId);
  }));

  socket.on('game:taskCancel', handle(() => {
    const { game, playerId } = gameContext();
    game.handleTaskCancel(playerId);
  }));

  socket.on('game:taskComplete', handle(({ taskId }) => {
    const { game, playerId } = gameContext();
    return game.handleTaskComplete(playerId, taskId);
  }));

  socket.on('game:kill', handle(({ targetId }) => {
    const { game, playerId } = gameContext();
    game.handleKill(playerId, targetId);
  }));

  socket.on('game:report', handle(({ bodyId }) => {
    const { game, playerId } = gameContext();
    game.handleReport(playerId, bodyId);
  }));

  socket.on('game:emergency', handle(() => {
    const { game, playerId } = gameContext();
    game.handleEmergency(playerId);
  }));

  /* ------------------------- RÉUNIONS ----------------------------- */

  socket.on('meeting:chat', handle(({ text }) => {
    const { game, playerId } = gameContext();
    game.handleChat(playerId, text);
  }));

  socket.on('meeting:vote', handle(({ targetId }) => {
    const { game, playerId } = gameContext();
    game.handleVote(playerId, targetId);
  }));

  /* ------------------------- DÉCONNEXION -------------------------- */

  socket.on('disconnect', () => {
    const room = socket.data.roomCode ? manager.getRoom(socket.data.roomCode) : null;
    if (room) room.handleDisconnect(socket.data.playerId);
  });
};
