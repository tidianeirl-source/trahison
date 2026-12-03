/**
 * main.js — LE CHEF D'ORCHESTRE CÔTÉ NAVIGATEUR
 *
 * 1. Branche les boutons de l'accueil et du lobby.
 * 2. Écoute TOUS les messages envoyés par le serveur et met à jour
 *    l'affichage en conséquence.
 */
import { state } from './state.js';
import { socket, request, saveSession, loadSession, clearSession } from './net.js';
import {
  $, showScreen, toast, renderLobby, showRoleReveal, renderTaskList,
  renderRoleBadge, renderStatus, showGameOver,
} from './ui.js';
import { initGame, updateHud, setYou, onTasksUpdate, teleport } from './game.js';
import { closeMinigame } from './minigames.js';
import {
  initMeeting, openMeeting, closeMeeting, setStage, markVoted, addChatMessage, showResult,
} from './meeting.js';

/* =====================================================================
 *  ACCUEIL
 * =================================================================== */
const nameInput = $('#input-name');
const codeInput = $('#input-code');
nameInput.value = localStorage.getItem('trahison-name') || '';

// Lien d'invitation : http://.../?code=TRH-1234 → code pré-rempli
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) codeInput.value = urlCode.toUpperCase();

function readName() {
  const name = nameInput.value.trim();
  if (!name) {
    $('#home-error').textContent = 'Choisissez d’abord un pseudo.';
    nameInput.focus();
    return null;
  }
  localStorage.setItem('trahison-name', name);
  return name;
}

/** Après création ou arrivée dans une salle. */
function enterRoom(res) {
  state.playerId = res.playerId;
  state.roomCode = res.code;
  saveSession({ code: res.code, playerId: res.playerId, secret: res.secret });
  history.replaceState(null, '', `?code=${res.code}`);
  $('#home-error').textContent = '';
  showScreen('lobby');
  renderLobby();
}

$('#btn-create').addEventListener('click', async () => {
  const name = readName();
  if (!name) return;
  const res = await request('room:create', { name });
  if (!res.ok) return ($('#home-error').textContent = res.error);
  enterRoom(res);
});

async function join() {
  const name = readName();
  if (!name) return;
  const code = codeInput.value.trim();
  if (!code) return ($('#home-error').textContent = 'Entrez le code de la salle.');
  const res = await request('room:join', { code, name });
  if (!res.ok) return ($('#home-error').textContent = res.error);
  enterRoom(res);
}
$('#btn-join').addEventListener('click', join);
codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && join());

/* =====================================================================
 *  LOBBY
 * =================================================================== */
$('#btn-copy-link').addEventListener('click', async () => {
  const link = `${location.origin}/?code=${state.roomCode}`;
  try {
    await navigator.clipboard.writeText(link);
    toast('Lien copié ! Envoyez-le à vos amis.');
  } catch {
    toast(link, 6000);
  }
});

$('#btn-ready').addEventListener('click', async () => {
  const me = state.lobby && state.lobby.players.find((p) => p.id === state.playerId);
  await request('lobby:ready', { ready: !(me && me.ready) });
});

$('#btn-start').addEventListener('click', async () => {
  const res = await request('lobby:start');
  $('#lobby-error').textContent = res.ok ? '' : res.error;
});

async function leaveRoom() {
  await request('room:leave');
  clearSession();
  state.playerId = null;
  state.roomCode = null;
  state.lobby = null;
  state.inGame = false;
  history.replaceState(null, '', '/');
  showScreen('home');
}
$('#btn-leave').addEventListener('click', leaveRoom);
$('#btn-end-leave').addEventListener('click', leaveRoom);

// Modification des paramètres par l'hôte
$('#settings-form').addEventListener('change', async (e) => {
  const input = e.target;
  if (!input.name) return;
  const value = input.type === 'checkbox' ? input.checked : input.value;
  const res = await request('lobby:settings', { settings: { [input.name]: value } });
  if (!res.ok) toast(res.error);
});

/* =====================================================================
 *  FIN DE PARTIE
 * =================================================================== */
$('#btn-replay').addEventListener('click', () => {
  showScreen('lobby');
  renderLobby();
});

/* =====================================================================
 *  MESSAGES DU SERVEUR
 * =================================================================== */
socket.on('connect', async () => {
  // Reconnexion automatique (page rechargée ou coupure réseau)
  const session = loadSession();
  if (!session) return;
  const res = await request('room:rejoin', session);
  if (!res.ok) {
    clearSession();
    if (state.screen !== 'home') toast(res.error);
    state.inGame = false;
    showScreen('home');
    return;
  }
  state.playerId = res.playerId;
  state.roomCode = res.code;
  // Si une partie est en cours, le serveur renverra 'game:init'.
  if (state.screen === 'home') {
    showScreen('lobby');
    renderLobby();
  }
});

socket.on('disconnect', () => toast('Connexion perdue… reconnexion en cours', 4000));

socket.on('room:kicked', ({ message }) => {
  toast(message, 5000);
  state.inGame = false;
  showScreen('home');
});

socket.on('lobby:update', (lobby) => {
  state.lobby = lobby;
  if (state.screen === 'lobby') renderLobby();
});

// --- Début de partie (ou reconnexion pendant une partie) ---
let revealTimer = null;
socket.on('game:init', (data) => {
  state.inGame = true;
  state.roster = new Map(data.roster.map((p) => [p.id, p]));
  state.role = data.me.role;
  state.teammates = data.me.teammates;
  state.complexity = data.settings.complexity;
  state.vision = data.vision;
  state.snapshot = null;
  state.drawPos.clear();
  state.lastOver = null;
  teleport(data.me.x, data.me.y);
  setYou(data.you);
  onTasksUpdate(data.tasks);
  renderRoleBadge();
  renderStatus();
  renderTaskList();
  closeMeeting();
  closeMinigame(true);

  clearTimeout(revealTimer);
  if (data.phase === 'reveal') {
    showRoleReveal();
    revealTimer = setTimeout(() => state.inGame && showScreen('game'), data.revealMs);
  } else {
    showScreen('game');
  }
});

socket.on('game:state', (snap) => {
  state.snapshot = snap;
  updateHud();
});

socket.on('game:tasks', onTasksUpdate);
socket.on('game:you', (you) => {
  setYou(you);
  renderStatus();
});
socket.on('game:correct', ({ x, y }) => teleport(x, y));

socket.on('game:youDied', () => {
  closeMinigame(true);
  state.you.alive = false;
  renderStatus();
  toast('💀 Vous avez été éliminé !', 4000);
});

// --- Réunions ---
socket.on('meeting:start', (data) => {
  closeMinigame(true);
  openMeeting(data);
});
socket.on('meeting:chat', addChatMessage);
socket.on('meeting:stage', ({ stage, secondsLeft }) => setStage(stage, secondsLeft));
socket.on('meeting:voted', ({ voterId }) => markVoted(voterId));
socket.on('meeting:result', showResult);
socket.on('meeting:end', ({ x, y, you }) => {
  closeMeeting();
  teleport(x, y);
  setYou(you);
  renderStatus();
});

// --- Fin de partie ---
socket.on('game:over', (data) => {
  clearTimeout(revealTimer);
  closeMeeting();
  closeMinigame(true);
  state.inGame = false;
  state.lastOver = data;
  showGameOver(data);
});

/* =====================================================================
 *  DÉMARRAGE
 * =================================================================== */
initGame();
initMeeting();
