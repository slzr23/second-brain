# Envoyer les séances de renfo sur Strava

À la fin d'une séance guidée (mobilité, renfo A, renfo B), l'app l'ajoute sur Strava avec ses séries, ses répétitions et ses charges. Elle ne fait qu'ajouter : elle ne lit rien par cette API. Les sorties, elles, arrivent par la routine du soir ([sante.md](sante.md), partie 3).

Environ 10 minutes, une seule fois.

## 1. Créer l'application Strava

Sur https://www.strava.com/settings/api :

- **Nom** : `Second cerveau` (le nom ne doit pas contenir « Strava »)
- **Catégorie** : au choix
- **Site web** : `https://slzr-4701d.web.app`
- **Domaine du rappel pour l'autorisation** : `slzr-4701d.web.app` (sans `https://`)

La page affiche ensuite un **ID client** (un nombre) et un **secret client**.

## 2. Donner ces deux valeurs aux fonctions

Dans `functions/.env.slzr-4701d` (jamais dans git), ajouter :

```
STRAVA_CLIENT_ID=<id client>
```

Puis le secret, à coller quand la commande le demande :

```bash
firebase functions:secrets:set STRAVA_CLIENT_SECRET
firebase deploy --only functions,hosting,firestore:rules
```

Tant que `STRAVA_CLIENT_ID` est absent, l'envoi est simplement désactivé et rien n'est demandé au déploiement.

## 3. Connecter

Dans l'app : Sport › Mon profil › **Connecter Strava**, puis accepter en laissant cochée la case qui permet d'ajouter des activités.

## Ce qui se passe à l'envoi

- La séance est d'abord enregistrée dans l'app. Si l'envoi échoue, elle y reste, avec un bouton **Réessayer** sur sa page.
- Chaque envoi porte l'identifiant de la séance : si Strava l'a déjà reçue, l'app retrouve l'activité au lieu d'en créer une deuxième.
- Une fois sur Strava, la séance est rangée sous son identifiant Strava : la routine du soir la reconnaît et ne la duplique pas.
- Les jetons sont dans `private/strava_{uid}`, une collection que les règles ne laissent lire à personne, même pas à l'app.

Pour tout couper : strava.com › Paramètres › Mes applications › Révoquer l'accès.
