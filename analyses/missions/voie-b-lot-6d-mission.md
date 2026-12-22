# Voie B · B6d / CE-06 · Restauration terrain et cache distant

Suite de B6 sur la branche de travail locale `codex/voie-b-lot-6d`, à partir de la tête B6a/B6b intégrée `889397d3`. Le travail porte sur le volume terrain actuel et sur la durée de rétention des exports. Le patch est dû à 06 h 30 Zurich. La coordination du fichier `exports.ts` précède son édition. [Plan B6](./voie-b-lot-6-mission.md) · [Décisions B6d](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805) · [Mandat](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879699067) · [Intégration du socle](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879711334)

## Périmètre et preuves

| Surface | Travail | Preuve attendue |
| --- | --- | --- |
| Export et restauration opérationnelle | Capturer une référence PostgreSQL et les octets correspondant à sa génération validée. Restaurer sur une base et un volume terrain neufs détenus par le banc jetable. Le manifeste privé conserve version, identité du demandeur, génération, clé, échéance, taille et SHA-256. | Les métadonnées restaurées retrouvent les octets exacts. Un fichier absent ou altéré est détecté par comparaison au manifeste. Les résultats indiquent le point de reprise et le SHA. |
| Droits d’un export restauré | Étendre la suite DB-3 existante `geodata-terrain-services.test.ts` en utilisant son rôle attesté et des volumes temporaires. Restaurer la référence et le fichier à partir de leur copie. | Le demandeur retrouve les métadonnées et les octets, le tiers reçoit 404, l’export expiré 410 et la source retirée est refusée. Les suites DB-3 tournent en CI. |
| Cache distant | Ajouter au test pur `distant.test.ts` l’origine à plages synthétique et la reconstitution d’un cache vidé à partir des métadonnées épinglées. | À identité de source égale, mêmes octets et mêmes valeurs. Une modification de l’origine est détectée pour la version épinglée. Une nouvelle version reste indépendante même après sa mise en cache. |
| Durée d’un export | Rendre la durée configurable par environnement. Le défaut est de 24 h à compter de la fabrication terminée, comme aujourd’hui. Le SQL lie les valeurs et la date est persistée à la publication sous jeton. | Vérifier défaut, valeur configurée, validation du réglage et maintien de l’échéance enregistrée. Un export déjà publié garde sa date. Les réponses utilisent la durée du contrat qui s’applique. |

Le bail, la génération et les réponses de restitution réutilisent les contrats B5 et GeoData en place. La preuve d’intégrité de la restauration appartient au témoin qui compare les fichiers. Ce scénario vise la restauration du volume actuel. La fiche B6e demeure le document de décision du support. [B5, #753](https://github.com/RachEma-ux/Fadi/pull/753) · [Restitution terrain](../../apps/api/src/routes/geodata/terrain.ts) · [Rapport B6e](../../docs/workstreams/moteur-3d/ce-06/B6E-ARTEFACTS-OBJET.md)

## Reprise sur `bf7e4ca3` (21.12.2026)

`GEODATA_TERRAIN_EXPORT_DUREE_HEURES` est validée au démarrage du travailleur des exports. Seule son absence donne 24 h. Une configuration invalide arrête le démarrage. La date calculée lors du passage à `pret` est conservée en base et exposée par `expireLe`. Le test pur vérifie le paramètre SQL du défaut et d’une surcharge.

Les suites DB-3 existantes couvrent la réconciliation d’un volume après redémarrage avec export prêt, baux actif et expiré, et répertoire orphelin. Le témoin du fond mondial redémarre le service sur des blocs existants, puis relit la même version avec une origine simulée indisponible. Le témoin Dexie vérifie la portée de la transaction d’oubli et l’effacement du brouillon Planche du seul projet visé. Ces scénarios complètent les témoins historiques ci-dessus. [Visa de reprise](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7901040432)

## Cycle de validation

Rejouer les tests purs du cache, de la préparation des exports et du stockage terrain. Exercer le témoin opérationnel sur PostgreSQL et volume jetables au moyen de données synthétiques. Pour la route sur base attestée, consigner l’attente du job DB-3. Vérifier build, typecheck, tests locaux, continuité et fusion d’essai avec main. Documenter le SHA, les cibles et les cas effectivement joués.

### Témoin d’exploitation

Depuis le même commit que celui du profil, créer un profil local neuf avec `scripts/validation/studio-v1-profile.py` puis exécuter `node --import tsx scripts/validation/b6d-restauration-export.ts /chemin/prive/manifest.json`. Le profil requiert Docker local, PostGIS 16-3.4 et les commandes GDAL utilisées par le traitement terrain. Le témoin s’exécute sans HTTP avec un jeu GeoTIFF synthétique. Il restaure le dump dans une seconde base du conteneur jetable et la copie des fichiers dans un répertoire distinct.

Le compte rendu indique la taille, le SHA-256 et le délai mesuré entre fabrication et échéance. Il vérifie ensuite un fichier absent, un fichier de même taille altéré, puis la purge de l’export expiré. Le témoin supprime sa base cible et ses copies. Le profil source et son volume restent à retirer après l’exercice. Les droits HTTP sont exercés par la suite terrain DB-3 de la CI.
