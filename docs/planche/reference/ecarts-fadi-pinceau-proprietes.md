# Écarts Fadi — pinceau de propriétés (famille F16 BIM, lot 3)

Référence de l'outil « Pinceau de propriétés » de la famille F16 « BIM, attributs, données » (dossier
`analyses/familles/F16-BIM/` du projet : `Mission.md` mission M3, feuille de route, maquette `f16-lot-3-pinceau.png`,
validée sous la délégation du maître d'ouvrage le 30 novembre 2026, point 78). SketchUp n'a pas de pinceau de propriétés
IFC (l'idée vient de l'extension IFC-Manager) : l'outil est **déclaré** au catalogue avec le statut `fadi`. Aucune
valeur n'est fournie par Fadi : seul ce que porte l'objet modèle est recopié.

## § 1 — Outil

- **Raccourci** : Ctrl+Maj+Espace, Maj+I, Maj+C (porte Échanges ; C est « Classer l'objet ») ; icône pinceau ; barre de
  l'outil dans la vue, sans panneau.
- **Déroulé** : premier clic sur un objet (groupe ou composant de la racine) : il devient le modèle (sélectionné), la barre
  dit sa classe, son type et ses jeux ; chaque clic suivant peint l'objet visé en un pas d'annulation ; Maj+clic prend un
  nouveau modèle ; Échap relâche le modèle, puis termine.
- **Cases** (barre de l'outil) : « Classe IFC et type » et « Jeux de propriétés » cochées, « Balise » décochée. Le code de
  classification s'ajoutera au lot 4.
- **Classe et type** : posés sur la définition visée, comme au choix à la main (liste fermée du lot 1).
- **Jeux** : posés sur la définition visée ; un jeu du même nom est remplacé, les autres jeux de l'objet visé restent. Sur un
  composant, toutes ses occurrences changent.
- **Refus motivés** (rien ne change) : objet visé à classe fixe (mur, dalle, toiture, escalier, objet importé) d'une autre
  classe que le modèle, case « Classe IFC et type » cochée ; classe du modèle posée par son outil (hors liste fermée) ;
  objet visé du même composant que le modèle ; aucune case cochée ; clic hors d'un objet.
