/**
 * joystick.js — LE JOYSTICK TACTILE (téléphones et tablettes)
 *
 * Posez le doigt n'importe où sur la carte : un joystick apparaît sous
 * le doigt. Glissez dans une direction pour marcher ; plus le doigt
 * s'éloigne du centre, plus on va vite. Levez le doigt pour s'arrêter.
 *
 * Les boutons d'action (Utiliser, Signaler…) restent de simples boutons
 * à toucher : ils sont posés au-dessus de la carte.
 */
const RADIUS = 60; // distance (en pixels écran) pour aller à vitesse maximale

/** Direction actuelle : x et y entre -1 et 1 (0,0 = immobile). */
export const joystick = { x: 0, y: 0, active: false };

export function initJoystick(surface) {
  // Éléments visuels : un grand rond (la base) et un petit (le bouton)
  const base = document.createElement('div');
  base.className = 'joystick-base hidden';
  const knob = document.createElement('div');
  knob.className = 'joystick-knob';
  base.append(knob);
  surface.parentElement.append(base);

  let pointerId = null;
  let origin = { x: 0, y: 0 };

  surface.addEventListener('pointerdown', (e) => {
    // Seulement au doigt ou au stylet (la souris garde le clavier)
    if (e.pointerType === 'mouse' || pointerId !== null) return;
    e.preventDefault();
    pointerId = e.pointerId;
    try { surface.setPointerCapture(pointerId); } catch { /* pas grave */ }
    origin = { x: e.clientX, y: e.clientY };
    base.style.left = `${origin.x}px`;
    base.style.top = `${origin.y}px`;
    knob.style.transform = 'translate(-50%, -50%)';
    base.classList.remove('hidden');
    joystick.active = true;
  });

  surface.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > RADIUS) {
      dx = (dx / dist) * RADIUS;
      dy = (dy / dist) * RADIUS;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    // Petite "zone morte" au centre pour ne pas bouger par accident
    const strength = Math.min(dist, RADIUS) / RADIUS;
    if (strength < 0.15) {
      joystick.x = 0;
      joystick.y = 0;
    } else {
      joystick.x = dx / RADIUS;
      joystick.y = dy / RADIUS;
    }
  });

  const release = (e) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    joystick.x = 0;
    joystick.y = 0;
    joystick.active = false;
    base.classList.add('hidden');
  };
  surface.addEventListener('pointerup', release);
  surface.addEventListener('pointercancel', release);
}

/** Vrai si l'appareil a un écran tactile (pour adapter l'interface). */
export function isTouchDevice() {
  return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}
