# 🔪 TRAHISON

Jeu de déduction sociale **multijoueur en temps réel** (4 à 15 joueurs), jouable dans le navigateur.
Des innocents accomplissent des tâches pendant qu'un ou plusieurs tueurs secrets les éliminent.
Un corps est découvert ? Réunion, discussion, vote !

Technologies : **Node.js** (serveur), **Express** (pages web), **Socket.IO** (temps réel), **HTML/CSS/JavaScript** + **Canvas** (affichage). Aucun framework compliqué côté navigateur.

---

## 📁 Organisation du projet

```
trahison/
├── package.json            ← liste des dépendances et des commandes (npm start…)
├── README.md               ← ce fichier
├── docs/
│   └── ARCHITECTURE.md     ← comment ça marche (messages réseau, sécurité, extensions)
│
├── shared/
│   └── world.js            ← LA CARTE, LES TÂCHES, LES DISTANCES (utilisé par le serveur ET le navigateur)
│
├── server/                 ← le code qui tourne sur le serveur (l'arbitre)
│   ├── index.js            ← point de départ : lance le serveur web + Socket.IO
│   ├── config.js           ← tous les réglages (durées, vision, difficultés, couleurs…)
│   ├── socketHandlers.js   ← liste de tous les messages reçus des joueurs
│   ├── RoomManager.js      ← crée les salles et leurs codes (TRH-5821)
│   ├── Room.js             ← une salle : joueurs, hôte, « Prêt », paramètres
│   ├── Game.js             ← LES RÈGLES : rôles, déplacements, tâches, éliminations, votes, victoire
│   └── errors.js           ← type d'erreur affiché aux joueurs
│
├── public/                 ← ce qui est envoyé au navigateur
│   ├── index.html          ← tous les écrans (accueil, lobby, rôle, jeu, réunion, fin)
│   ├── css/style.css       ← l'apparence
│   └── js/
│       ├── main.js         ← chef d'orchestre : boutons + messages du serveur
│       ├── net.js          ← connexion au serveur
│       ├── state.js        ← mémoire du navigateur
│       ├── ui.js           ← affichage des écrans (lobby, rôle, tâches, fin)
│       ├── game.js         ← boucle de jeu : clavier, déplacement, boutons d'action
│       ├── renderer.js     ← dessin de la carte et des personnages
│       ├── joystick.js     ← joystick tactile pour téléphones
│       ├── minigames.js    ← les mini-jeux des tâches
│       └── meeting.js      ← réunion : chat + vote
│
└── scripts/
    └── bots.js             ← des joueurs robots pour tester seul(e)
```

---

## 🛠️ 1. Installation (une seule fois)

1. **Installer Node.js** (version 18 ou plus récente) : <https://nodejs.org> → bouton « LTS » → installer avec les options par défaut.
2. Vérifier l'installation : ouvrir un terminal (sous Windows : menu Démarrer → « PowerShell ») et taper :
   ```powershell
   node --version
   ```
   Un numéro du type `v22.x.x` doit s'afficher.
3. **Aller dans le dossier du projet** (adapter le chemin) :
   ```powershell
   cd C:\Users\VotreNom\Documents\trahison
   ```
   Astuce : dans l'Explorateur Windows, ouvrez le dossier `trahison`, cliquez dans la barre d'adresse, tapez `powershell` puis Entrée.
4. **Installer les dépendances** :
   ```powershell
   npm install
   ```
   Cela crée un dossier `node_modules` (ne pas le modifier).

   ⚠️ **Erreur « l'exécution de scripts est désactivée sur ce système » ?** C'est une sécurité de PowerShell sous Windows. Deux solutions :
   - taper `npm.cmd install` (puis `npm.cmd start`, `npm.cmd run bots -- …`) au lieu de `npm …` ;
   - ou autoriser une fois pour toutes les scripts pour votre compte :
     ```powershell
     Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
     ```

---

## ▶️ 2. Lancer le serveur

```powershell
npm start
```

Le terminal affiche :

```
  🔪  TRAHISON — serveur démarré
  Sur cet ordinateur :   http://localhost:3000
  Même Wi-Fi / réseau :   http://192.168.1.20:3000
```

- Laissez ce terminal **ouvert** tant que vous jouez.
- Pour arrêter : `Ctrl + C` dans le terminal.
- Pour développer : `npm run dev` relance le serveur automatiquement à chaque modification d'un fichier.

