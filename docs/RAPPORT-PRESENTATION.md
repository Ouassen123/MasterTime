# MasterTime Tanger — Benchmark & Guide de présentation

> Document de référence pour le rapport et la démonstration à l'administration FSJP.
> Date : 5 décembre 2026 — version cloud déployée.

---

## 1. Vue d'ensemble

```
                        ┌─────────────────────────────────────────┐
                        │   Serveur cloud (Oracle — raova-prod)   │
                        │   Ubuntu 24.04 · Docker · nginx + HTTPS │
                        │                                         │
   Étudiants (navigateur)──▶  Site public  mastertime.51.170.129.10.sslip.io
   Profs (téléphone)     ──▶  App web      …/app   + APK Android  │
   Admin (téléphone/web) ──▶  Console admin…/app → الإدارة         │
                        │   API Node + SQLite (mastertime.db)     │
                        │   Backup auto quotidien (14 jours)      │
                        └─────────────────────────────────────────┘

   PC secrétariat ──▶ App desktop Electron (base LOCALE indépendante)
```

**Un seul système, quatre façons d'y accéder** — c'est le message clé pour
l'administration : le même emploi du temps, la même base, partout.

---

## 2. Benchmark des quatre accès

| Fonctionnalité | 🌐 Site web public | 📱 App Android (APK) | 📱 iPhone (web/PWA) | 🖥️ App desktop |
|---|---|---|---|---|
| **Consultation EDT par master** | ✅ | ✅ | ✅ | ✅ |
| **Avis/annonces étudiants** | ✅ temps réel | ✅ | ✅ | ✅ (local) |
| **Connexion prof** | ✅ espace prof | ✅ | ✅ | — |
| **Demande d'annulation/report** | ✅ | ✅ | ✅ | — |
| **Notifications prof** | ✅ | ✅ push | ✅ | — |
| **Console admin complète** | — | ✅ | ✅ | ✅ (référentiels) |
| — Profs : créer / modifier | | ✅ | ✅ | ✅ |
| — Comptes : créer, code perso, activer | | ✅ | ✅ | — |
| — Statut « en ligne » + dernière connexion | | ✅ | ✅ | — |
| — Avis : notes ★ + suggestions prêtes | | ✅ | ✅ | — |
| — Traiter demandes profs | | ✅ | ✅ | ✅ |
| — Site : titre, couleurs, logo, annonces | | ✅ | ✅ | — |
| **Génération/édition des EDT** | — | — | — | ✅ exclusif |
| **Rapports / exports / import** | — | — | — | ✅ exclusif |
| **Hors ligne** | ❌ | cache partiel | ❌ | ✅ complet |
| **Installation** | aucune (lien) | APK 73 Mo | « Sur l'écran d'accueil » | installateur Windows |

### Lecture du benchmark

- **Le mobile/web est l'interface « métier » au quotidien** : profs et admin
  gèrent tout depuis le téléphone — aucun PC requis.
- **Le desktop reste l'outil de production** : génération des emplois du temps,
  référentiels, rapports, imports/exports — les fonctions lourdes.
- **Le site public est la vitrine** : étudiants et visiteurs, aucun compte requis.

---

## 3. ⚠️ Point d'attention : synchronisation (honnêteté technique)

Aujourd'hui il existe **deux bases de données** :

| Base | Contenu | État |
|---|---|---|
| **Serveur cloud** | comptes profs, demandes, avis, notes, réglages site | vit en temps réel |
| **PC desktop** | référentiels, génération EDT, rapports | copie indépendante |

