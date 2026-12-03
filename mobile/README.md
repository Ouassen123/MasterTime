# MasterTime Mobile (Android + iOS)

App mobile des professeurs (puis de l'administration) de MasterTime Tanger.
Expo SDK 58 / React Native / Expo Router — un seul code pour Android et iPhone.

Elle parle au **même serveur que le portail web** (`server/core.mjs`) : mêmes
comptes profs, mêmes demandes, mêmes avis. Rien à ré-importer.

## Espace administration (même app, bouton « الإدارة » à la connexion)

- **Demandes des profs en quasi temps réel** (rafraîchi toutes les 15 s + push) :
  accepter ou refuser avec une note ; pour un report sans créneau, tableau des
  créneaux/salles libres pour le choisir. Même logique que le desktop (gardes de
  conflit, historique, **avis FR/AR publié automatiquement**, notification au prof)
- **Avis** : créer, modifier, masquer/publier, supprimer
- **Professeurs** : donner une note (1 à 5 étoiles) et un commentaire — visibles
  par le prof dans l'app et notifiés en push
- Notifications admin (nouvelle demande), langue AR/FR, changement de mot de passe
- Comptes : desktop → Portail web → Comptes profs → *Comptes administrateur*

## Fonctions (côté professeur)

- Connexion avec le compte créé par l'admin (code provisoire → **changement
  obligatoire à la 1re connexion**)
- Séances de la semaine (navigation semaine par semaine, rafraîchi toutes les 30 s)
- **Annuler** une séance, ou **reporter** : tableau de la semaine choisie avec
  les créneaux libres et les salles / amphis disponibles (+ ses propres
  séances), choix d'une salle, ou envoi sans choisir (l'admin fixera le créneau)
- Après acceptation par l'admin : séance mise à jour + avis FR/AR publié
  automatiquement sur le site
- Mes demandes (statut, note de l'admin), notifications, notes de l'admin
- **Arabe / français** au choix (arabe par défaut, RTL automatique), mémorisé
- **Rappel local la veille à 18h00** de chaque séance du lendemain, avec la
  salle (fonctionne hors ligne ; désactivable dans Réglages)
- **Notifications push** (décision de l'admin) via Expo

## Lancer en développement

```bash
cd mobile
npm install --legacy-peer-deps   # conflit de peer react-dom sans l'option
EXPO_PUBLIC_API_URL=http://<IP-du-serveur>:8080 npx expo start
```

Au premier lancement, l'adresse du serveur se saisit aussi sur l'écran de
connexion (elle est mémorisée).

- **Expo Go** (iPhone / Android) : tout fonctionne **sauf le push distant sur
  Android** (retiré d'Expo Go depuis SDK 53) — les rappels locaux marchent.
- Pour le push complet : *development build* (`eas build --profile development`).

## Tester sur le PC (sans téléphone)

```bash
# 1. serveur sur une COPIE de la base (ne touche pas aux vraies données)
DB_PATH=/chemin/copie.db PORT=8090 node server/index.mjs
# 2. app en mode navigateur
cd mobile && EXPO_PUBLIC_API_URL=http://localhost:8090 npx expo start --web --port 8081
```

Ouvrir http://localhost:8081 (rappels locaux et push désactivés sur le web).

> `server/admin-ops.mjs` (opérations admin) est **généré** par
> `npm run build:server` (lancé automatiquement avant dev/test/build).

## Mise en production

1. **Serveur en HTTPS** (obligatoire pour iOS / Android en production) :
   `DB_PATH=... PORT=8080 node server/index.mjs` derrière un reverse proxy TLS.
   Le serveur envoie lui-même les push (toutes les 10 s) : il doit pouvoir
   joindre `https://exp.host`.
2. `npx eas-cli@latest init` (crée le `projectId` EAS, nécessaire au push) puis
   `eas build --platform all` et `eas submit`.
3. Android : configurer FCM (clé de service) dans EAS ; iOS : compte Apple
   Developer (APNs géré par EAS).

## Comptes

Console desktop → **Portail web → Comptes profs** :
- « Créer les comptes de tous les profs » : un compte `prof<id>` par prof
  enseignant, **code provisoire aléatoire** affiché une fois (copie CSV)
- « Code provisoire » par compte : régénère un code (le prof doit le changer)
