/**
 * ui.js — L'AFFICHAGE DES ÉCRANS (hors carte du jeu)
 * Accueil, lobby, rôle, liste des tâches, fin de partie, notifications.
 *
 * Important : on utilise toujours `textContent` (et jamais innerHTML)
 * pour afficher ce que tapent les joueurs → impossible d'injecter du code.
 */
import { state, who } from './state.js';

const World = window.World;
export const $ = (selector) => document.querySelector(selector);

/** Crée un élément HTML rapidement. */
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Pastille de couleur d'un joueur. */
export function dot(color) {
  const d = el('span', 'dot');
  d.style.background = color;
  return d;
}

/* ------------------------------------------------------------------
 *  Écrans
 * ------------------------------------------------------------------ */
export function showScreen(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(`#screen-${name}`).classList.add('active');
  state.screen = name;
}

let toastTimer = null;
/** Petit message temporaire en bas de l'écran. */
export function toast(message, ms = 2600) {
  const t = $('#toast');
  t.textContent = message;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

/* ------------------------------------------------------------------
 *  Lobby
 * ------------------------------------------------------------------ */
export function renderLobby() {
  const lobby = state.lobby;
  if (!lobby) return;
  const isHost = lobby.hostId === state.playerId;
  const me = lobby.players.find((p) => p.id === state.playerId);

  $('#lobby-code').textContent = lobby.code;
  $('#lobby-count').textContent = `(${lobby.players.length}/${lobby.settings.maxPlayers})`;

  // Liste des joueurs
  const list = $('#lobby-players');
  list.replaceChildren();
  for (const p of lobby.players) {
    const li = el('li');
    if (!p.connected) li.classList.add('offline');
    li.append(dot(p.color), el('span', 'name', p.name + (p.id === state.playerId ? ' (vous)' : '')));
    if (p.isHost) li.append(el('span', 'tag host', '👑 Hôte'));
    if (!p.connected) li.append(el('span', 'tag', 'déconnecté'));
    li.append(el('span', p.ready ? 'tag ok' : 'tag', p.ready ? '✔ Prêt' : '⏳ Pas prêt'));
    list.append(li);
  }

  // Bouton "Prêt" (l'hôte est toujours considéré comme prêt)
  const readyBtn = $('#btn-ready');
  readyBtn.classList.toggle('hidden', isHost);
  if (me) {
    readyBtn.textContent = me.ready ? '✔ Prêt (annuler)' : 'Je suis prêt';
    readyBtn.classList.toggle('ready-on', me.ready);
  }

  // Bouton "Lancer"
  const startBtn = $('#btn-start');
  startBtn.classList.toggle('hidden', !isHost);
  const enough = lobby.players.length >= lobby.minPlayers;
  const allReady = lobby.players.every((p) => p.ready);
  startBtn.disabled = !(enough && allReady) || lobby.state !== 'lobby';

  let hint = '';
  if (lobby.state !== 'lobby') hint = 'Une partie est en cours…';
  else if (!enough) hint = `Il faut au moins ${lobby.minPlayers} joueurs pour commencer.`;
  else if (!allReady) hint = 'En attente que tout le monde soit prêt…';
  else hint = isHost ? 'Tout le monde est prêt : lancez la partie !' : "En attente de l'hôte…";
  $('#lobby-hint').textContent = hint;

  // Paramètres (modifiables seulement par l'hôte)
  const form = $('#settings-form');
  for (const input of form.elements) {
    const key = input.name;
    if (!key) continue;
    input.disabled = !isHost || lobby.state !== 'lobby';
    if (document.activeElement === input) continue; // ne pas écraser ce qu'on tape
    if (input.type === 'checkbox') input.checked = Boolean(lobby.settings[key]);
    else input.value = String(lobby.settings[key]);
  }
  form.elements.maxPlayers.max = lobby.maxPlayersLimit;
  $('#settings-note').textContent = isHost
    ? 'Vous êtes l’hôte : vous pouvez modifier ces paramètres.'
    : 'Seul l’hôte peut modifier ces paramètres.';
  $('#killers-preview').textContent =
    `Avec ${lobby.players.length} joueur(s) : ${lobby.killersPreview} tueur(s).`;
}

/* ------------------------------------------------------------------
 *  Écran du rôle
 * ------------------------------------------------------------------ */
export function showRoleReveal() {
  const box = $('#screen-role .role-reveal');
  const killer = state.role === 'killer';
  box.className = `role-reveal ${state.role}`;
  $('#role-title').textContent = killer ? 'TUEUR' : 'INNOCENT';
  $('#role-desc').textContent = killer
    ? 'Éliminez les innocents sans vous faire repérer. Faites semblant de faire des tâches et défendez-vous pendant les réunions.'
    : 'Accomplissez vos tâches et démasquez les tueurs lors des réunions.';
  const team = $('#role-team');
  team.replaceChildren();
  if (killer && state.teammates.length) {
    team.append('Vos complices : ');
    state.teammates.forEach((id) => {
      const span = el('b', '', ` ${who(id).name} `);
      span.style.color = who(id).color;
      team.append(span);
    });
  }
  showScreen('role');
}

/* ------------------------------------------------------------------
 *  Liste des tâches (HUD)
 * ------------------------------------------------------------------ */
export function renderTaskList() {
  const list = $('#task-list');
  list.replaceChildren();
  $('#task-list-title').textContent = state.tasks.fake ? 'Fausses tâches (pour faire semblant)' : 'Vos tâches';

  for (const t of state.tasks.list) {
    const def = World.getTask(t.id);
    if (!def) continue;
    const li = el('li', t.done ? 'done' : '');
    const steps = def.steps.length > 1 ? ` (${t.done ? def.steps.length : t.step}/${def.steps.length})` : '';
    li.append(el('span', '', def.name + steps));
    if (!t.done) {
      const step = def.steps[t.step];
      li.append(el('small', '', `📍 ${World.roomNameAt(step.x, step.y)} — ${step.label}`));
    }
    list.append(li);
  }
}

export function renderRoleBadge() {
  const badge = $('#hud-role');
  badge.className = `role-badge ${state.role}`;
  badge.textContent = state.role === 'killer' ? '🔪 TUEUR' : '🛠️ INNOCENT';
  $('#btn-kill').classList.toggle('hidden', state.role !== 'killer');
}

/** Message permanent quand on est mort (fantôme). */
export function renderStatus() {
  const box = $('#hud-status');
  if (state.you.alive) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  box.textContent =
    state.role === 'innocent'
      ? '👻 Vous êtes un fantôme. Continuez vos tâches pour aider les innocents !'
      : '👻 Vous êtes un fantôme. Observez la suite de la partie…';
}

/* ------------------------------------------------------------------
 *  Fin de partie
 * ------------------------------------------------------------------ */
export function showGameOver(data) {
  const myTeamWon =
    (data.winner === 'innocents' && state.role === 'innocent') ||
    (data.winner === 'killers' && state.role === 'killer');

  const card = $('.end-card');
  card.className = `card end-card ${myTeamWon ? 'win' : 'lose'}`;
  $('#end-title').textContent = myTeamWon ? 'VICTOIRE' : 'DÉFAITE';
  $('#end-reason').textContent =
    `${data.winner === 'innocents' ? 'Les innocents gagnent' : 'Les tueurs gagnent'} — ${data.reason}`;

  const list = $('#end-roles');
  list.replaceChildren();
  for (const p of data.roles) {
    const li = el('li');
    li.append(dot(p.color), el('span', 'name', p.name + (p.id === state.playerId ? ' (vous)' : '')));
    li.append(el('span', `tag ${p.role}`, p.role === 'killer' ? '🔪 Tueur' : '🛠️ Innocent'));
    li.append(el('span', 'tag', p.left ? 'parti' : p.alive ? 'vivant' : 'mort'));
    list.append(li);
  }
  showScreen('end');
}
