/**
 * minigames.js — LES MINI-JEUX DES TÂCHES
 *
 * Chaque type de tâche correspond à un petit jeu :
 *   hold     : maintenir un bouton appuyé (vider les poubelles, livraison…)
 *   sequence : cliquer les nombres dans l'ordre (ranger, réparer…)
 *   wires    : relier les fils de même couleur (électricité)
 *   clean    : cliquer sur toutes les taches (vaisselle, nettoyage)
 *   slider   : aligner des curseurs sur un repère (système, disjoncteur)
 *
 * `complexity` (1, 2 ou 3) vient de la difficulté choisie par l'hôte.
 *
 * 👉 Pour ajouter un mini-jeu : écrire une fonction dans GAMES ci-dessous
 *    puis utiliser son nom comme "type" d'une tâche dans shared/world.js.
 */
import { $, el } from './ui.js';

const MIN_DURATION_MS = 1300; // le serveur refuse les tâches finies trop vite

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function shuffle(a) {
  const arr = [...a];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function shake(node) {
  node.classList.remove('mg-error');
  void node.offsetWidth; // relance l'animation
  node.classList.add('mg-error');
}

/* ------------------------------------------------------------------
 *  Les mini-jeux. Chacun reçoit :
 *   - body : l'élément HTML où se dessiner
 *   - complexity : 1, 2 ou 3
 *   - done : fonction à appeler quand c'est réussi
 *  et peut renvoyer une fonction de "nettoyage".
 * ------------------------------------------------------------------ */
const GAMES = {
  hold(body, complexity, done) {
    const duration = 1500 + complexity * 1000;
    body.append(el('p', 'mg-help', 'Maintenez le bouton appuyé jusqu’à ce que la barre soit pleine.'));
    const bar = el('div', 'mg-bar');
    const fill = el('div', 'mg-bar-fill');
    bar.append(fill);
    const btn = el('button', 'btn primary big', 'Maintenir appuyé');
    body.append(bar, btn);

    let start = null;
    let raf = null;
    const frame = () => {
      const p = Math.min(1, (performance.now() - start) / duration);
      fill.style.width = `${p * 100}%`;
      if (p >= 1) { done(); return; }
      raf = requestAnimationFrame(frame);
    };
    const press = (e) => { e.preventDefault(); start = performance.now(); frame(); };
    const release = () => { cancelAnimationFrame(raf); fill.style.width = '0%'; };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault()); // appui long sur téléphone
    return () => cancelAnimationFrame(raf);
  },

  sequence(body, complexity, done) {
    const count = 4 + complexity * 2; // 6, 8 ou 10
    body.append(el('p', 'mg-help', `Cliquez les nombres de 1 à ${count} dans l’ordre.`));
    const grid = el('div', 'mg-grid');
    body.append(grid);
    let next = 1;
    for (const n of shuffle([...Array(count)].map((_, i) => i + 1))) {
      const b = el('button', '', String(n));
      b.addEventListener('click', () => {
        if (n === next) {
          b.classList.add('ok');
          next += 1;
          if (next > count) done();
        } else {
          // Erreur : on recommence
          next = 1;
          grid.querySelectorAll('button').forEach((x) => x.classList.remove('ok'));
          shake(grid);
        }
      });
      grid.append(b);
    }
  },

  wires(body, complexity, done) {
    const palette = [
      ['Rouge', '#e74c3c'], ['Bleu', '#3498db'], ['Jaune', '#f1c40f'],
      ['Vert', '#2ecc71'], ['Rose', '#ff6bcb'],
    ];
    const colors = palette.slice(0, 2 + complexity); // 3, 4 ou 5 fils
    body.append(el('p', 'mg-help', 'Cliquez un fil à gauche, puis le fil de même couleur à droite.'));
    const wrap = el('div', 'mg-wires');
    const left = el('div', 'col');
    const right = el('div', 'col');
    wrap.append(left, right);
    body.append(wrap);

    let selected = null;
    let linked = 0;
    const make = ([name, color]) => {
      const b = el('button', 'mg-wire', name);
      b.style.background = color;
      b.style.color = '#111';
      b.dataset.color = color;
      return b;
    };
    for (const c of shuffle(colors)) {
      const b = make(c);
      b.addEventListener('click', () => {
        if (b.classList.contains('linked')) return;
        left.querySelectorAll('.selected').forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
        selected = b;
      });
      left.append(b);
    }
    for (const c of shuffle(colors)) {
      const b = make(c);
      b.addEventListener('click', () => {
        if (!selected || b.classList.contains('linked')) return;
        if (selected.dataset.color === b.dataset.color) {
          selected.classList.remove('selected');
          selected.classList.add('linked');
          b.classList.add('linked');
          selected = null;
          linked += 1;
          if (linked === colors.length) done();
        } else {
          shake(wrap);
        }
      });
      right.append(b);
    }
  },

  clean(body, complexity, done) {
    const count = 3 + complexity * 3; // 6, 9 ou 12 taches
    body.append(el('p', 'mg-help', 'Cliquez sur toutes les taches pour nettoyer.'));
    const area = el('div', 'mg-dirt-area');
    body.append(area);
    let left = count;
    for (let i = 0; i < count; i++) {
      const d = el('div', 'mg-dirt');
      d.style.left = `${randInt(2, 86)}%`;
      d.style.top = `${randInt(4, 76)}%`;
      d.addEventListener('pointerdown', () => {
        d.remove();
        left -= 1;
        if (left === 0) done();
      });
      area.append(d);
    }
  },

  slider(body, complexity, done) {
    const count = complexity; // 1, 2 ou 3 curseurs
    body.append(el('p', 'mg-help', 'Alignez chaque curseur sur son repère jaune, puis validez.'));
    const sliders = [];
    for (let i = 0; i < count; i++) {
      const target = randInt(10, 90);
      const wrap = el('div', 'mg-slider');
      const mark = el('div', 'target');
      mark.style.left = `${target}%`;
      const input = el('input');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      // Valeur de départ éloignée du repère
      input.value = String(target > 50 ? randInt(0, 20) : randInt(80, 100));
      wrap.append(mark, input);
      body.append(wrap);
      sliders.push({ input, target, wrap });
    }
    const btn = el('button', 'btn primary big', 'Valider');
    body.append(btn);
    const aligned = (s) => Math.abs(Number(s.input.value) - s.target) <= 3;
    const refresh = () => sliders.forEach((s) => s.wrap.classList.toggle('aligned', aligned(s)));
    sliders.forEach((s) => s.input.addEventListener('input', refresh));
    btn.addEventListener('click', () => {
      if (sliders.every(aligned)) done();
      else shake(body);
    });
  },
};

