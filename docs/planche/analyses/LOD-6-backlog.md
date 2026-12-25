# LOD-6 · Backlog

[Visa du périmètre autonome](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7873224673) · [Base et découpage actualisés](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7873244091).

| Lot suivant | Dépendance | Critère de sortie |
|---|---|---|
| Témoin P.118 | LOD-2 produit intégré ; accès autorisé au document et à ses références P2 | Rejouer la sélection, l'édition et la relecture sur les identités réellement exposées. Aucun résultat P.118 déduit du témoin synthétique. |
| Lien BCF | LOD-5 produit intégré ; vues et révisions qualifiées | Sujet rattaché au noyau par le GlobalId de son `IfcElementAssembly`, relu sur la même révision seulement (`bcf.test.ts`) ; écriture refusée au lecteur, relecture permise (`atelier-commands.test.ts`). Aucun workflow BCF ajouté. |
| Trémie de la dalle d’arrivée | Décision métier distincte | Définir et tester le rôle de la dalle de borne haute, qui n’est pas un niveau traversé selon D-142. |
| Remappage lors des copies | Fait le 21.12.2026 pour `transformer.copier` | Remapper explicitement chaque référence, sinon conserver l’absence de noyau dans la copie ; aucun lien vers la source par défaut. Témoin : `noyaux-ascenseur.test.ts`. Presse-papiers et duplication de niveau inchangés (gaine sans niveau haut au collage). |
| Raccourci d’Atelier | Accord distinct du coordinateur | Pas de nouvelle liaison globale ni de Ctrl+Alt ; `Maj+N` reste réservé à Secteur. La commande du lot autonome est dans l’inspecteur. |
| Acceptation du lot autonome | Intégration Claude dans la PR LOD-6 empilée derrière les remises LOD‑0 à LOD‑4 | Exécuter CI et recette Atelier intégrée sur le SHA reçu par le fil ; vérifier le déploiement séparément, sans le déduire des tests locaux. |

L’équipement, ses dimensions et sa conformité restent non évalués. P.118 n’est pas implémenté dans ce lot ; le lien BCF l’a été ensuite (tableau ci-dessus).