---

## 🏠 3. Créer une salle

1. Ouvrir <http://localhost:3000> dans le navigateur.
2. Taper son **pseudo**, cliquer sur **« Créer une salle »**.
3. Un **code** s'affiche (ex : `TRH-5821`). Vous êtes l'**hôte** 👑.
4. Réglez les **paramètres** (colonne de droite) : nombre de joueurs, nombre de tueurs (automatique ou manuel), durée, difficulté, temps de discussion et de vote…
5. Quand tout le monde a cliqué **« Je suis prêt »** et que le minimum de joueurs (4) est atteint, cliquez sur **« Lancer la partie »**.

## 🤝 4. Rejoindre une salle avec des amis

- Vos amis ouvrent l'adresse du jeu, tapent leur pseudo, entrent le **code** et cliquent sur **« Rejoindre une salle »**.
- Ou plus simple : cliquez sur **« Copier le lien d'invitation »** dans le lobby et envoyez-le : le code sera pré-rempli.

⚠️ L'adresse à donner dépend de l'endroit où se trouvent vos amis (voir sections 5 et 6).

---

## 🧪 5. Tester le multijoueur en local

### a) Sur un seul ordinateur (plusieurs onglets)
Chaque **onglet** du navigateur est un joueur différent.
1. Onglet 1 : créer une salle.
2. Onglets 2, 3, 4 : ouvrir <http://localhost:3000>, rejoindre avec le code.
3. Passez d'un onglet à l'autre pour jouer chaque personnage.

### b) Avec des robots (le plus pratique pour tester seul·e)
1. Créez une salle dans votre navigateur et notez le code.
2. Ouvrez un **deuxième terminal** dans le dossier du projet et tapez :
   ```powershell
   npm run bots -- TRH-5821 3
   ```
   → 3 robots rejoignent la salle, se mettent « Prêt », se promènent, parlent et votent blanc.
3. Lancez la partie depuis votre navigateur.

### c) Tester rapidement avec moins de joueurs
Par défaut il faut 4 joueurs. Pour tester à 3 :
```powershell
$env:MIN_PLAYERS=3; npm start
```
(sur Mac/Linux : `MIN_PLAYERS=3 npm start`)

### d) Sur le même Wi-Fi (téléphones, autres PC de la maison)
1. Lancez le serveur : le terminal affiche une ligne « Même Wi-Fi / réseau : http://192.168.x.x:3000 ».
2. Vos amis connectés **au même Wi-Fi** ouvrent cette adresse.
3. Si ça ne marche pas : Windows peut afficher une fenêtre « Pare-feu » au premier lancement → cochez **« Réseaux privés »** et autorisez. Vérifiez aussi que votre Wi-Fi est en profil « Privé ».

> 📱 **Téléphones et tablettes** : le jeu est entièrement jouable au doigt. Posez le doigt n'importe où sur la carte : un joystick apparaît, glissez pour marcher (plus le doigt s'éloigne, plus on va vite). Les boutons ronds en bas à droite servent à agir. Touchez le titre « Vos tâches » pour replier la liste.

---

## 🌍 6. Rendre le jeu accessible à distance (amis ailleurs)

Le jeu a besoin d'un **serveur Node.js qui reste allumé** (les salles sont gardées en mémoire et les joueurs restent connectés en permanence par WebSocket). Deux solutions :

### Option A — Tunnel temporaire depuis votre PC (gratuit, 5 minutes)
Votre PC reste le serveur ; un service crée une adresse publique temporaire.

**Avec Cloudflare Tunnel** (pas de compte nécessaire) :
1. Installez `cloudflared` : <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/>
   (Windows : `winget install --id Cloudflare.cloudflared`)
2. Lancez le jeu (`npm start`), puis dans un **autre** terminal :
   ```powershell
   cloudflared tunnel --url http://localhost:3000
   ```
3. Une adresse du type `https://xxxx.trycloudflare.com` s'affiche : envoyez-la à vos amis.

