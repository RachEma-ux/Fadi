# GDE-d · L11 — Export GLB de l’axonométrie

| Point | Périmètre |
|---|---|
| Mandat | GDE-11, étape 8.9, taille M+. Export de la révision enregistrée selon sa pose axonométrique ou éclatée. |
| Branche | `codex/gde-d-l11`, sur la pile linéaire après L09-R4 `76259f07`. |
| Dépendances | L02 pour les surfaces et leurs preuves, L05 pour le ticket et la remise, L06-R4 et L07 pour les maillages et la pose, F15.4b pour le conteneur GLB. |
| Migration | `0080_geodata_exports_glb.sql` après 0079, sur la table de tickets existante. |
| Échéance | 21 décembre, 7 h 30 Zurich. |

Le résolveur reprend le WKB planimétrique conservé dans le résultat L02, après contrôle de l’empreinte, de la composition, de la zone et des versions publiées par la réouverture. Les surfaces sont triangulées dans le repère LAEA déjà attesté. Les axes E, N, Z et la transformation sont conservés dans les métadonnées GLB. L’espacement translate les nœuds de calque selon leur rang déclaré. L’altitude des surfaces planimétriques est portée comme non évaluée. Une surface absente ou une preuve incompatible bloque la restitution avec un motif. [Visa du raccord](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7901286216)

La demande transmet la révision et l’espacement au ticket L05. La colonne `espacement_m` conserve une distance finie, y compris zéro pour la pose rassemblée. La remise vérifie l’auteur, l’expiration, les droits et l’empreinte du binaire régénéré. Le porteur du reçu reçoit les attributions validées. Les anciens formats conservent leur comportement et la restriction d’export liée à la mise en page. [Visa du ticket](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7899578843)

Le diagramme charge la géométrie sur demande depuis Études. La barre et le menu par familles utilisent la commande « Exporter en GLB », avec l’icône Tabler `file-3d` et la séquence Ctrl+Maj+Espace, Maj+I, G. Le dialogue d’export réutilise le verdict et la remise existants. [Maquette FR et EN](GDE-d-L11-maquette.md)

## Périmètre des fichiers

- Dans `packages/geodata-model/src`, l’adaptateur d’axonométrie et le calcul des décalages sont partagés entre le Web et l’API. `packages/sandbox-planche-model/src/echanges-gltf.ts` expose le packer F15 existant.
- Dans `apps/api/src/lib/geodata`, `lecture-axonometrie.ts` relit les maillages qualifiés et `glb-diagramme.ts` les encode. Les routes de réouverture, de consultation et d’export portent le raccord. Les témoins DB-3 vérifient l’absence de géométrie, le GLB d’un résultat L02 attesté, la pose et le refus après retrait.
- Dans `apps/web/src/modules/geodata`, client, registre, panneau d’export, aperçu et entrée Études portent le parcours. `DiagrammeEtude.tsx` est repris sur L09-R4 et `en.json` est isolé dans un fragment.
- `apps/web/e2e/gde-glb.mjs` contrôle le ticket, le téléchargement puis le retrait entre verdict et remise, en FR 1 280 et EN 390. Les recettes L06, L07 et L05 couvrent le socle. Les contrôles attendus sont le build Web et API, le typecheck, les tests, le rapprochement avec main et DB-3.
