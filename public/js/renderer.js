/**
 * renderer.js — LE DESSIN DE LA CARTE (Canvas 2D)
 *
 * À chaque image (~60 fois par seconde), on redessine tout :
 *   1. le fond, les murs et les sols
 *   2. les stations de tâches et la table d'urgence
 *   3. les corps, puis les joueurs
 *   4. le "brouillard" autour du joueur (zone de vision)
 *
 * La "caméra" suit notre personnage : on décale tout le dessin pour que
 * notre joueur soit au centre de l'écran.
 */
import { state, who } from './state.js';

const World = window.World;
const { MAP, RULES } = World;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let zoom = 1;

  /** Adapter la taille du canvas à la fenêtre (et aux écrans "Retina"). */
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    zoom = Math.min(1.2, Math.max(0.55, Math.min(width, height) / 900));
  }
  window.addEventListener('resize', resize);
  resize();

  /* ---------------- Fonctions de dessin ---------------- */

  function drawWorld() {
    const zones = [...MAP.corridors, ...MAP.rooms];
    // Murs : on dessine chaque zone un peu plus grande, en couleur "mur"…
    ctx.fillStyle = '#4a5578';
    for (const z of zones) ctx.fillRect(z.x - 12, z.y - 12, z.w + 24, z.h + 24);
    // …puis le sol par-dessus : les ouvertures entre zones apparaissent toutes seules.
    ctx.fillStyle = '#262c40';
    for (const c of MAP.corridors) ctx.fillRect(c.x, c.y, c.w, c.h);
    for (const r of MAP.rooms) {
      ctx.fillStyle = r.floor;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      // Carrelage léger
      ctx.strokeStyle = '#ffffff08';
      ctx.lineWidth = 1;
      for (let gx = r.x; gx < r.x + r.w; gx += 50) {
        ctx.beginPath(); ctx.moveTo(gx, r.y); ctx.lineTo(gx, r.y + r.h); ctx.stroke();
      }
      for (let gy = r.y; gy < r.y + r.h; gy += 50) {
        ctx.beginPath(); ctx.moveTo(r.x, gy); ctx.lineTo(r.x + r.w, gy); ctx.stroke();
      }
    }
    // Noms des pièces
    ctx.fillStyle = '#ffffff40';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const r of MAP.rooms) ctx.fillText(r.name.toUpperCase(), r.x + r.w / 2, r.y + 34);
  }

  function drawEmergencyTable(time) {
    const { x, y } = MAP.emergency;
    ctx.fillStyle = '#5b6b8f';
    ctx.beginPath(); ctx.arc(x, y, 55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3d4865';
    ctx.beginPath(); ctx.arc(x, y, 45, 0, Math.PI * 2); ctx.fill();
    const pulse = 1 + Math.sin(time / 300) * 0.08;
    ctx.fillStyle = '#e0303f';
    ctx.beginPath(); ctx.arc(x, y, 16 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui';
    ctx.fillText('URGENCE', x, y + 34);
  }

  /** Stations de tâches : en jaune celles qu'on doit faire maintenant. */
  function drawTaskStations(time) {
    const myTargets = new Set();
    for (const t of state.tasks.list) {
      if (t.done) continue;
      const def = World.getTask(t.id);
      const s = def.steps[t.step];
      myTargets.add(`${s.x},${s.y}`);
    }
    for (const def of MAP.tasks) {
      for (const s of def.steps) {
        const mine = myTargets.has(`${s.x},${s.y}`);
        ctx.fillStyle = mine ? '#ffd23f' : '#6b7799';
        ctx.strokeStyle = mine ? '#fff6' : '#0004';
        ctx.lineWidth = 2;
        roundRect(s.x - 16, s.y - 16, 32, 32, 6);
        ctx.fill(); ctx.stroke();
        if (mine) {
          const r = 26 + Math.sin(time / 250) * 4;
          ctx.strokeStyle = '#ffd23f88';
          ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#ffd23f';
          ctx.font = '12px system-ui';
          ctx.fillText(s.label, s.x, s.y - 34);
        }
      }
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Un personnage : corps rond coloré + visière + nom. */
  function drawCharacter(x, y, color, name, { ghost = false, isMe = false } = {}) {
    ctx.save();
    if (ghost) ctx.globalAlpha = 0.45;
    // Ombre
    ctx.fillStyle = '#0006';
    ctx.beginPath(); ctx.ellipse(x, y + 18, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
    // Corps
    ctx.fillStyle = color;
    ctx.strokeStyle = '#000a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y, 17, 20, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Visière
    ctx.fillStyle = '#9fd8ff';
    ctx.beginPath(); ctx.ellipse(x + 6, y - 6, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffffaa';
    ctx.beginPath(); ctx.ellipse(x + 9, y - 8, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
    // Nom
    ctx.font = `${isMe ? 'bold ' : ''}13px system-ui`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000c';
    ctx.strokeText(name, x, y - 28);
    ctx.fillStyle = name.endsWith('🔪') ? '#ff7788' : '#fff';
    ctx.fillText(name, x, y - 28);
    ctx.restore();
  }

  /** Un corps au sol : un demi-personnage avec un os. */
  function drawBody(b) {
    const { color } = who(b.victimId);
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#000a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(b.x, b.y + 6, 18, 11, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(b.x - 3, b.y - 12, 6, 14);
    ctx.beginPath(); ctx.arc(b.x - 3, b.y - 12, 4, 0, Math.PI * 2); ctx.arc(b.x + 3, b.y - 12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /** Brouillard : tout ce qui est loin du joueur devient sombre. */
  function drawVision(screenX, screenY) {
    const radius = state.vision * zoom;
    const g = ctx.createRadialGradient(screenX, screenY, radius * 0.6, screenX, screenY, radius);
    g.addColorStop(0, 'rgba(5,7,12,0)');
    g.addColorStop(1, 'rgba(5,7,12,0.94)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  /* ---------------- Image complète ---------------- */
  function render(time) {
    // Le canvas était peut-être caché (taille 0) lors du dernier calcul.
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) resize();
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, width, height);
    if (!state.inGame) return;

    const me = state.myPos;
    ctx.save();
    // Caméra centrée sur nous
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-me.x, -me.y);

    drawWorld();
    drawEmergencyTable(time);
    drawTaskStations(time);

    const snap = state.snapshot;
    if (snap) {
      for (const b of snap.bodies) drawBody(b);
      // Les autres joueurs (positions lissées)
      for (const p of snap.players) {
        if (p.id === state.playerId) continue;
        const pos = state.drawPos.get(p.id) || p;
        const info = who(p.id);
        const isTeammate = state.teammates.includes(p.id);
        drawCharacter(pos.x, pos.y, info.color, info.name + (isTeammate ? ' 🔪' : ''), { ghost: !p.alive });
      }
    }
    // Nous-même, par-dessus
    const mine = who(state.playerId);
    drawCharacter(me.x, me.y, mine.color, mine.name, { ghost: !state.you.alive, isMe: true });
    ctx.restore();

    // Les fantômes voient toute la carte ; les vivants ont un brouillard.
    if (state.you.alive) drawVision(width / 2, height / 2);
  }

  return { render, resize };
}

