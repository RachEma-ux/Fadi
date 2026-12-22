# Étages éclatés : prendre un étage et le déplacer (22 décembre 2026)

Demande du maître d'ouvrage : « Une fois éclaté, on doit pouvoir déplacer l'étage », avec un bouton « Vues » après
« Caméra » qui contient « Éclater l'axonométrie », et un bouton « Étages » gardé dans un premier temps.

- **Commande** : `eclater-axonometrie` complétée (même raccourci, Ctrl+Maj+Espace puis Maj+2) ; aucune commande ajoutée.
- **Calcul** : `packages/sandbox-planche-model/src/etages-eclates.ts`. Chaque étage emporte ses objets, les sols de ses
  locaux, ses libellés et ses cotes. Un ouvrage qui couvre au moins deux étages suit son étage de rattachement, en voile ;
  il peut être mis à part ou masqué. Ce qui n'a pas d'étage reste en place et est compté.
- **Affichage seulement** : le modèle reste identique octet pour octet. Une cote d'un étage garde la distance du modèle ;
  une cote entre deux étages est masquée et comptée. Une image exportée est annoncée éclatée ; scènes et façades sont
  photographiées rassemblées.
- **Écart de départ** : la plus grande hauteur d'étage déclarée. Sans niveau, objet rattaché ou hauteur : « non évalué ».
- **Dans la vue** : tout outil qui dessine, modifie ou mesure est refusé avec sa raison ; Ctrl+Z et Ctrl+Y agissent sur
  l'historique de la vue ; « Rassembler » remet tout. Rien n'est enregistré dans la Planche ni dans les scènes.
- **Téléphone** : palette, loupe et barre d'actions s'effacent pendant la vue ; la colonne s'efface tant qu'un étage est pris.
- **Retirer « Étages » plus tard** : enlever le bouton `data-planche-etages` de `Planche.tsx` ; « Vues » n'en dépend pas.

Recette : `apps/web/e2e/planche-etages-eclates.mjs` (souris à 1280 px, doigt à 390 px).
