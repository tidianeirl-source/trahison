# Architecture de TRAHISON

## Le principe : client / serveur « faisant autorité »

```
 Navigateur A ─┐                         ┌─ ne fait QUE : afficher, lire le clavier,
 Navigateur B ─┼── WebSocket (Socket.IO) ─┤   envoyer des demandes
 Navigateur C ─┘                         │
                                         └─ SERVEUR (Node.js) : décide de TOUT
                                             rôles, positions valides, tâches,
                                             éliminations, votes, victoire
```

Le navigateur **demande** (« je veux tuer X », « j'ai fini ma tâche ») et le serveur **vérifie** avant d'accepter. Un joueur qui modifie le code de sa page ne peut donc pas tricher sur les règles.

## Cycle de vie

```
Accueil ──créer/rejoindre──▶ Lobby ──lancer──▶ Rôle (4,5 s) ──▶ Jeu ◀──▶ Réunion
                               ▲                                  │
                               └────────── Fin (victoire/défaite) ◀┘
```

- `Room.state` : `lobby` ou `playing`.
- `Game.phase` : `reveal` → `playing` ⇄ `meeting` → `over`.
- `Game.meeting.stage` : `discussion` → `vote` → `result`.

## Les messages réseau

### Du navigateur vers le serveur

| Message | Données | Effet |
|---|---|---|
| `room:create` | `{ name }` | crée une salle, renvoie `{ code, playerId, secret }` |
| `room:join` | `{ code, name }` | rejoint une salle |
| `room:rejoin` | `{ code, playerId, secret }` | revient après rechargement de page |
| `room:leave` | – | quitte la salle |
| `lobby:ready` | `{ ready }` | statut « Prêt » |
| `lobby:settings` | `{ settings }` | (hôte) modifie les paramètres |
| `lobby:start` | – | (hôte) lance la partie |
| `game:move` | `{ x, y }` | nouvelle position (vérifiée : vitesse + murs) |
| `game:taskStart` / `game:taskComplete` / `game:taskCancel` | `{ taskId }` | tâches (distance + durée minimale vérifiées) |
| `game:kill` | `{ targetId }` | (tueur) élimination |
| `game:report` | `{ bodyId }` | signaler un corps |
| `game:emergency` | – | réunion d'urgence |
| `meeting:chat` | `{ text }` | message de réunion |
| `meeting:vote` | `{ targetId }` ou `'skip'` | vote |

### Du serveur vers le navigateur

| Message | Envoyé à | Contenu |
|---|---|---|
| `lobby:update` | toute la salle | joueurs, hôte, prêts, paramètres |
| `game:init` | **chaque joueur séparément** | SON rôle, ses complices, ses tâches, noms/couleurs |
| `game:state` | chaque joueur (20×/s) | joueurs **visibles pour lui**, corps visibles, chrono, jauge |
| `game:tasks`, `game:you` | le joueur concerné | ses tâches, vivant/mort, délai d'élimination |
| `game:correct` | le joueur concerné | position corrigée si mouvement refusé |
| `game:youDied` | la victime | vous avez été éliminé |
| `meeting:start/stage/chat/voted/result/end` | salle (chat fantôme filtré) | réunion |
| `game:over` | toute la salle | gagnants + révélation des rôles |

## Où modifier quoi ?

| Je veux… | Fichier |
|---|---|
| changer la carte, ajouter une tâche | `shared/world.js` |
| changer durées, vision, difficultés | `server/config.js` |
| changer une règle (vote, victoire…) | `server/Game.js` |
| ajouter un mini-jeu | `public/js/minigames.js` (+ `type` dans `world.js`) |
| changer le dessin de la carte | `public/js/renderer.js` |
| changer l'apparence des écrans | `public/index.html` + `public/css/style.css` |

## Ajouter une fonctionnalité serveur (exemple : sabotage)

1. Dans `Game.js`, écrire une méthode `handleSabotage(playerId)` qui vérifie le rôle et la phase, puis modifie l'état.
2. Dans `socketHandlers.js`, ajouter `socket.on('game:sabotage', handle(() => { ... game.handleSabotage(playerId) }))`.
3. Dans le navigateur, appeler `request('game:sabotage')` depuis un bouton (`game.js`) et écouter les messages renvoyés (`main.js`).

## Limites connues

- Les salles sont en mémoire : un redémarrage du serveur les efface ; un seul processus serveur.
- Sur téléphone, le déplacement se fait au joystick tactile (`public/js/joystick.js`).
