/**
 * =====================================================================
 *  server/Game.js — LES RÈGLES D'UNE PARTIE
 * =====================================================================
 *
 *  Une instance de Game = une partie en cours dans une salle.
 *  Le serveur est "l'arbitre" : c'est LUI qui décide de tout
 *  (rôles, positions valides, éliminations, votes, victoire).
 *  Le navigateur des joueurs ne fait qu'afficher et envoyer des demandes.
 *
 *  Les phases d'une partie :
 *    'reveal'  → chaque joueur découvre son rôle (quelques secondes)
 *    'playing' → déplacements, tâches, éliminations
 *    'meeting' → réunion : discussion, puis vote, puis résultat
 *    'over'    → partie terminée
 */
const crypto = require('crypto');
const World = require('../shared/world');
const config = require('./config');
const { UserError } = require('./errors');

const { RULES, MAP } = World;

/* ---------------------------------------------------------------------
 *  Petites fonctions utilitaires
 * ------------------------------------------------------------------- */

/** Mélange un tableau avec un hasard "cryptographique" (non prévisible). */
function shuffle(array) {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Calcule le nombre de tueurs.
 *  - 'auto' : 4–6 joueurs → 1, 7–10 → 2, 11–15 → 3
 *  - sinon le nombre choisi par l'hôte, limité pour que les innocents
 *    soient TOUJOURS plus nombreux au départ.
 */
function computeKillerCount(playerCount, setting) {
  const max = Math.max(1, Math.floor((playerCount - 1) / 2));
  let wanted;
  if (setting === 'auto') wanted = playerCount <= 6 ? 1 : playerCount <= 10 ? 2 : 3;
  else wanted = Number(setting) || 1;
  return Math.min(Math.max(1, wanted), max);
}

/* ---------------------------------------------------------------------
 *  La classe Game
 * ------------------------------------------------------------------- */
class Game {
  /** @param {import('./Room')} room la salle qui héberge la partie */
  constructor(room) {
    this.room = room;
    this.settings = { ...room.settings };
    this.difficulty = config.DIFFICULTIES[this.settings.difficulty];

    this.players = new Map(); // id → état du joueur DANS la partie
    this.bodies = [];         // corps au sol : { id, victimId, x, y }
    this.bodyCounter = 0;

    this.phase = 'reveal';
    this.phaseEndsAt = 0;
    this.timeLeftMs = this.settings.durationMin * 60_000;
    this.meeting = null;

    this.timers = new Set(); // tous les setTimeout, pour pouvoir les annuler
    this.interval = null;    // la "boucle" du jeu
    this.lastTick = Date.now();
  }

  /** setTimeout qui sera automatiquement annulé à la fin de la partie. */
  later(fn, ms) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
    return t;
  }

  /* ===================================================================
   *  DÉMARRAGE
   * ================================================================= */
  start() {
    const roomPlayers = [...this.room.players.values()];
    const killerCount = computeKillerCount(roomPlayers.length, this.settings.killers);
    const now = Date.now();

    // Ordre aléatoire SEULEMENT pour choisir les tueurs.
    const killerIds = new Set(shuffle(roomPlayers).slice(0, killerCount).map((p) => p.id));

    // Les positions de départ suivent l'ordre du lobby (et non l'ordre
    // mélangé), sinon la position trahirait le rôle !
    const spawns = World.spawnPoints(roomPlayers.length);

    roomPlayers.forEach((p, index) => {
      const role = killerIds.has(p.id) ? 'killer' : 'innocent';
      this.players.set(p.id, {
        id: p.id,
        name: p.name,
        color: p.color,
        role,
        alive: true,
        left: false, // a quitté définitivement la partie
        x: spawns[index].x,
        y: spawns[index].y,
        lastMoveAt: now,
        // Les tueurs reçoivent aussi une liste de "fausses" tâches pour
        // pouvoir faire semblant. Elles ne comptent pas dans la jauge.
        tasks: this.pickTasks(),
        activeTask: null,
        killReadyAt: now + config.ROLE_REVEAL_MS + this.settings.killCooldownSec * 1000,
        emergencyLeft: this.settings.emergencyPerPlayer,
        lastChatAt: 0,
      });
    });

    // Chaque joueur reçoit SES informations (et seulement les siennes).
    this.phaseEndsAt = now + config.ROLE_REVEAL_MS;
    for (const gp of this.players.values()) this.sendInit(gp);

    this.later(() => {
      this.phase = 'playing';
      this.lastTick = Date.now();
    }, config.ROLE_REVEAL_MS);

    this.interval = setInterval(() => this.tick(), 1000 / config.TICK_RATE);
  }

  /** Tire au hasard les tâches d'un joueur. */
  pickTasks() {
    const count = Math.min(this.difficulty.tasksPerPlayer, MAP.tasks.length);
    return shuffle(MAP.tasks)
      .slice(0, count)
      .map((t) => ({ id: t.id, step: 0, done: false }));
  }

  /** Arrête la boucle et tous les minuteurs. */
  stop() {
    clearInterval(this.interval);
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  /* ===================================================================
   *  ENVOIS AUX JOUEURS
   * ================================================================= */

  /** Envoie à un joueur tout ce dont il a besoin (début ou reconnexion). */
  sendInit(gp) {
    const teammates =
      gp.role === 'killer'
        ? [...this.players.values()].filter((p) => p.role === 'killer' && p.id !== gp.id).map((p) => p.id)
        : [];

    this.room.emitTo(gp.id, 'game:init', {
      phase: this.phase,
      revealMs: this.phase === 'reveal' ? Math.max(0, this.phaseEndsAt - Date.now()) : 0,
      // Noms et couleurs de tout le monde (PAS les rôles !)
      roster: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color })),
      me: { id: gp.id, role: gp.role, teammates, x: gp.x, y: gp.y },
      tasks: this.tasksPayload(gp),
      you: this.youPayload(gp),
      settings: {
        difficulty: this.settings.difficulty,
        complexity: this.difficulty.complexity,
        killCooldownSec: this.settings.killCooldownSec,
      },
      vision: config.VISION[gp.role],
    });

    if (this.phase === 'meeting' && this.meeting) {
      this.room.emitTo(gp.id, 'meeting:start', this.meetingPayloadFor(gp));
    }
  }

  tasksPayload(gp) {
    return { fake: gp.role === 'killer', list: gp.tasks.map((t) => ({ ...t })) };
  }

  /** Informations personnelles qui changent au cours de la partie. */
  youPayload(gp) {
    return {
      alive: gp.alive,
      emergencyLeft: gp.emergencyLeft,
      killCooldownMs: gp.role === 'killer' ? Math.max(0, gp.killReadyAt - Date.now()) : 0,
    };
  }

  sendYou(gp) {
    this.room.emitTo(gp.id, 'game:you', this.youPayload(gp));
  }

  /**
   * "Photo" du jeu adaptée à UN joueur.
   * SÉCURITÉ : un joueur vivant ne reçoit que les joueurs proches
   * (dans son rayon de vision) et ne voit jamais les fantômes.
   */
  snapshotFor(viewer) {
    const seeAll = !viewer.alive; // les fantômes voient tout
    const range = config.VISION[viewer.role] + 60;
    const players = [];
    for (const p of this.players.values()) {
      if (p.left) continue;
      if (!p.alive && !seeAll) continue;
      if (!seeAll && p.id !== viewer.id && World.distance(p, viewer) > range) continue;
      players.push({ id: p.id, x: Math.round(p.x), y: Math.round(p.y), alive: p.alive });
    }
    const bodies = this.bodies
      .filter((b) => seeAll || World.distance(b, viewer) <= range)
      .map((b) => ({ id: b.id, victimId: b.victimId, x: b.x, y: b.y }));

    return {
      phase: this.phase,
      timeLeft: Math.max(0, Math.ceil(this.timeLeftMs / 1000)),
      progress: Math.round(this.progress() * 1000) / 1000,
      players,
      bodies,
      meetingTimeLeft: this.meeting ? Math.max(0, Math.ceil((this.meeting.endsAt - Date.now()) / 1000)) : 0,
    };
  }

  /* ===================================================================
   *  LA BOUCLE DU JEU (20 fois par seconde)
   * ================================================================= */
  tick() {
    const now = Date.now();
    const dt = now - this.lastTick;
    this.lastTick = now;

    // Le chrono ne tourne que pendant la phase de jeu (pas en réunion).
    if (this.phase === 'playing') {
      this.timeLeftMs -= dt;
      if (this.timeLeftMs <= 0) {
        this.timeLeftMs = 0;
        this.endGame('killers', "Le temps est écoulé : les innocents n'ont pas fini leurs tâches.");
        return;
      }
    }

    for (const gp of this.players.values()) {
      if (gp.left) continue;
      this.room.emitTo(gp.id, 'game:state', this.snapshotFor(gp));
    }
  }

  /** Progression globale des tâches des innocents (de 0 à 1). */
  progress() {
    let total = 0;
    let done = 0;
    for (const gp of this.players.values()) {
      if (gp.role !== 'innocent' || gp.left) continue;
      total += gp.tasks.length;
      done += gp.tasks.filter((t) => t.done).length;
    }
    return total === 0 ? 0 : done / total;
  }

  /** Récupère un joueur de la partie ou lance une erreur. */
  getPlayer(id) {
    const gp = this.players.get(id);
    if (!gp || gp.left) throw new UserError("Vous ne participez pas à cette partie.");
    return gp;
  }

  /* ===================================================================
   *  ACTIONS DES JOUEURS
   * ================================================================= */

  /**
   * DÉPLACEMENT. Le client calcule sa position (pour que ce soit fluide)
   * et le serveur VÉRIFIE qu'elle est possible :
   *  - pas trop loin de la position précédente (pas de téléportation)
   *  - dans une zone praticable (pas à travers les murs)
   */
  handleMove(playerId, data) {
    if (this.phase !== 'playing') return;
    const gp = this.players.get(playerId);
    if (!gp || gp.left || gp.activeTask) return;
    const x = Number(data && data.x);
    const y = Number(data && data.y);

    const now = Date.now();
    const elapsed = Math.min(Math.max(now - gp.lastMoveAt, 1), 500);
    // Distance maximale autorisée (+ une marge pour les ralentissements réseau)
    const maxDist = (RULES.PLAYER_SPEED * elapsed) / 1000 * 1.5 + 30;

    if (!World.isWalkable(x, y) || Math.hypot(x - gp.x, y - gp.y) > maxDist) {
      // Position refusée : on renvoie la bonne position au joueur.
      this.room.emitTo(gp.id, 'game:correct', { x: gp.x, y: gp.y });
      return;
    }
    gp.x = x;
    gp.y = y;
    gp.lastMoveAt = now;
  }

  /** Début d'une tâche : le joueur doit être à côté de la bonne station. */
  handleTaskStart(playerId, taskId) {
    if (this.phase !== 'playing') throw new UserError('Impossible pour le moment.');
    const gp = this.getPlayer(playerId);
    const task = gp.tasks.find((t) => t.id === taskId && !t.done);
    if (!task) throw new UserError("Cette tâche ne vous est pas attribuée.");
    if (gp.role === 'killer' && !gp.alive) throw new UserError('Les fantômes tueurs ne font pas de tâches.');

    const def = World.getTask(taskId);
    const step = def.steps[task.step];
    if (World.distance(gp, step) > RULES.USE_RANGE) throw new UserError('Rapprochez-vous de la tâche.');

    gp.activeTask = { taskId, startedAt: Date.now() };
    return { type: def.type, complexity: this.difficulty.complexity, step: task.step };
  }

  /** Abandon d'une tâche (fenêtre fermée). */
  handleTaskCancel(playerId) {
    const gp = this.players.get(playerId);
    if (gp) gp.activeTask = null;
  }

  /** Fin d'une tâche : vérifications anti-triche puis progression. */
  handleTaskComplete(playerId, taskId) {
    if (this.phase !== 'playing') throw new UserError('Impossible pour le moment.');
    const gp = this.getPlayer(playerId);
    const active = gp.activeTask;
    if (!active || active.taskId !== taskId) throw new UserError("Cette tâche n'a pas été commencée.");
    if (Date.now() - active.startedAt < config.MIN_TASK_MS) throw new UserError('Trop rapide !');

    const task = gp.tasks.find((t) => t.id === taskId && !t.done);
    gp.activeTask = null;
    if (!task) throw new UserError('Tâche introuvable.');

    const def = World.getTask(taskId);
    task.step += 1;
    if (task.step >= def.steps.length) {
      task.done = true;
      task.step = def.steps.length - 1;
    }
    this.room.emitTo(gp.id, 'game:tasks', this.tasksPayload(gp));

    if (gp.role === 'innocent') this.checkWin();
    return { done: task.done };
  }

  /** ÉLIMINATION par un tueur. */
  handleKill(playerId, targetId) {
    if (this.phase !== 'playing') throw new UserError('Impossible pour le moment.');
    const killer = this.getPlayer(playerId);
    if (killer.role !== 'killer' || !killer.alive) throw new UserError('Action interdite.');
    if (Date.now() < killer.killReadyAt) throw new UserError('Pas encore prêt…');

    const target = this.players.get(targetId);
    if (!target || target.left || !target.alive || target.role === 'killer') {
      throw new UserError('Cible invalide.');
    }
    if (World.distance(killer, target) > RULES.KILL_RANGE) throw new UserError('Trop loin.');

    target.alive = false;
    target.activeTask = null;
    this.bodies.push({ id: `b${++this.bodyCounter}`, victimId: target.id, x: Math.round(target.x), y: Math.round(target.y) });
    killer.killReadyAt = Date.now() + this.settings.killCooldownSec * 1000;

    this.room.emitTo(target.id, 'game:youDied', { by: 'kill' });
    this.sendYou(target);
    this.sendYou(killer);
    this.checkWin();
  }

  /** SIGNALER un corps → réunion. */
  handleReport(playerId, bodyId) {
    if (this.phase !== 'playing') throw new UserError('Impossible pour le moment.');
    const gp = this.getPlayer(playerId);
    if (!gp.alive) throw new UserError('Les fantômes ne peuvent pas signaler.');
    const body = this.bodies.find((b) => b.id === bodyId);
    if (!body) throw new UserError('Corps introuvable.');
    if (World.distance(gp, body) > RULES.REPORT_RANGE) throw new UserError('Trop loin.');
    this.startMeeting('report', gp, body);
  }

  /** RÉUNION D'URGENCE (bouton sur la table de la cafétéria). */
  handleEmergency(playerId) {
    if (this.phase !== 'playing') throw new UserError('Impossible pour le moment.');
    const gp = this.getPlayer(playerId);
    if (!gp.alive) throw new UserError('Les fantômes ne peuvent pas convoquer de réunion.');
    if (gp.emergencyLeft <= 0) throw new UserError("Vous n'avez plus de réunion d'urgence.");
    if (World.distance(gp, MAP.emergency) > RULES.EMERGENCY_RANGE) {
      throw new UserError("Allez à la table de la Cafétéria.");
    }
    gp.emergencyLeft -= 1;
    this.sendYou(gp);
    this.startMeeting('emergency', gp, null);
  }

  /* ===================================================================
   *  RÉUNIONS ET VOTES
   * ================================================================= */
  startMeeting(reason, caller, body) {
    const now = Date.now();
    this.phase = 'meeting';
    for (const gp of this.players.values()) gp.activeTask = null;

    this.meeting = {
      reason,                 // 'report' ou 'emergency'
      callerId: caller.id,
      victimId: body ? body.victimId : null,
      stage: 'discussion',    // 'discussion' → 'vote' → 'result'
      endsAt: now + this.settings.discussionSec * 1000,
      votes: new Map(),       // électeur → cible ('skip' = vote blanc)
      chat: [],
      result: null,
      stageTimer: null,
    };
    this.bodies = []; // les corps sont "nettoyés" à chaque réunion

    for (const gp of this.players.values()) {
      if (!gp.left) this.room.emitTo(gp.id, 'meeting:start', this.meetingPayloadFor(gp));
    }
    this.meeting.stageTimer = this.later(() => this.startVoting(), this.settings.discussionSec * 1000);
  }

  /** Ce qu'un joueur voit de la réunion (le chat des fantômes est filtré). */
  meetingPayloadFor(viewer) {
    const m = this.meeting;
    return {
      reason: m.reason,
      callerId: m.callerId,
      victimId: m.victimId,
      stage: m.stage,
      secondsLeft: Math.max(0, Math.ceil((m.endsAt - Date.now()) / 1000)),
      players: [...this.players.values()]
        .filter((p) => !p.left)
        .map((p) => ({ id: p.id, alive: p.alive, voted: m.votes.has(p.id) })),
      myVote: m.votes.get(viewer.id) || null,
      chat: m.chat.filter((msg) => !msg.ghost || !viewer.alive),
      result: m.result,
    };
  }

  startVoting() {
    const m = this.meeting;
    if (!m) return;
    m.stage = 'vote';
    m.endsAt = Date.now() + this.settings.voteSec * 1000;
    this.room.broadcast('meeting:stage', { stage: 'vote', secondsLeft: this.settings.voteSec });
    m.stageTimer = this.later(() => this.endVoting(), this.settings.voteSec * 1000);
  }

  /** Message dans le chat de réunion. */
  handleChat(playerId, text) {
    if (this.phase !== 'meeting' || !this.meeting) throw new UserError('Le chat est ouvert pendant les réunions.');
    const gp = this.getPlayer(playerId);
    const now = Date.now();
    if (now - gp.lastChatAt < config.CHAT_COOLDOWN_MS) throw new UserError('Doucement !');
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, config.CHAT_MAX_LENGTH);
    if (!clean) return;
    gp.lastChatAt = now;

    const msg = { fromId: gp.id, text: clean, ghost: !gp.alive, at: now };
    this.meeting.chat.push(msg);
    for (const p of this.players.values()) {
      if (p.left) continue;
      // Les messages des fantômes ne sont lus QUE par les fantômes.
      if (msg.ghost && p.alive) continue;
      this.room.emitTo(p.id, 'meeting:chat', msg);
    }
  }

  /** Vote d'un joueur (un seul vote, non modifiable). */
  handleVote(playerId, targetId) {
    const m = this.meeting;
    if (this.phase !== 'meeting' || !m || m.stage !== 'vote') throw new UserError("Ce n'est pas le moment de voter.");
    const gp = this.getPlayer(playerId);
    if (!gp.alive) throw new UserError('Les fantômes ne votent pas.');
    if (m.votes.has(gp.id)) throw new UserError('Vous avez déjà voté.');
    if (targetId !== 'skip') {
      const target = this.players.get(targetId);
      if (!target || target.left || !target.alive) throw new UserError('Vote invalide.');
    }
    m.votes.set(gp.id, targetId);
    // On annonce QUI a voté, mais pas POUR QUI (révélé à la fin).
    this.room.broadcast('meeting:voted', { voterId: gp.id });
    this.checkVotesComplete();
  }

  /** Si tous les vivants connectés ont voté, on termine le vote tout de suite. */
  checkVotesComplete() {
    const m = this.meeting;
    if (!m || m.stage !== 'vote') return;
    const voters = [...this.players.values()].filter((p) => p.alive && !p.left && this.room.isConnected(p.id));
    if (voters.every((p) => m.votes.has(p.id))) {
      clearTimeout(m.stageTimer);
      this.timers.delete(m.stageTimer);
      this.endVoting();
    }
  }

  /** Dépouillement : gère les égalités et le vote blanc. */
  endVoting() {
    const m = this.meeting;
    if (!m || m.stage !== 'vote') return;

    const counts = new Map();
    let skip = 0;
    for (const target of m.votes.values()) {
      if (target === 'skip') skip += 1;
      else counts.set(target, (counts.get(target) || 0) + 1);
    }
    let max = 0;
    let top = [];
    for (const [id, c] of counts) {
      if (c > max) { max = c; top = [id]; }
      else if (c === max) top.push(id);
    }

    let outcome;
    let ejected = null;
    if (m.votes.size === 0) outcome = 'novote';                    // personne n'a voté
    else if (top.length === 1 && max > skip) {                     // un seul joueur en tête
      outcome = 'ejected';
      ejected = this.players.get(top[0]);
    } else if (max > 0 && max >= skip) outcome = 'tie';            // égalité → personne
    else outcome = 'skip';                                          // le vote blanc l'emporte

    if (ejected) {
      ejected.alive = false;
      ejected.activeTask = null;
      this.sendYou(ejected);
    }

    m.stage = 'result';
    m.endsAt = Date.now() + config.MEETING_RESULT_MS;
    m.result = {
      outcome,
      ejectedId: ejected ? ejected.id : null,
      ejectedRole: ejected && this.settings.revealRoleOnEject ? ejected.role : null,
      votes: [...m.votes.entries()].map(([voterId, targetId]) => ({ voterId, targetId })),
      killersLeft: this.settings.revealRoleOnEject
        ? [...this.players.values()].filter((p) => p.role === 'killer' && p.alive).length
        : null,
    };
    this.room.broadcast('meeting:result', m.result);
    this.later(() => this.endMeeting(), config.MEETING_RESULT_MS);
  }

  endMeeting() {
    this.meeting = null;
    if (this.checkWin(true)) return;

    const now = Date.now();
    this.phase = 'playing';
    this.lastTick = now;

    // Tout le monde revient autour de la table.
    const active = [...this.players.values()].filter((p) => !p.left);
    const spawns = World.spawnPoints(active.length);
    active.forEach((gp, i) => {
      gp.x = spawns[i].x;
      gp.y = spawns[i].y;
      gp.lastMoveAt = now;
      if (gp.role === 'killer') gp.killReadyAt = now + this.settings.killCooldownSec * 1000;
      this.room.emitTo(gp.id, 'meeting:end', { x: gp.x, y: gp.y, you: this.youPayload(gp) });
    });
  }

  /* ===================================================================
   *  CONNEXIONS / DÉCONNEXIONS
   * ================================================================= */
  onReconnect(playerId) {
    const gp = this.players.get(playerId);
    if (gp && !gp.left) this.sendInit(gp);
  }

  onDisconnect(playerId) {
    const gp = this.players.get(playerId);
    if (gp) gp.activeTask = null;
    this.checkVotesComplete();
  }

  /** Le joueur est parti pour de bon : il est retiré de la partie. */
  onPlayerLeft(playerId) {
    const gp = this.players.get(playerId);
    if (!gp || this.phase === 'over') return;
    gp.left = true;
    gp.alive = false;
    gp.activeTask = null;
    if (this.phase === 'meeting') this.checkVotesComplete();
    else this.checkWin();
  }

  /* ===================================================================
   *  CONDITIONS DE VICTOIRE
   * ================================================================= */
  /**
   * @param {boolean} force vérifier même pendant une réunion
   * @returns {boolean} true si la partie est terminée
   */
  checkWin(force = false) {
    if (this.phase === 'over') return true;
    if (this.phase === 'meeting' && !force) return false; // vérifié à la fin de la réunion

    const alive = [...this.players.values()].filter((p) => p.alive && !p.left);
    const killers = alive.filter((p) => p.role === 'killer').length;
    const innocents = alive.length - killers;

    if (killers === 0) {
      this.endGame('innocents', 'Tous les tueurs ont été démasqués !');
      return true;
    }
    if (this.progress() >= 1) {
      this.endGame('innocents', 'Toutes les tâches ont été accomplies !');
      return true;
    }
    if (killers >= innocents) {
      this.endGame('killers', 'Les tueurs sont assez nombreux pour contrôler le vote.');
      return true;
    }
    return false;
  }

  endGame(winner, reason) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.stop();
    // À la fin, on révèle tous les rôles.
    const roles = [...this.players.values()].map((p) => ({
      id: p.id, name: p.name, color: p.color, role: p.role, alive: p.alive, left: p.left,
    }));
    this.room.broadcast('game:over', { winner, reason, roles });
    this.room.onGameOver();
  }
}

module.exports = Game;
module.exports.computeKillerCount = computeKillerCount;
