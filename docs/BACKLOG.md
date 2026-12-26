# Backlog

Cap : un **Jarvis**. Une app qui change la façon de s'organiser, produire, apprendre, faire du sport, pas un tableau de bord. Mis à jour à chaque livraison.

Dernière mise à jour : 26 décembre 2026

## 🎯 Décisions du 26 décembre

Ordre retenu :
1. **Relance matin et soir** (sans IA)
2. **Apprendre** : problème de code du jour (LeetCode/NeetCode), puis bibliothèque de lecture
3. **Cerveau : Claude via serveur MCP**, dépôt séparé `cerveau`, lecture seule d'abord
4. Finance par commerçant, capture voix, ajustement d'agenda

Données exposables à Claude via MCP : tâches, notes, rêves ; sport et sommeil hors Strava ; finance **agrégée seulement** (totaux par catégorie, ni lignes ni commerçants). Le sport Strava passe par le connecteur de Claude.

Les deux semaines d'usage de l'Accueil se font en parallèle, pas avant.

## 🙋 À faire de mon côté

- [ ] Déployer : `git pull` puis `firebase deploy --only hosting,functions,firestore:rules`, rechargement forcé
- [ ] Relier l'agenda (lien privé iCal, [docs/agenda.md](agenda.md)) : le programme du jour en dépend
- [ ] **Deux semaines : ouvrir l'app chaque matin** (mobilité, rêve, tâches, programme). Noter ce qui manque ou gêne, en parallèle des chantiers
- [ ] Finance : supprimer les 3 lignes de test (« Test », « Test retour », « Mcdonald » à −1 €) et trier les 976 € « À classer »
- [ ] Sport : importer le fichier des séances avec parcours et plan, remplir « Mon profil »
- [ ] Sport : connecteur Google Agenda et deux paragraphes dans la routine Strava ([docs/sante.md](sante.md), partie 3)
- [ ] Sport : créer l'application Strava et la connecter, pour envoyer le renfo ([docs/strava.md](strava.md))
- [ ] Surveiller le sommeil profond : à 0 sur la première nuit reçue (Garmin le transmet-il à Santé ?)
- [ ] Comparer chaque compte de l'app avec la banque ou la plateforme, noter les écarts
- [ ] Rappel mensuel sur l'iPhone : solde du Livret A, parts du PEE, réimport Bitstack et Revolut
- [ ] Activer GitHub Pages pour la démo : Settings › Pages › Source : « GitHub Actions »
- [ ] Déploiement automatique (GitHub Action) : demandé, sans réponse. Il faut un compte de service Firebase en secret, que moi seul peux ajouter

## 🔁 La boucle Jarvis

Aujourd'hui l'app **capte** et **affiche**. Il manque la suite : croiser, relancer, agir, converser. Ordre : supprimer, relancer, agir, converser.

### 1. Supprimer
- [x] Purge des textes (26 déc.) : une info par ligne, chiffre puis libellé puis écart, pas de phrase explicative
- [x] Écran Accueil : mobilité, rêve, tâches, programme, une ligne d'alerte argent (26 déc.)
- [ ] Revue d'écran par écran à l'usage : tout ce qui n'a pas été ouvert en deux semaines part
- [ ] Sport : une seule FC « repos » et un seul chiffre de sommeil (doublons)
- [ ] Finance : lignes de test et hors-budget sortis des vues par défaut

### 2. Relancer (sans IA, le plus gros manque)
- [ ] Message du matin sur l'écran verrouillé : séance du jour, 1ère tâche, 1er événement
- [ ] Message du soir : rêve non noté, tâches restantes, séance faite ou non
- [ ] Web Push (PWA iPhone 16.4+) ou raccourci Apple déclenché à heure fixe : à tester les deux
- [ ] Widget écran verrouillé ou d'accueil : prochaine action, une ligne

### 3. Agir
- [ ] Saisie en un geste depuis l'Action Button : voix vers rêve, note, tâche, dépense (existe pour rêve, note, dépense, entrée, eau ; manque la tâche)
- [ ] Séance déplacée ou allégée : proposition d'ajustement dans Google Agenda, un appui pour accepter
- [ ] Finance : catégories **par commerçant d'abord** (règle mémorisée, 90 % du tri sans IA), puis catégories plus fines : Loyer, Électricité, Internet, Assurance, Restaurants, Courses…
- [ ] Finance : « essentiel / social / superflu » déduit de la catégorie, plus saisi ligne par ligne
- [ ] Finance : « Il te reste avant la paie » fiable (hors budget, argent déjà déplacé)

