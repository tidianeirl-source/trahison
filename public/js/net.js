/**
 * net.js — LA CONNEXION AU SERVEUR
 * `io()` vient de la bibliothèque Socket.IO chargée dans index.html.
 * Elle se connecte automatiquement au serveur qui a servi la page.
 */
export const socket = window.io({
  reconnectionDelay: 500,
});

/**
 * Envoie une demande au serveur et attend sa réponse.
 * Renvoie toujours un objet { ok: true, ... } ou { ok: false, error }.
 *
 * Exemple :  const res = await request('room:join', { code, name });
 */
export function request(event, data = {}) {
  return new Promise((resolve) => {
    socket.timeout(6000).emit(event, data, (err, response) => {
      if (err) resolve({ ok: false, error: 'Le serveur ne répond pas.' });
      else resolve(response || { ok: false, error: 'Réponse vide.' });
    });
  });
}

/* ---- Session sauvegardée dans l'onglet (sessionStorage) ----
 * sessionStorage est propre à CHAQUE onglet : on peut donc ouvrir
 * plusieurs onglets pour simuler plusieurs joueurs sur un même PC. */
const KEY = 'trahison-session';

export function saveSession(session) {
  sessionStorage.setItem(KEY, JSON.stringify(session));
}
export function loadSession() {
  try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; }
}
export function clearSession() {
  sessionStorage.removeItem(KEY);
}