- Les actions des profs (demandes, connexions) n'arrivent **que** sur le serveur.
- Les changements faits dans le desktop (ex. retouche d'un EDT) ne remontent
  **pas** automatiquement vers le site.
- Actuellement les deux bases sont quasi identiques (comptes : 91 local / 93
  serveur — 2 créés en ligne depuis le déploiement).

### Options à présenter à l'administration

| Option | Effort | Résultat |
|---|---|---|
| **A — Serveur = référence** | faible | L'admin web/mobile devient l'outil principal ; le desktop ne sert qu'à produire les EDT, puis on republie la base (5 min, semi-auto) |
| **B — Sync périodique** | moyen | Script qui remonte l'EDT du desktop → serveur et redescend demandes/notes → desktop (à développer, ~1 j) |
| **C — Tout en ligne** | fort | Le desktop devient client du serveur cloud (refactor important) |

**Recommandation : A maintenant, B ensuite.**

---

## 4. Script de démonstration (10 minutes)

### Préparation
- Ouvrir le site : `https://mastertime.51.170.129.10.sslip.io`
- Avoir l'APK installé sur un téléphone Android de démo (ou l'app web `/app`)
- Compte admin : `admin` / *(code actuel)*

### Déroulé

1. **Site public (2 min)** — « Voici ce que voient les étudiants »
   - Choisir un master → l'EDT s'affiche (prof, salle, horaires)
   - Montrer les annonces (reports/annulations en temps réel)
   - Insister : *« zéro installation, un lien suffit — même en 4G »*

2. **Espace prof (2 min)** — sur téléphone
   - Login prof (ex. `adil` / code provisoire fourni)
   - Ses séances, ses notifications, demande d'annulation en 3 clics

3. **Console admin (4 min)** — *le clou de la démo*
   - Onglet **الطلبات** : traiter une demande → l'avis est publié
     automatiquement sur le site, bilingue FR/AR
   - Onglet **الأساتذة** : créer un professeur en direct
   - Onglet **الحسابات** : créer un compte, **choisir soi-même le code**,
     voir 🟢 qui est connecté en ce moment, envoyer les identifiants
     **par WhatsApp en un clic**
   - Onglet **الموقع** : changer une couleur ou le logo → recharger le site
     public → *effet immédiat devant les yeux de l'administration*

4. **Robustesse (2 min)**
   - « Le serveur tourne 24h/24 — PC éteint, le site reste en ligne »
   - HTTPS + sauvegarde automatique quotidienne (14 jours d'historique)
   - QR codes pour distribuer l'app sans taper d'adresse

### Arguments clés à faire passer

- **Coût : 0 MAD** — infrastructure gratuite (Oracle Free Tier + Let's Encrypt)
- **Bilingue AR/FR** partout (interface, annonces générées, notifications)
- **Traçabilité** : chaque demande prof est horodatée et notifiée
- **Évolutif** : sous-domaine propre possible (`edt.fsjp.ac.ma` ou `edt.raova.online`)
  dès qu'un DNS payant sera disponible

---

## 5. Fiche technique (annexe rapport)

| Élément | Détail |
|---|---|
| Adresse principale | `https://mastertime.51.170.129.10.sslip.io` |
| Adresses de secours | `…nip.io`, `…traefik.me` (même serveur) |
| APK Android | GitHub `releases/download/mobile-latest` (73 Mo) |
| Serveur | Oracle Cloud, 2 OCPU / 12 Go RAM, Docker |
| Base | SQLite WAL — backup quotidien 02h15 UTC, rétention 14 j |
| HTTPS | Let's Encrypt, renouvellement automatique (cron 03h00) |
| Sécurité | mots de passe scrypt, sessions expirables, codes provisoires |
| Code source | github.com/Ouassen123/MasterTime |

---

## 6. Points ouverts (à dire ou pas en démo)

- ✅ Comptes profs : création individuelle/en masse, code personnalisé,
  statut en ligne, activation — **fait**
- ✅ Avis rapides : suggestions prêtes à toucher — **fait**
- ⏳ Sync desktop↔cloud : décision A/B/C à acter avec l'administration
- ⏳ Domaine propre (`edt.raova.online`) : bloqué par le DNS Oracle gratuit —
  débloquer via le registrar du domaine ou un compte OCI payant
