# Accueil du matin : agenda et tâches

La page d'ouverture de l'app (onglet « Accueil ») réunit quatre choses :

- **Ce matin** : la mobilité du matin (un toucher lance la séance guidée) et « Noter mon rêve » (ouvre le formulaire de rêve). La question du rêve disparaît à midi, ou avec « Pas de rêve ».
- **Programme** : les événements du jour de ton agenda Google, plus la séance du plan d'entraînement si elle n'est pas déjà dans l'agenda.
- **Tâches** : une liste à cocher dans l'app. Les tâches non faites restent d'un jour à l'autre, celles cochées disparaissent le lendemain.
- Une ligne d'alerte seulement s'il y a un découvert à venir ou un paiement en double.

## Relier l'agenda (une fois)

1. Google Agenda sur ordinateur, Paramètres, ton agenda, section « Intégrer l'agenda ».
2. Copie « Adresse secrète au format iCal » (elle finit par `.ics`).
3. Dans l'app, onglet Accueil, roue crantée à côté de « Programme », colle l'adresse, « Relier ».

L'adresse donne un accès en lecture à tout l'agenda : elle est gardée dans `private/agenda_<uid>` (illisible depuis l'app, comme les jetons Strava) et seules les fonctions `agendaLink`, `agendaToday` et `agendaUnlink` la lisent. Seules les adresses `https://calendar.google.com/….ics` sont acceptées. Si l'adresse fuite, « Réinitialiser » dans Google Agenda la révoque.

## Déployer

```
git pull
firebase deploy --only hosting,functions,firestore:rules
```

Les événements récurrents, les exceptions, les occurrences déplacées et le passage à l'heure d'été sont gérés par `functions/src/agenda/events.ts` (testé dans `functions/test/agenda.test.ts`).
