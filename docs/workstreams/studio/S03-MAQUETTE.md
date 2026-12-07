# Série 20 · S03 · Maquette et contrat de recette

Maquette conforme au plan D1 validé dans #692. Surface résidente : les deux
rubriques existantes **Outils d’analyse** du projet Studio ; aucun changement
aux quatre domaines 01–04, aux cinq cartes 00–04, ni au Parcours.

```text
OUTILS D’ANALYSE · projet courant
▾ Analyse du Site de Projet
   Source : site de projet enregistré · site courant · révision 1 (si disponible)
   Limites et topographie     Non évaluée
   Contexte                  Non évaluée
   Contraintes               Non évaluée · source qualifiée indisponible
   Programme du projet       Source : Programmation · cas enregistré · révision 7
                             [Voir dans Analyse économique]
▾ Analyse Économique
   … Calculateur S02 et études de ce dossier conservés …
   Programme du projet       [source et statut identiques]
   Scénarios exploratoires   Hypothèses locales · ni enregistrées ni approuvées
   Scénario A [nom, usage, objectif, emprise m², devise, période, taux, flux]
   Scénario B [nom, usage, objectif, emprise m², devise, période, taux, flux]
   [Comparer]                [Voir les contraintes du site]
   Critère               A                    B                     Écart / source
   Emprise déclarée      300 m²               340 m²                Hypothèses
   Compatibilité du site  Non évaluée          Non évaluée          limite absente
   VAN                   10 MAD               20 MAD               +10 MAD
   TRI par période       10 %                 20 %                 +10 points
```

- **Navigation** : les deux actions développent la rubrique cible et portent
  le focus à son titre. Les champs sont groupés par scénario ; sur mobile on
  passe de A à B en colonne, et la grille de comparaison défile seule.
- **Lecture de projet** : aucune requête hors projet. Dans le projet autorisé
  lire uniquement Programme et le résumé natif du Site de projet ; masquer
  les données précédentes pendant la relecture ou le refus. Ne conserver
  aucune de ces nouvelles lectures dans le cache persistant. Cas appliqué, référence protégée et simple
  référentiel non stocké sont distingués. Une répartition enregistrée n’est
  pas un visa. Études actives : liens déjà fournis par Studio pour ce dossier.
- **Site** : noyer aucun manque dans une valeur par défaut. Cette branche
  Studio ne dispose pas d’une limite d’emprise qualifiée et révisionnée ;
  « Non évaluée » sans assimilation d’une surface de parcelle, d’un total
  programmatique ou d’une cible P.118 à une limite opposable. Le comparateur
  pur a un témoin synthétique (330 m²) et se ferme sur les critères non
  qualifiés ou de nature/unité différentes. Pas de raccord GeoData/G25.
- **Scénario** : entrées explicitement saisies, résultat invalidé à l’édition.
  Une case vide est absente ; 0 est une valeur. Convention S02 fixe : taux et
  flux par période, période 0 initiale, sans valeur de rechange. Pas d’écart
  chiffré avec scopes financiers non comparables (devise, période, horizon,
  taux d’actualisation) ou données absentes. Écart B moins A, pas de classement,
  de conversion, de persistance, de recommandation ni de décision K5.
- **Recette** : A/B MAD annuels à 0 %, [-100,110] et [-100,120] → VAN 10/20,
  TRI 10/20 %, écarts +10 MAD et +10 points ; devise, période, horizon, taux et
  flux vidé éprouvent les refus. Tester la navigation clavier, le mobile,
  l’absence de requête GeoData, le changement de projet et un refus
  d’accès au programme. Référence P.118 réservée à la vérification du statut,
  jamais utilisée comme donnée d’hypothèse. En console sans projet, S02 intact.
