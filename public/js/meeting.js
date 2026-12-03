/**
 * meeting.js — LES RÉUNIONS (discussion + vote)
 *
 * Déroulement envoyé par le serveur :
 *   'meeting:start'  → ouverture, étape "discussion"
 *   'meeting:chat'   → nouveau message
 *   'meeting:stage'  → passage à l'étape "vote"
 *   'meeting:voted'  → quelqu'un a voté (on ne sait pas pour qui)
 *   'meeting:result' → dépouillement : qui a voté quoi, qui est éjecté
 *   'meeting:end'    → retour au jeu
 */
import { state, who } from './state.js';
import { request } from './net.js';
import { $, el, dot, toast } from './ui.js';

let countdown = null;

export function initMeeting() {
  $('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    const res = await request('meeting:chat', { text });
    if (!res.ok) toast(res.error);
  });

  $('#btn-skip').addEventListener('click', () => vote('skip'));
}

async function vote(targetId) {
  const m = state.meeting;
  if (!m || m.stage !== 'vote' || m.myVote || !state.you.alive) return;
  const res = await request('meeting:vote', { targetId });
  if (!res.ok) return toast(res.error);
  m.myVote = targetId;
  renderPlayers();
}

/** Ouverture de la réunion (ou resynchronisation après reconnexion). */
export function openMeeting(data) {
  state.meeting = { ...data, voted: new Set(data.players.filter((p) => p.voted).map((p) => p.id)) };
  // La liste des morts est révélée à tout le monde pendant la réunion.
  $('#meeting').classList.remove('hidden');

  const caller = who(data.callerId);
  if (data.reason === 'report') {
    $('#meeting-title').textContent = '💀 Corps signalé !';
    $('#meeting-subtitle').textContent = `${caller.name} a trouvé le corps de ${who(data.victimId).name}.`;
  } else {
    $('#meeting-title').textContent = "🚨 Réunion d'urgence";
    $('#meeting-subtitle').textContent = `${caller.name} a convoqué une réunion.`;
  }

  const log = $('#chat-log');
  log.replaceChildren();
  addSystemMessage(
    state.you.alive
      ? 'Discutez : qui était où ? Qu’avez-vous vu ? Le vote commencera ensuite.'
      : '👻 Vous êtes un fantôme : seuls les autres fantômes lisent vos messages.'
  );
  for (const msg of data.chat) addChatMessage(msg);

  $('#meeting-result').classList.add('hidden');
  setTimer(data.secondsLeft);
  renderStage();
  renderPlayers();
  if (data.result) showResult(data.result);
}

export function closeMeeting() {
  state.meeting = null;
  clearInterval(countdown);
  $('#meeting').classList.add('hidden');
  $('#chat-input').blur();
}

export function setStage(stage, secondsLeft) {
  if (!state.meeting) return;
  state.meeting.stage = stage;
  setTimer(secondsLeft);
  renderStage();
  renderPlayers();
  if (stage === 'vote') addSystemMessage('🗳️ Le vote est ouvert ! Cliquez sur un joueur ou votez blanc.');
}

export function markVoted(voterId) {
  if (!state.meeting) return;
  state.meeting.voted.add(voterId);
  renderPlayers();
}

/** Chrono local (le serveur reste maître du temps réel). */
function setTimer(seconds) {
  clearInterval(countdown);
  let s = seconds;
  $('#meeting-time').textContent = s;
  countdown = setInterval(() => {
    s = Math.max(0, s - 1);
    $('#meeting-time').textContent = s;
  }, 1000);
}

function renderStage() {
  const m = state.meeting;
  const labels = { discussion: 'Discussion', vote: 'Vote', result: 'Résultat' };
  $('#meeting-stage').textContent = labels[m.stage];
  const canVote = m.stage === 'vote' && state.you.alive && !m.myVote;
  $('#btn-skip').disabled = !canVote;
  $('#btn-skip').classList.toggle('hidden', m.stage === 'result');
  const canChat = m.stage !== 'result';
  $('#chat-input').disabled = !canChat;
}

/** La grille des joueurs (cliquable pendant le vote). */
function renderPlayers() {
  const m = state.meeting;
  if (!m) return;
  const list = $('#meeting-players');
  list.replaceChildren();
  const canVote = m.stage === 'vote' && state.you.alive && !m.myVote;

  for (const p of m.players) {
    const info = who(p.id);
    const li = el('li');
    if (!p.alive) li.classList.add('dead');
    if (m.myVote === p.id) li.classList.add('my-vote');
    li.append(dot(info.color), el('span', '', info.name + (p.id === state.playerId ? ' (vous)' : '')));

    if (m.stage === 'result' && m.result) {
      // Pastilles des personnes qui ont voté pour ce joueur
      const voters = el('span', 'voters');
      m.result.votes.filter((v) => v.targetId === p.id).forEach((v) => voters.append(dot(who(v.voterId).color)));
      li.append(voters);
    } else if (m.voted.has(p.id)) {
      li.append(el('span', 'voted', '✔ a voté'));
    }

    if (canVote && p.alive) {
      li.classList.add('votable');
      li.title = `Voter contre ${info.name}`;
      // 1er clic = sélection, 2e clic = confirmation (évite les erreurs)
      if (m.pending === p.id) {
        li.classList.add('my-vote');
        li.append(el('span', 'voted', 'Re-cliquer pour confirmer'));
      }
      li.addEventListener('click', () => {
        if (m.pending === p.id) vote(p.id);
        else {
          m.pending = p.id;
          renderPlayers();
        }
      });
    }
    list.append(li);
  }
  $('#btn-skip').disabled = !canVote;
}

export function addChatMessage(msg) {
  const info = who(msg.fromId);
  const li = el('li', msg.ghost ? 'ghost' : '');
  const name = el('b', '', `${msg.ghost ? '👻 ' : ''}${info.name} :`);
  name.style.color = info.color;
  li.append(name, document.createTextNode(msg.text));
  appendLog(li);
}

function addSystemMessage(text) {
  appendLog(el('li', 'system', text));
}

function appendLog(li) {
  const log = $('#chat-log');
  log.append(li);
  log.scrollTop = log.scrollHeight;
}

/** Affiche le résultat du vote. */
export function showResult(result) {
  const m = state.meeting;
  if (!m) return;
  m.stage = 'result';
  m.result = result;
  // Le joueur éjecté apparaît désormais comme mort
  if (result.ejectedId) {
    const p = m.players.find((x) => x.id === result.ejectedId);
    if (p) p.alive = false;
  }

  let text;
  const skips = result.votes.filter((v) => v.targetId === 'skip').length;
  if (result.outcome === 'ejected') {
    const name = who(result.ejectedId).name;
    text = `${name} a été éjecté.`;
    if (result.ejectedRole) {
      text += result.ejectedRole === 'killer' ? ` ${name} était un TUEUR ! 🔪` : ` ${name} était innocent… 😢`;
    }
    if (result.killersLeft !== null) text += ` (${result.killersLeft} tueur(s) restant(s))`;
  } else if (result.outcome === 'tie') {
    text = 'Égalité : personne n’est éjecté.';
  } else if (result.outcome === 'skip') {
    text = 'Le vote blanc l’emporte : personne n’est éjecté.';
  } else {
    text = 'Personne n’a voté.';
  }
  if (skips) text += ` — ${skips} vote(s) blanc(s).`;

  const box = $('#meeting-result');
  box.textContent = text;
  box.classList.remove('hidden');
  addSystemMessage(text);
  setTimer(6);
  renderStage();
  renderPlayers();
}