(Alternative : **ngrok** — `ngrok http 3000` après création d'un compte gratuit sur <https://ngrok.com>.)
⚠️ Le jeu s'arrête quand vous éteignez votre PC ou fermez le terminal.

### Option B — Hébergement en ligne permanent (Render, Railway, Fly.io…)
1. Créez un compte sur <https://github.com> et envoyez-y le projet (sans le dossier `node_modules`, déjà exclu par `.gitignore`).
2. Sur **Render** (<https://render.com>) : *New* → *Web Service* → choisissez votre dépôt GitHub.
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - Type d'instance : la formule gratuite suffit pour tester.
3. Render fournit une adresse `https://trahison-xxxx.onrender.com` : c'est l'adresse à partager.
   Le port est fourni automatiquement par l'hébergeur (variable `PORT`, déjà gérée par `server/config.js`).

Points importants :
- Utilisez **une seule instance** du serveur : toutes les salles vivent dans la mémoire de ce serveur. Avec plusieurs instances, deux joueurs pourraient arriver sur deux serveurs différents et ne pas se voir.
- Les formules gratuites « s'endorment » après un moment d'inactivité : la première connexion peut prendre ~30 secondes.
- Les plateformes « serverless » pensées pour des sites statiques ou des fonctions courtes ne conviennent pas telles quelles à ce type de jeu (état en mémoire partagé entre joueurs).

---

## 🎮 Règles du jeu

| | |
|---|---|
| **Rôles** | Attribués **secrètement par le serveur**. 4–6 joueurs : 1 tueur ; 7–10 : 2 ; 11–15 : 3 (modifiable par l'hôte). Les tueurs connaissent leurs complices. |
| **Innocents** | Accomplir leurs tâches (stations jaunes sur la carte). Chaque tâche finie fait monter la jauge commune. Morts, ils deviennent fantômes et peuvent **continuer leurs tâches**. |
| **Tueurs** | Éliminer les innocents (touche **T**, délai entre deux éliminations). Ils ont de **fausses tâches** pour faire semblant. |
| **Réunions** | **R** près d'un corps pour le signaler, ou **U** à la table d'urgence de la Cafétéria. Discussion (chat), puis vote. |
| **Vote** | Le joueur ayant le plus de voix est éjecté. **Égalité** ou **vote blanc** majoritaire → personne n'est éjecté. Les fantômes ne votent pas et ont leur propre chat. |
| **Victoire innocents** | Toutes les tâches terminées **ou** tous les tueurs éliminés. |
| **Victoire tueurs** | Autant de tueurs que d'innocents vivants (ils contrôlent le vote) **ou** fin du temps imparti. |

**Commandes (ordinateur)** : déplacement `Z Q S D` / `W A S D` / flèches · `E` utiliser · `R` signaler · `T` tuer · `U` réunion d'urgence · `Échap` fermer une tâche.

**Commandes (téléphone)** : doigt posé et glissé sur la carte = joystick · boutons ronds pour Utiliser / Signaler / Réunion / Tuer.

---

## 🔒 Sécurité (ce que le serveur contrôle)

- Les **rôles** ne sont envoyés qu'au joueur concerné (et aux complices pour les tueurs). Les autres ne les reçoivent jamais, même en lisant le trafic réseau.
- Le serveur **n'envoie que les joueurs visibles** (dans le rayon de vision). Les fantômes sont invisibles pour les vivants.
- Chaque action est **vérifiée côté serveur** : distance pour tuer / signaler / faire une tâche, délai entre éliminations, vitesse de déplacement (pas de téléportation), murs, durée minimale d'une tâche, un seul vote par joueur, etc.
- Le chat des fantômes n'est transmis qu'aux fantômes. Les textes sont affichés sans interprétation HTML (pas d'injection de code).
- Un « secret » de session permet de revenir dans la partie après un rechargement de page, sans pouvoir prendre la place de quelqu'un d'autre.

---

## 💡 Idées d'améliorations

Le code est organisé pour être facile à étendre (voir `docs/ARCHITECTURE.md`) :
- **Nouvelle tâche** : ajouter une ligne dans `TASKS` de `shared/world.js`.
- **Nouveau mini-jeu** : ajouter une fonction dans `GAMES` de `public/js/minigames.js`.
- **Nouvelle pièce** : ajouter un rectangle dans `ROOMS` et un couloir dans `CORRIDORS` (`shared/world.js`).
- Sabotages, conduits d'aération, rôles spéciaux (shérif, médecin…), sons, chat vocal…
