/**
 * state.js — LA MÉMOIRE DU CLIENT
 * Toutes les informations que le navigateur connaît, au même endroit.
 * Les autres fichiers importent cet objet et le lisent / modifient.
 */
export const state = {
  // Session (pour revenir après un rechargement de page)
  playerId: null,
  roomCode: null,

  lobby: null,          // dernier état du lobby reçu du serveur
  screen: 'home',       // écran affiché

  // ---- Partie en cours ----
  inGame: false,
  roster: new Map(),    // id → { name, color } (noms et couleurs de tous)
  role: null,           // 'innocent' ou 'killer' (le NÔTRE seulement)
  teammates: [],        // autres tueurs (si on est tueur)
  tasks: { fake: false, list: [] },
  you: { alive: true, emergencyLeft: 1, killCooldownMs: 0 },
  killReadyAt: 0,       // performance.now() à partir duquel on peut tuer
  complexity: 2,        // complexité des mini-jeux
  vision: 430,

  myPos: { x: 0, y: 0 },  // NOTRE position (calculée localement)
  snapshot: null,         // dernière "photo" du jeu envoyée par le serveur
  drawPos: new Map(),     // positions lissées des autres joueurs (affichage)

  meeting: null,          // réunion en cours
  lastOver: null,         // résultat de la dernière partie
};

/** Petit raccourci : nom et couleur d'un joueur. */
export function who(id) {
  return state.roster.get(id) || { name: '???', color: '#888' };
}
