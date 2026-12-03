/**
 * =====================================================================
 *  server/config.js — RÉGLAGES DU SERVEUR
 * =====================================================================
 *  Toutes les valeurs "magiques" du jeu sont regroupées ici pour être
 *  faciles à trouver et à modifier.
 */
const { RULES } = require('../shared/world');

module.exports = {
  // Port d'écoute. Les hébergeurs (Render, Railway…) fournissent PORT.
  PORT: Number(process.env.PORT) || 3000,

  // Nombre minimum de joueurs pour lancer une partie.
  // Pour tester plus facilement : MIN_PLAYERS=3 npm start (jamais moins de 3).
  MIN_PLAYERS: Math.max(3, Number(process.env.MIN_PLAYERS) || 4),
  MAX_PLAYERS_LIMIT: 15,

  // Nombre d'envois de l'état du jeu par seconde (20 = toutes les 50 ms)
  TICK_RATE: 20,

  // Règles partagées avec le client (vitesse, distances…)
  RULES,

  // Rayon de vision (pixels). Le serveur n'envoie PAS les joueurs hors de
  // vue : impossible de "tricher" en lisant les données réseau.
  VISION: { innocent: 430, killer: 520 },

  ROLE_REVEAL_MS: 4500,        // durée de l'écran "Vous êtes…"
  MEETING_RESULT_MS: 6000,     // durée d'affichage du résultat du vote
  MIN_TASK_MS: 1200,           // une tâche ne peut pas être finie plus vite (anti-triche)
  DISCONNECT_GRACE_LOBBY_MS: 20_000, // délai pour revenir après une déconnexion (lobby)
  DISCONNECT_GRACE_GAME_MS: 60_000,  // délai pour revenir après une déconnexion (partie)
  CHAT_MAX_LENGTH: 200,
  CHAT_COOLDOWN_MS: 600,

  // Difficulté des tâches : nombre de tâches par joueur + complexité des mini-jeux
  DIFFICULTIES: {
    facile:    { label: 'Facile',    tasksPerPlayer: 3, complexity: 1 },
    normal:    { label: 'Normal',    tasksPerPlayer: 4, complexity: 2 },
    difficile: { label: 'Difficile', tasksPerPlayer: 6, complexity: 3 },
  },

  // Paramètres par défaut d'une nouvelle salle (modifiables par l'hôte)
  DEFAULT_SETTINGS: {
    maxPlayers: 10,          // nombre de places dans la salle
    killers: 'auto',         // 'auto' ou un nombre (1 à 3)
    durationMin: 10,         // durée de la partie (minutes, hors réunions)
    difficulty: 'normal',
    discussionSec: 60,       // temps de discussion en réunion
    voteSec: 30,             // temps de vote
    killCooldownSec: 25,     // délai entre deux éliminations
    emergencyPerPlayer: 1,   // réunions d'urgence par joueur
    revealRoleOnEject: true, // annoncer si l'éjecté était un tueur
  },

  // Couleurs attribuées aux joueurs (15 max)
  COLORS: [
    '#e74c3c', '#3498db', '#2ecc71', '#ff6bcb', '#f39c12',
    '#f1c40f', '#9b59b6', '#1abc9c', '#ecf0f1', '#a0705a',
    '#00e5ff', '#a3e635', '#fb7185', '#6366f1', '#94a3b8',
  ],
};
