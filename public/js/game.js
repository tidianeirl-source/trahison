/**
 * game.js — LA BOUCLE DE JEU CÔTÉ NAVIGATEUR
 *
 *  - lit le clavier et déplace NOTRE personnage (de façon fluide)
 *  - envoie notre position au serveur ~20 fois par seconde
 *  - lisse le mouvement des autres joueurs
 *  - active/désactive les boutons d'action (Utiliser, Signaler, …)
 *  - dessine l'image à chaque frame
 */
import { state, who } from './state.js';
import { socket, request } from './net.js';
import { $, toast, renderTaskList } from './ui.js';
import { createRenderer } from './renderer.js';
import { openMinigame, closeMinigame, isMinigameOpen } from './minigames.js';
import { joystick, initJoystick, isTouchDevice } from './joystick.js';

const World = window.World;
const { RULES, MAP } = World;

const keys = new Set();
let renderer = null;
let lastFrame = performance.now();
let lastSent = 0;
let lastSentPos = { x: 0, y: 0 };

/* ------------------------------------------------------------------
 *  Initialisation (appelée une seule fois au chargement de la page)
 * ------------------------------------------------------------------ */
export function initGame() {
  renderer = createRenderer($('#game-canvas'));
  initJoystick($('#game-canvas')); // déplacement au doigt sur téléphone
  if (isTouchDevice()) document.body.classList.add('touch');

  // Sur téléphone, la liste des tâches se replie d'un toucher sur son titre
  $('#task-list-title').addEventListener('click', () => $('.hud-tasks').classList.toggle('collapsed'));

  // Clavier. On utilise e.code (position physique de la touche) pour les
  // déplacements : ZQSD sur un clavier AZERTY = WASD sur un clavier QWERTY.
  window.addEventListener('keydown', (e) => {
    if (isTyping()) return;
    keys.add(e.code);
    if (state.screen !== 'game' || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'e') actionUse();
    else if (k === 'r') actionReport();
    else if (k === 't') actionKill();
    else if (k === 'u') actionEmergency();
    else if (e.key === 'Escape') closeMinigame();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  $('#btn-use').addEventListener('click', actionUse);
  $('#btn-report').addEventListener('click', actionReport);
  $('#btn-kill').addEventListener('click', actionKill);
  $('#btn-emergency').addEventListener('click', actionEmergency);
  $('#task-close').addEventListener('click', () => closeMinigame());

  requestAnimationFrame(loop);
}

function isTyping() {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
}

/** Peut-on bouger en ce moment ? */
function canMove() {
  return state.inGame && state.snapshot && state.snapshot.phase === 'playing' && !state.meeting && !isMinigameOpen();
}

/* ------------------------------------------------------------------
 *  La boucle (≈ 60 fois par seconde)
 * ------------------------------------------------------------------ */
function loop(time) {
  const dt = Math.min(0.05, (time - lastFrame) / 1000); // secondes depuis la dernière image
  lastFrame = time;

  if (state.screen === 'game') {
    updateMovement(dt, time);
    smoothOthers(dt);
    updateButtons(time);
    renderer.render(time);
  }
  requestAnimationFrame(loop);
}

function updateMovement(dt, time) {
  if (!canMove()) return;
  let dx = 0;
  let dy = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;

  // Clavier : direction "pleine vitesse"
  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    dx /= len;
    dy /= len;
  } else if (joystick.active) {
    // Téléphone : la direction ET la vitesse viennent du joystick
    dx = joystick.x;
    dy = joystick.y;
  }

  if (dx || dy) {
    const step = RULES.PLAYER_SPEED * dt;
    const nx = state.myPos.x + dx * step;
    const ny = state.myPos.y + dy * step;
    // On teste X et Y séparément : ça permet de "glisser" le long des murs.
    if (World.isWalkable(nx, state.myPos.y)) state.myPos.x = nx;
    if (World.isWalkable(state.myPos.x, ny)) state.myPos.y = ny;
  }

  // Envoi au serveur (max 20 fois/s, et seulement si on a bougé)
  const moved = state.myPos.x !== lastSentPos.x || state.myPos.y !== lastSentPos.y;
  if (moved && time - lastSent > 50) {
    lastSent = time;
    lastSentPos = { ...state.myPos };
    socket.emit('game:move', { x: Math.round(state.myPos.x * 10) / 10, y: Math.round(state.myPos.y * 10) / 10 });
  }
}

/** Les autres joueurs glissent doucement vers leur position reçue. */
function smoothOthers(dt) {
  if (!state.snapshot) return;
  const seen = new Set();
  for (const p of state.snapshot.players) {
    seen.add(p.id);
    const cur = state.drawPos.get(p.id);
    if (!cur || Math.hypot(cur.x - p.x, cur.y - p.y) > 200) {
      state.drawPos.set(p.id, { x: p.x, y: p.y });
    } else {
      const k = Math.min(1, dt * 14);
      cur.x += (p.x - cur.x) * k;
      cur.y += (p.y - cur.y) * k;
    }
  }
  for (const id of state.drawPos.keys()) if (!seen.has(id)) state.drawPos.delete(id);
}

/* ------------------------------------------------------------------
 *  Recherche des actions possibles
 * ------------------------------------------------------------------ */
function findUsableTask() {
  if (state.role === 'killer' && !state.you.alive) return null;
  for (const t of state.tasks.list) {
    if (t.done) continue;
    const def = World.getTask(t.id);
    const step = def.steps[t.step];
    if (World.distance(state.myPos, step) <= RULES.USE_RANGE) return { task: t, def, step };
  }
  return null;
}

function findKillTarget() {
  if (state.role !== 'killer' || !state.you.alive || !state.snapshot) return null;
  let best = null;
  let bestDist = RULES.KILL_RANGE - 5; // petite marge par rapport au serveur
  for (const p of state.snapshot.players) {
    if (p.id === state.playerId || !p.alive || state.teammates.includes(p.id)) continue;
    const d = World.distance(state.myPos, p);
    if (d <= bestDist) { best = p; bestDist = d; }
  }
  return best;
}

function findBody() {
  if (!state.you.alive || !state.snapshot) return null;
  return state.snapshot.bodies.find((b) => World.distance(state.myPos, b) <= RULES.REPORT_RANGE - 5) || null;
}

function canEmergency() {
  return state.you.alive && state.you.emergencyLeft > 0 &&
    World.distance(state.myPos, MAP.emergency) <= RULES.EMERGENCY_RANGE - 5;
}

/* ------------------------------------------------------------------
 *  HUD : boutons, chrono, jauge
 * ------------------------------------------------------------------ */
let lastRoomName = '';
function updateButtons(time) {
  const playing = canMove();
  setDisabled('#btn-use', !(playing && findUsableTask()));
  setDisabled('#btn-report', !(playing && findBody()));
  setDisabled('#btn-emergency', !(playing && canEmergency()));

  if (state.role === 'killer') {
    const cooldown = Math.max(0, Math.ceil((state.killReadyAt - time) / 1000));
    const btn = $('#btn-kill');
    const label = cooldown > 0 ? `Tuer (${cooldown}s)` : 'Tuer';
    if (btn.dataset.label !== label) {
      btn.dataset.label = label;
      btn.innerHTML = `${label} <kbd>T</kbd>`;
    }
    setDisabled('#btn-kill', !(playing && cooldown === 0 && findKillTarget()));
  }

  const room = World.roomNameAt(state.myPos.x, state.myPos.y);
  if (room !== lastRoomName) {
    lastRoomName = room;
    $('#hud-room').textContent = `📍 Vous êtes : ${room}`;
  }
}

function setDisabled(selector, disabled) {
  const b = $(selector);
  if (b.disabled !== disabled) b.disabled = disabled;
}

/** Mise à jour de la jauge et du chrono (à chaque "photo" du serveur). */
export function updateHud() {
  const snap = state.snapshot;
  if (!snap) return;
  const pct = Math.round(snap.progress * 100);
  $('#progress-fill').style.width = `${pct}%`;
  $('#progress-text').textContent = `${pct} %`;
  const m = Math.floor(snap.timeLeft / 60);
  const s = String(snap.timeLeft % 60).padStart(2, '0');
  const timer = $('#hud-timer');
  timer.textContent = `⏱ ${m}:${s}`;
  timer.classList.toggle('urgent', snap.timeLeft <= 60);
}

/* ------------------------------------------------------------------
 *  Actions
 * ------------------------------------------------------------------ */
async function actionUse() {
  if (!canMove()) return;
  const found = findUsableTask();
  if (!found) return;
  const res = await request('game:taskStart', { taskId: found.task.id });
  if (!res.ok) return toast(res.error);

  const stepInfo = found.def.steps.length > 1 ? ` — ${found.step.label}` : '';
  openMinigame({
    title: found.def.name + stepInfo,
    type: res.type,
    complexity: res.complexity,
    onSuccess: async () => {
      const done = await request('game:taskComplete', { taskId: found.task.id });
      if (!done.ok) return toast(done.error);
      toast(done.done ? '✔ Tâche terminée !' : '✔ Étape terminée, passez à la suivante.');
    },
    onClose: () => request('game:taskCancel'),
  });
}

async function actionReport() {
  if (!canMove()) return;
  const body = findBody();
  if (!body) return;
  const res = await request('game:report', { bodyId: body.id });
  if (!res.ok) toast(res.error);
}

async function actionKill() {
  if (!canMove()) return;
  const target = findKillTarget();
  if (!target || performance.now() < state.killReadyAt) return;
  const res = await request('game:kill', { targetId: target.id });
  if (!res.ok) toast(res.error);
}

async function actionEmergency() {
  if (!canMove() || !canEmergency()) return;
  const res = await request('game:emergency');
  if (!res.ok) toast(res.error);
}

/* ------------------------------------------------------------------
 *  Appelé par main.js quand le serveur envoie des infos
 * ------------------------------------------------------------------ */
export function setYou(you) {
  state.you = { ...state.you, ...you };
  if (typeof you.killCooldownMs === 'number') state.killReadyAt = performance.now() + you.killCooldownMs;
}

export function onTasksUpdate(tasks) {
  state.tasks = tasks;
  renderTaskList();
}

export function teleport(x, y) {
  state.myPos = { x, y };
  lastSentPos = { x, y };
}

export { who };
