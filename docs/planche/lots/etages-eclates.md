# Étages éclatés : prendre un étage et le déplacer (22 décembre 2026)

Demande du maître d'ouvrage : « Une fois éclaté, on doit pouvoir déplacer l'étage », avec un bouton « Vues » après
« Caméra » qui contient « Éclater l'axonométrie », et un bouton « Étages » gardé dans un premier temps.

- **Commande** : `eclater-axonometrie` complétée (même raccourci, Ctrl+Maj+Espace puis Maj+2) ; aucune commande ajoutée.
- **Calcul** : `packages/sandbox-planche-model/src/etages-eclates.ts`. Chaque étage emporte ses objets, les sols de ses
  locaux, ses libellés et ses cotes. Un ouvrage qui occupe plus de la moitié de la hauteur d'au moins deux étages déclarés suit
  son étage de rattachement, en voile ; il peut être mis à part ou masqué. Ce qui n'a pas d'étage reste en place et est
  compté. Une cote, un texte ou une réserve attachés à un objet le suivent toujours.
- **Affichage seulement** : le modèle reste identique octet pour octet. Une cote d'un étage garde la distance du modèle ;
  une cote entre deux étages est masquée et comptée. Une image exportée est annoncée éclatée ; scènes (série
  d'images comprise) et façades sont photographiées rassemblées.
- **Écart de départ** : la plus grande hauteur d'étage déclarée. Sans niveau, objet rattaché ou hauteur : « non évalué ».
- **Dans la vue** : tout outil qui dessine, modifie ou mesure est refusé avec sa raison ; Ctrl+Z et Ctrl+Y agissent sur
  l'historique de la vue ; « Rassembler » remet tout. Rien n'est enregistré dans la Planche ni dans les scènes.
  Entrer dans la vue ou en sortir ne recrée plus la vue 3D : axes, style et autres réglages d'affichage sont gardés
  (vaut aussi pour la consultation, qui passe par la même lecture seule).
- **Téléphone** : palette, loupe et barre d'actions s'effacent pendant la vue ; la colonne s'efface tant qu'un étage est pris.
- **Retirer « Étages » plus tard** : enlever le bouton `data-planche-etages` de `Planche.tsx` ; « Vues » n'en dépend pas.

Recette : `apps/web/e2e/planche-etages-eclates.mjs` (souris à 1280 px, doigt à 390 px).

Relecture de la PR 900 : la hauteur du mur témoin avait été passée de 5,80 m à 6 m pour que la recette réussisse. La donnée est
revenue à 5,80 m et c'est la règle « sur plusieurs étages » qui a été corrigée.

Limites connues : une baie d'un mur « à part » est dessinée à l'altitude de son mur d'origine ; le survol reste actif pendant
que l'on tire le curseur d'écart.