### 4. Croiser
- [ ] Un seul indicateur de forme (sommeil, FC repos, charge) qui décide mobilité douce, séance dure ou repos, visible sur l'Accueil seulement quand il y a un signal
- [ ] Rêves et sommeil : lien affiché seulement s'il est net
- [ ] Argent et agenda : alerte avant un gros prélèvement un jour de déplacement (à voir si utile)

### 5. Converser (voir « IA » plus bas)

### Apprendre (priorité 2, décidé le 26 déc.)
- [ ] Onglet *Apprendre* : problème de code du jour (LeetCode/NeetCode, série, difficulté, « fait sans IA ») ; bibliothèque de lecture (À lire, En cours, Lu, pages par jour, date de fin estimée)
- [ ] Pensées : types de notes (Idée, À faire, Réflexion, Envie d'achat) depuis l'Action Button ; l'envie d'achat rejoint une liste dans Finance

### Plus tard
- Santé : objectif d'hydratation réglable (2 L fixes)
- UI : confirmation façon Dynamic Island ; tirer pour actualiser ; bouton + en menu radial ; cartes de comptes qui s'agrandissent
- Sport : contrôle du GPS (piste, sauts de position) ; FC de tout l'historique

## 🧠 IA : position

**Constat.** Appeler l'API Anthropic depuis l'app, c'est une fonction qui envoie un texte et reçoit un texte. Ce n'est pas un projet, et la valeur est faible :
- l'IA ne voit que ce que l'app lui envoie, une seule fois, sans mémoire ni suite
- il n'y a pas de conversation : je ne peux ni la questionner ni la corriger
- clé à garder, coût à chaque appel, texte généré qui retombe dans l'app (le « ringard » que je veux supprimer)
- le sport ne peut de toute façon pas passer par là : l'accord de l'API Strava interdit de donner ces données à une IA

**Ce qui vaut le coup.** L'IA est un projet à part : le **cerveau**. L'app reste le **corps** (capter, afficher, stocker).

| Option | Idée | Pour | Contre |
|---|---|---|---|
| **A. Claude comme cerveau, via un serveur MCP** | Un serveur MCP sur mes données (lecture de la journée, des finances, des pensées ; écriture de tâches, notes, propositions d'agenda). Claude (chat + tâches planifiées + connecteur Strava) l'utilise | Conversation réelle, mémoire, aucun appel facturé à l'unité, Strava par son connecteur officiel, rien de généré dans l'app | Authentification à soigner ; ne s'exécute que quand je lance Claude ou une tâche planifiée |
| **B. Agent local sur le mini PC** | Modèle local + mêmes outils, sur le serveur maison | Finance et santé restent chez moi, pas de coût | Modèles locaux plus faibles ; à monter et maintenir |
| **C. API dans l'app, étroite** | Seulement pour le reste non classé (dépenses sans règle) | Simple, déjà codé (`classifyNow`) | Valeur faible une fois les règles par commerçant faites |

**Choix retenu.** Commencer par **A** dans un dépôt séparé (`cerveau`) : un MCP en lecture seule d'abord, deux outils (journée, finances du mois), puis écriture (tâche, note). **B** plus tard si je veux garder les données chez moi. **C** reste éteinte (`CLAUDE_SORT` off) tant que les règles par commerçant ne laissent pas un reste qui le justifie.

**Garde-fous.**
- Lecture et écriture séparées, outils nommés, jamais l'accès brut à Firestore
- Jamais de données Strava de l'app vers une IA : le sport passe par le connecteur Strava de Claude
- URL d'agenda et jetons restent côté serveur, jamais dans le dépôt (public)
- Ce que Claude écrit dans l'app est court, daté, marqué « proposé » et annulable

**Décidé le 26 déc.** Option A pour commencer ; finance agrégée seulement ; voir « Décisions ».

## 🧱 Bloqué ou à décider

- **Décision IA** : débloque le texte du verdict de séance, la synthèse hebdomadaire des rêves, les ajustements d'agenda, et le tri `classifyNow` (voir « IA : position »)
- **Webhook Strava** : l'accord de l'API interdit de transmettre les données à une IA. Piste : un webhook qui ne transmet que l'identifiant et déclenche la routine, qui lit la sortie par le connecteur officiel
- **Livret A hors synchro** : la Caisse d'Épargne n'a partagé que le compte courant (DSP2). Solde à la main ; virements depuis le courant bien reconnus comme épargne
- **PEE Amundi** : pas d'API ; parts à mettre à jour à la main. Historique connu seulement depuis la saisie (un export des opérations permettrait la vraie courbe)
- **Courbe crypto exacte** : mois passés valorisés au dernier prix d'achat ; il faudrait l'historique des cours côté serveur
- **Ethena (ENA)** : vérifier que Yahoo Finance fournit `ENA-EUR`
- **« Ta forme ce matin » absente sur les vraies données** : cause non vérifiée (nuit et FC repos du jour reçues ?)
- **CI « Demo » en échec** : probablement GitHub Pages non activé, non vérifié

## 🔧 Dette technique

- [ ] Jeton d'ingestion copié dans chaque raccourci : un raccourci « Envoyer » unique le garderait à un seul endroit
- [ ] Tester les règles Firestore dans la CI (émulateur non installable ici)
- [ ] Captures du README à refaire (Accueil, Finance)
- [ ] `lib/training.ts` et `lib/plan.ts` : phrases générées en code, à relire à l'usage

## ✅ Fait

**Accueil et purge** (26 décembre)
- Accueil : mobilité du matin, rêve (masqué après midi), tâches du jour, programme (agenda Google par lien privé + séance du plan), une ligne d'alerte argent
- Tâches dans l'app, ajout depuis le bouton +
- Sport regroupé (Résumé, Tendances, Séances), mise en page PC en colonnes
- Séance du plan jamais notée contre un footing du même jour
- Purge des textes sur Sport, Finance, feuilles de saisie et Pensées

**Sport : plan, parcours et envoi sur Strava** (23 décembre)
- Prochaine séance du plan sur le résumé, avec ses consignes et l'avancement de la semaine
- Note sur 10 de chaque sortie prévue dans Google Agenda, calculée sans IA : structure, allures, FC, récupérations, échauffement, durée ; ce qui n'est pas lisible dans le plan ne compte pas
- Frise prévu / réalisé des séances de fractionné, répétitions en vert, orange ou rouge
- « Respect du plan » sur 28 jours dans les tendances : sorties faites, note moyenne, point qui coûte le plus
- Parcours sur fond OpenStreetMap, coloré par allure ou par FC, répétitions numérotées ; chargé seulement quand on l'ouvre
- Renfo guidé envoyé sur Strava en fin de séance, en écriture seule, avec « Réessayer » et sans doublon
- Déploiement des fonctions possible sans clé Anthropic

**Sport : résumé, tendances et analyse des séances, sans IA** (23 décembre)
- Trois parties : *Résumé*, *Tendances*, *Séances* ; seulement les 3 dernières séances sur le résumé, l'historique complet par mois avec un filtre par type
- « Ta forme ce matin » : nuit, FC au repos, charge récente et séance de la veille donnent un conseil simple
- Progression : allure en footing ramenée à la même FC, comparée aux 6 semaines d'avant, avec l'effet possible de la température
- Mois en cours comparé au mois dernier à la même date ; volume, séances ou charge par semaine et par mois
- Équilibre : charge des 7 derniers jours contre l'habitude, répartition par zone cardiaque
- Objectif et chronos : temps estimé pour la prochaine course, en préférant les temps officiels notés dans la description Strava
- Santé et entraînement : sommeil et allure, séances du soir et sommeil, grosses séances et FC au repos ; un lien n'est affiché que s'il est net
- Page d'une séance : type reconnu tout seul, « À retenir », répétitions avec récupération cardiaque, tours, courbes, zones, séances comparables, santé du matin, ressenti
- Profil (FC max, FC au repos, prochaine course) dans Firestore seulement
- Mobilité et renfo guidées : lecteur plein écran, chronos, charges, gauche et droite, reprise après fermeture, version douce en cas de gêne

**Finance : Compte courant et Patrimoine séparés** (23 novembre, inspiré de Personal Finance de Claude)
- Deux parties : *Compte courant* (le quotidien) et *Patrimoine* (épargne et placements seulement, sans le compte courant ni total « tout compris »)
- Mois calé sur le jour où le salaire arrive vraiment (le 27 par défaut), reconnu même sans le mot « salaire » dans le libellé
- « Il te reste avant la paie » : solde moins les prélèvements attendus d'ici la paie
- Ce mois-ci : gagné, dépensé, mis de côté, comparés au mois dernier, avec la moyenne et la capacité d'épargne
- « Où est passé ton salaire » : dépenses par catégorie, moyenne et écart au mois dernier ; un appui ouvre la catégorie
- « À surveiller » : découvert prévu, frais bancaires sur 12 mois (nets des remises), paiements en double, abonnements en hausse
- « Chaque mois » : les dépenses récurrentes repérées seules, avec leur coût annuel
- Argent gagné par type (salaire, aides, virements reçus) comparé au mois dernier
- Hors budget (26 novembre) : un prêt, un don ou une grosse rentrée ponctuelle sont repérés seuls et comptés à part, hors revenus, dépenses, moyennes et épargne ; ce qui en reste sur le compte n'entre pas dans « Il te reste avant la paie ». N'importe quel mouvement peut être sorti du budget (ou y être remis) d'un geste
- Salaire versé en avance : le mois démarre le jour où il arrive, dès le 15

**Socle**
- PWA React installable sur l'écran d'accueil de l'iPhone, connexion Google, données rangées sous mon seul compte
- Point d'entrée `ingest` avec jeton secret (tolérant sur la façon de l'écrire dans un raccourci) ; un jeton refusé est journalisé sans jamais écrire le jeton
- CI GitHub Actions, démo publique sur données fictives
- Interface façon iOS : gros titres, barre d'onglets en verre, mode sombre
- Backlog tenu à jour dans le repo

**Captures iPhone**
- Dossier « Capture » sur l'Action Button : 5 raccourcis avec leurs icônes (Rêve, Note, Dépense, Entrée, Eau) et une notification de confirmation
- Automatisation Apple Pay : chaque paiement arrive tout seul (en service depuis le 9 novembre)

**Sport**
- Import de l'historique Strava (fichier .json) : toutes les activités, distance, allure, durée, dénivelé, effort relatif, FC moyenne et max des sorties récentes
- Semaine calculée à partir des sorties : volume, nombre de sorties, durée, FC moyenne, comparaison avec la moyenne des 4 semaines précédentes
- Liste des activités par sport (course, foot, vélo, natation…)

**Santé**
- Hydratation : chaque verre envoyé depuis l'Action Button, total du jour contre un objectif de 2 L et les 7 derniers jours dans l'onglet Sport

**Pensées**
- Capture d'un rêve ou d'une note depuis l'Action Button, en dictant ou en tapant
- Journal filtrable

**Finance**
- **Synchro bancaire chaque matin** (Enable Banking, [docs/banque.md](banque.md)) : opérations et solde du compte courant, sans CSV ; consentement jusqu'au 8 mai 2027, rappel dans l'app 14 jours avant. Pas de doublon avec les imports CSV, opérations datées du jour d'achat, un commerçant déjà trié garde sa catégorie, un prêt n'est pas compté comme revenu
- Saisie de toute entrée ou sortie d'argent depuis le bouton + ou l'Action Button, avec « plus tard » pour trier ensuite
- Tri des dépenses : essentiel, social, superflu
- Fusion : un paiement Apple Pay ou une dépense saisie dans l'app et la même ligne bancaire (synchro ou relevé) ne comptent qu'une fois (même montant, débit dans les 5 jours) ; le libellé et la catégorie donnés dans l'app sont gardés
- Import des relevés Caisse d'Épargne (compte courant, Livret A), avec détection des virements entre mes comptes
- Import des historiques Bitstack et Revolut, positions calculées par plateforme et wallet ; plusieurs fichiers ajoutés un par un ou par glisser-déposer
- Patrimoine global avec répartition en anneau
- Évolution façon Revolut : une courbe du patrimoine total, ou une courbe par compte à sa vraie valeur (sans empilement), axe en euros, variation sur la période, un point par jour jusqu'à 1 an
- Une page par compte, logos des cryptos
- Page Dépenses : mois en cours comparé aux 3 précédents, barres par semaine, mois ou année
- Cours mis à jour chaque soir (Airbus, cryptos) et patrimoine enregistré jour par jour

## Règles pour les briques d'UI externes (bencho.dev, Smooth UI…)

- Vérifier la licence avant de reprendre du code : le repo est public. Sans licence claire, réécrire l'effet avec Motion en s'inspirant seulement du principe.
- Porter chaque bloc dans notre CSS (pas de Tailwind ni de nouvelle librairie de styles).
- Respecter le réglage « Réduire les animations » de l'iPhone.
- Deux ou trois effets utiles, pas plus : l'app reste sobre, façon iOS.

