/**
 * =====================================================================
 *  shared/world.js — LA CARTE ET LES RÈGLES PARTAGÉES
 * =====================================================================
 *
 *  Ce fichier est utilisé À LA FOIS par le serveur (Node.js) et par le
 *  navigateur. C'est pratique : la carte, les tâches et les distances
 *  sont définies UNE SEULE FOIS, donc le client et le serveur sont
 *  toujours d'accord.
 *
 *  - Côté serveur  : const World = require('../shared/world');
 *  - Côté client   : la variable globale `window.World`
 *
 *  👉 Pour modifier la carte (ajouter une pièce, une tâche…), c'est ICI.
 *
 *  Système de coordonnées : en pixels. (0,0) = coin en haut à gauche.
 *  x augmente vers la droite, y augmente vers le bas.
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------
   * 1. RÈGLES (distances et vitesses communes client/serveur)
   * ------------------------------------------------------------------ */
  const RULES = {
    PLAYER_SPEED: 230,     // vitesse de déplacement (pixels par seconde)
    PLAYER_RADIUS: 16,     // "taille" d'un joueur pour les collisions
    USE_RANGE: 80,         // distance max pour utiliser une tâche
    KILL_RANGE: 95,        // distance max pour qu'un tueur élimine quelqu'un
    REPORT_RANGE: 130,     // distance max pour signaler un corps
    EMERGENCY_RANGE: 120,  // distance max du bouton d'urgence (table)
  };

  /* ------------------------------------------------------------------
   * 2. LES PIÈCES (rectangles où l'on peut marcher)
   *    x, y = coin haut-gauche ; w, h = largeur, hauteur
   * ------------------------------------------------------------------ */
  const ROOMS = [
    { id: 'cuisine',    name: 'Cuisine',            x: 300,  y: 150,  w: 450, h: 350, floor: '#2b3048' },
    { id: 'bureau',     name: 'Bureau',             x: 1000, y: 100,  w: 400, h: 250, floor: '#2d2f45' },
    { id: 'machines',   name: 'Salle des machines', x: 1650, y: 150,  w: 450, h: 350, floor: '#2f2b40' },
    { id: 'cafeteria',  name: 'Cafétéria',          x: 950,  y: 550,  w: 500, h: 400, floor: '#2a3a4a' },
    { id: 'electricite',name: 'Électricité',        x: 300,  y: 1050, w: 450, h: 350, floor: '#33302a' },
    { id: 'infirmerie', name: 'Infirmerie',         x: 1000, y: 1200, w: 400, h: 300, floor: '#29383a' },
    { id: 'stockage',   name: 'Stockage',           x: 1650, y: 1050, w: 450, h: 350, floor: '#2e3330' },
  ];

  /* ------------------------------------------------------------------
   * 3. LES COULOIRS (rectangles qui relient les pièces)
   * ------------------------------------------------------------------ */
  const CORRIDORS = [
    { x: 750,  y: 250,  w: 900, h: 80 },   // couloir du haut : Cuisine ↔ Bureau ↔ Machines
    { x: 750,  y: 1250, w: 900, h: 80 },   // couloir du bas : Électricité ↔ Infirmerie ↔ Stockage
    { x: 1160, y: 350,  w: 80,  h: 200 },  // Bureau ↔ Cafétéria
    { x: 1160, y: 950,  w: 80,  h: 250 },  // Cafétéria ↔ Infirmerie
    { x: 480,  y: 500,  w: 80,  h: 550 },  // couloir ouest : Cuisine ↔ Électricité
    { x: 560,  y: 710,  w: 390, h: 80 },   // couloir ouest ↔ Cafétéria
    { x: 1840, y: 500,  w: 80,  h: 550 },  // couloir est : Machines ↔ Stockage
    { x: 1450, y: 710,  w: 390, h: 80 },   // Cafétéria ↔ couloir est
  ];

  /* ------------------------------------------------------------------
   * 4. LES TÂCHES
   *  - type  : le mini-jeu à jouer (hold, sequence, wires, clean, slider)
   *  - steps : une ou plusieurs étapes (ex : une livraison = récupérer
   *            le colis PUIS le déposer ailleurs).
   * ------------------------------------------------------------------ */
  const TASKS = [
    { id: 'vaisselle',  name: 'Faire la vaisselle',            type: 'clean',
      steps: [{ x: 380,  y: 220,  label: 'Évier' }] },
    { id: 'placards',   name: 'Ranger les placards',           type: 'sequence',
      steps: [{ x: 680,  y: 440,  label: 'Placards' }] },
    { id: 'fils',       name: "Réparer l'électricité",         type: 'wires',
      steps: [{ x: 380,  y: 1120, label: 'Tableau électrique' }] },
    { id: 'disjoncteur',name: 'Régler le disjoncteur',         type: 'slider',
      steps: [{ x: 680,  y: 1340, label: 'Disjoncteur' }] },
    { id: 'machine',    name: 'Réparer une machine',           type: 'sequence',
      steps: [{ x: 1720, y: 220,  label: 'Machine' }] },
    { id: 'systeme',    name: 'Remettre le système en marche', type: 'slider',
      steps: [{ x: 2040, y: 440,  label: 'Console système' }] },
    { id: 'nettoyer',   name: "Nettoyer l'infirmerie",         type: 'clean',
      steps: [{ x: 1070, y: 1440, label: 'Sol sale' }] },
    { id: 'livraison',  name: 'Effectuer une livraison',       type: 'hold',
      steps: [
        { x: 2040, y: 1120, label: 'Récupérer le colis (Stockage)' },
        { x: 380,  y: 440,  label: 'Livrer le colis (Cuisine)' },
      ] },
    { id: 'caisses',    name: 'Ranger les caisses',            type: 'sequence',
      steps: [{ x: 1720, y: 1360, label: 'Caisses' }] },
    { id: 'donnees',    name: 'Transférer les données',        type: 'hold',
      steps: [
        { x: 1060, y: 160, label: 'Télécharger (Bureau)' },
        { x: 2040, y: 220, label: 'Envoyer (Salle des machines)' },
      ] },
    { id: 'poubelles',  name: 'Vider les poubelles',           type: 'hold',
      steps: [{ x: 1000, y: 900, label: 'Poubelles' }] },
    { id: 'plantes',    name: 'Arroser les plantes',           type: 'hold',
      steps: [{ x: 1340, y: 160, label: 'Plantes' }] },
  ];

  const MAP = {
    width: 2200,
    height: 1600,
    rooms: ROOMS,
    corridors: CORRIDORS,
    tasks: TASKS,
    emergency: { x: 1200, y: 750 }, // la table de réunion d'urgence (Cafétéria)
  };

  /* ------------------------------------------------------------------
   * 5. FONCTIONS UTILITAIRES
   * ------------------------------------------------------------------ */

  /** Le point (x,y) est-il dans le rectangle r ? */
  function inRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  /** Le point (x,y) est-il dans une pièce OU un couloir ? */
  function isPointInside(x, y) {
    return ROOMS.some((r) => inRect(x, y, r)) || CORRIDORS.some((c) => inRect(x, y, c));
  }

  /**
   * Un joueur peut-il se tenir en (x,y) ?
   * On vérifie les 4 coins du "carré" du joueur : chaque coin doit être
   * dans une zone praticable (pas forcément la même zone, ce qui permet
   * de passer d'une pièce à un couloir).
   */
  function isWalkable(x, y) {
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return false;
    const r = RULES.PLAYER_RADIUS;
    return (
      isPointInside(x - r, y - r) &&
      isPointInside(x + r, y - r) &&
      isPointInside(x - r, y + r) &&
      isPointInside(x + r, y + r)
    );
  }

  /** Distance entre deux objets qui ont des propriétés x et y. */
  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /** Positions de départ : en cercle autour de la table d'urgence. */
  function spawnPoints(count) {
    const points = [];
    const radius = 130;
    for (let i = 0; i < count; i++) {
      const angle = (i / Math.max(count, 1)) * Math.PI * 2;
      points.push({
        x: Math.round(MAP.emergency.x + Math.cos(angle) * radius),
        y: Math.round(MAP.emergency.y + Math.sin(angle) * radius),
      });
    }
    return points;
  }

  /** Nom de la pièce où se trouve le point (ou "Couloir"). */
  function roomNameAt(x, y) {
    const room = ROOMS.find((r) => inRect(x, y, r));
    return room ? room.name : 'Couloir';
  }

  /** Retrouver la définition d'une tâche à partir de son identifiant. */
  function getTask(id) {
    return TASKS.find((t) => t.id === id) || null;
  }

  const World = { RULES, MAP, isWalkable, distance, spawnPoints, roomNameAt, getTask };

  // Export "universel" : Node.js (module.exports) OU navigateur (window.World)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = World;
  } else {
    root.World = World;
  }
})(typeof window !== 'undefined' ? window : globalThis);
