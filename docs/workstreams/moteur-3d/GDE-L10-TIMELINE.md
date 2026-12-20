# GDE-L10 · Timeline et narration

Mis à jour : 2026-12-20 (UTC).

## Découpage

Le lot L10 du plan GDE est découpé en deux, sur décision du coordinateur du 20.12.2026. L06 (axonométrie) et L07 (éclaté) manquent encore sur `main` et sur la branche GDE, et le plan les demande avant L10.

- **L10a, livré ici :** modèle pur dans `packages/geodata-model`, avec ses tests, sur la base `e56eae57`, où se trouve le contrat L01. Pas de migration, pas d'interface, contrat L01 inchangé.
- **L10b, après GDE-d (L06 et L07) :**
  - branchement au lecteur C2 déjà porté (A6), sans nouveau lecteur ;
  - caméra et éclatement par étape ;
  - clavier et tactile ;
  - recette `gde-timeline.mjs`.

## L10a · contenu

`packages/geodata-model/src/timeline-diagramme.ts` est exporté par `index.ts`. Il n'importe que les types du contrat L01.

- **Lecture :**
  - `lireTimeline(definition)` lit `presentation.timeline` telle que L01 la valide.
  - Une timeline absente ou vide donne l'état `absente`, et jamais une timeline de zéro étape jouée.
- **Chapitres :**
  - `chapitresTimeline` donne un chapitre par étape, **désigné par l'id de l'étape**. Aucun titre n'est inventé.
  - Chaque chapitre reçoit une part égale de la progression narrative 0 → 1, et porte son `instantMs`.
- **Temps narratif ≠ temps physique :**
  - `etatTimeline(t, progression)` borne la progression.
  - Il donne le chapitre actif, la fraction parcourue dans ce chapitre et les couches de l'étape.
  - Il donne aussi l'instant physique, interpolé entre deux étapes pour l'affichage seulement.
  - Un écart de 1 s ou de 60 s entre deux instants dure le même temps narratif.
- **Accès direct et retour arrière :**
  - `progressionDuChapitre(t, id)` renvoie `null` pour un id inconnu.
  - `chapitreVoisin(t, p, "suivant" | "precedent")` : « précédent » revient d'abord au début du chapitre courant, puis au chapitre d'avant.
- **Lecture animée :**
  - `avancerTimeline(courante, cible, dtMs, { dureeMs, mouvementReduit })` fait un pas déterministe, borné, qui ne dépasse jamais la cible.
  - En mouvement réduit, la lecture saute directement à la cible.
  - `dureeMs` est un réglage du lecteur, pas une donnée du diagramme.
- **État de rendu :** `etatRenduA(etat, t, p)` renvoie un nouvel `EtatRenduDiagramme` dont seul `instantMs` change. Il vaut `null` sans timeline.
- **Aucun calcul :** aucune requête et aucun calcul SIG ; la définition n'est jamais modifiée.

## T06 · preuves du modèle

`timeline-diagramme.test.ts` contient 15 tests :

- timeline rejouée à l'identique, en mouvement normal et en mouvement réduit ;
- aller-retour avec des états identiques ;
- retour arrière et accès direct ;
- bornes ;
- étape unique ;
- timeline absente ;
- mouvement réduit sans pas intermédiaires ;
- **aucune requête pendant l'animation :** `fetch` est remplacé par un compteur qui lève une erreur, et il reste à 0 ;
- définition gelée en profondeur, avec un JSON et une empreinte `entreesCanoniquesDiagramme` identiques avant et après.

La partie interface de T06 (clavier, tactile, recette Chromium) revient à L10b.

## À ajouter au contrat avec G2 avant L10b

Le contrat L01 ne porte aujourd'hui, pour une étape, que `id`, `instantMs` et `couches`. L10b aura besoin des champs suivants, et **le coordinateur tranchera** leur forme :

1. **Titre de chapitre :** un libellé lisible par étape. Sans lui, le chapitre reste désigné par son id.
2. **Caméra par étape :** cadrage propre à chaque chapitre, par exemple une `Camera` de composition. Sans elle, la caméra reste celle de l'état de rendu.
3. **Espacement d'éclaté par étape :** lié à L07. Sans lui, l'espacement reste `presentation.espacementM`.

Aucun de ces champs n'est ajouté par L10a.
