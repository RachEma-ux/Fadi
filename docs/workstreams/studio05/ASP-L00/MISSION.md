# ASP-L00 — Référence de Studio 05

Responsable de branche : agent ASP-L00. Le superviseur intègre le lot. Le périmètre J0 porte sur le gel de la référence, les points de raccord au dépôt, les droits des sources et les preuves de recette. La matrice complète des 34 planches et leurs identifiants QA est maintenue dans l’annexe C du plan (table P01–P34), dans la [PR des références #787](https://github.com/RachEma-ux/Fadi/pull/787).

| Preuve à fournir | Contrôle de sortie |
| --- | --- |
| Traçabilité du plan, de l’index, du manifeste et du HTML | Empreintes SHA-256 et taille du binaire |
| Couverture QA-03 | Correspondance de toutes les planches avec le plan et les onglets |
| Référence visuelle pour L01 et L15 | Sept onglets aux six tailles, paramètres de capture et revue région par région |
| Périmètre technique | Présence des interfaces sur le SHA de départ et usages permis des ressources |
| Reprise reproductible | État Git et CI du SHA, commandes, résultats et preuves manquantes |

## Points de raccord constatés sur main à 8903e129

| Propriétaire | Chemin vérifié | Consommateur |
| --- | --- | --- |
| Console Studio | `apps/web/src/modules/studio/console/cartes.ts` | L01 ouvre le parcours autonome |
| Site | `packages/domain-model/src/site-projet.ts`, `apps/web/src/lib/sites/client.ts`, `apps/api/src/routes/sites.ts` | L02–L04 conservent l’identité et la révision du site |
| GeoData | `packages/geodata-model/src/reference-site.ts`, `apps/api/src/lib/geodata/registre-sources.ts` | L02–L03 exposent les contrats publics et la provenance par version |
| Calcul et 3D | `apps/web/src/lib/calcul/`, `apps/web/src/lib/moteur-3d/` | L06–L07 séparent résultat, méthode et représentation |
| Cartographie et présentation | `apps/web/src/modules/geodata/carte/`, `apps/web/src/modules/sandbox/planche/lecteur-presentation.tsx` | L06/L13 injectent des adaptateurs publics. Ces modules appartiennent à d’autres écrans. |

Le manifeste inventorie les images et polices dans le cadre de la revue visuelle. Une réutilisation en application exige les droits correspondants. Pour le fond généralisé, conserver la provenance Natural Earth/world-atlas 2.0.2 et les mentions de licence par version. Les permissions de consultation, calcul, stockage dérivé, partage, téléchargement et export se vérifient séparément (plan §9.4).