/* ------------------------------------------------------------------
 *  Ouverture / fermeture de la fenêtre de tâche
 * ------------------------------------------------------------------ */
let current = null;

/**
 * Ouvre un mini-jeu.
 * @param {{title:string, type:string, complexity:number, onSuccess:Function, onClose:Function}} opts
 */
export function openMinigame({ title, type, complexity, onSuccess, onClose }) {
  closeMinigame(true);
  const modal = $('#task-modal');
  const body = $('#task-body');
  $('#task-title').textContent = title;
  body.replaceChildren();
  modal.classList.remove('hidden');

  const startedAt = performance.now();
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    body.replaceChildren(el('p', 'mg-help', '✔ Terminé !'));
    // On attend la durée minimale pour que le serveur accepte.
    const wait = Math.max(0, MIN_DURATION_MS - (performance.now() - startedAt));
    setTimeout(() => {
      if (current && current.id === id) {
        closeMinigame(true);
        onSuccess();
      }
    }, wait + 250);
  };

  const id = Math.random();
  const game = GAMES[type] || GAMES.hold;
  const cleanup = game(body, complexity, done) || (() => {});
  current = { id, cleanup, onClose };
}

/** Ferme le mini-jeu. silent = ne pas prévenir (fermeture automatique). */
export function closeMinigame(silent = false) {
  if (!current) return;
  const c = current;
  current = null;
  c.cleanup();
  $('#task-modal').classList.add('hidden');
  if (!silent && c.onClose) c.onClose();
}

export function isMinigameOpen() {
  return current !== null;
}
