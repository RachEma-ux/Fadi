# 3D Engine et Compute Engine — complément d'intégration Geospatial Diagram Engine

Date : 4 décembre 2026. Statut : complément de conception pour revue ; issue [#682](https://github.com/RachEma-ux/Fadi/issues/682). Baseline : `main@a3504a08`. Ce document opérationnel prolonge la vision des deux moteurs (V3 consultée hors dépôt) ; il ne remplace ni l'ADR acceptée ni les documents complets de conception.

## 3D Engine — ajout fonctionnel

Rattacher le [Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) à l'extension 8 « Diagrammes d'analyse interactifs » : profils technique et analytique, projection orthographique et plans, calques sémantiques représentés par groupes génériques, masques graphiques, éclatés, stacking, styles, symboles, picking, annotations, captures, progression de présentation C2. Le noyau dans `apps/web/src/lib/moteur-3d/` ne dépend que de Three et de types neutres ; ne connaît pas GeoData ni Studio, ni les routes/API. L'adaptateur hôte résout identifiants et données. Préserver MapLibre, le rendu incrémental Studio, les interfaces existantes, les mesures P.118 et le chargement différé.

Les étapes 1–6 de [ADR-MOTEUR3D-01](../../continuity/decisions/ADR-MOTEUR3D-01.md) restent protégées et dans leur ordre. Étape 6 : la vision V3 propose de porter le lecteur C2 déjà livré, sous réserve de décision complémentaire ; ne pas créer un lecteur concurrent. Étape 7 fournit le référentiel SIG/local et les données de scène ; étape 8 s'appuie sur 5 et 7 ainsi que les résultats qualifiés. Les gabarits et exports vectoriels 2D peuvent avancer sans attendre 7–8, sans importer Three ni créer un nouveau moteur. Étapes 9–14 inchangées dans la trajectoire stratégique. 

## Compute Engine — ajout fonctionnel

Les opérations du diagramme utilisent les services de calcul existants, orchestrés selon le coût et la durée. 
| Lot CE | Contribution |
|---|---|
| CE-00 | Audit de code, caractérisation des calculs, cache, stockage, ordonnanceur, jobs, inventaire C01–C31 à actualiser |
| CE-01 | Contrats neutres de tâche/résultat, définition de diagramme et frontières ; proposition ADR à valider |
| CE-02 | Réemploi des primitives ordonnanceur/Workers Studio ; pas d'exécution universelle imposée |
| CE-03 | Pilote local prévu, préserver son périmètre et mesurer les interactions |
| CE-04 | Noyaux spécialisés et préparation des maillages, exact/maillé distincts |
| CE-05 | Traitements lourds/durables avec PostGIS et files spécialisées GeoData qualifiées |
| CE-06 | Artefacts, révisions, clés de cache, droits, invalidation et rétention |
| CE-07 | Pilote P.118, mesures et traçabilité du diagramme |
| CE-08 | Réutilisation progressive dans les hôtes après qualification |

Ne pas confondre données source, résultat de calcul, cache de session, artefact durable et ressources GPU. Le Compute Engine n'est pas un second moteur géométrique ; conserver PostGIS, WASM et fonctions pures qualifiées. Une requête de calcul contient méthode/version, paramètres canoniques, références et révisions, CRS/unité, portée de droits, priorité, annulation et statut ; résultat validé avant consommation. Ne pas recalculer sur une simple modification de couleur ou de caméra. Ne pas introduire Redis, base, file, stockage ou exécuteur supplémentaire par défaut.

## Synchronisation des deux moteurs

GeoData possède et qualifie les sources, Studio construit l'étude métier, Atelier/Planche le modèle, Parcours le Portfolio. Les deux moteurs partagent des contrats et non des dépendances métier inverses. Réutiliser les acquis F14 (scènes), F17 (soleil NOAA et exports), F23 (assistants), C2 P/D (présentation et documentation), C3 (terrain). CE-00 et 8.0 avancent immédiatement ; 8.1 dépend du contrat CE-01 pour les opérations concernées. Les sous-lots 8.2–8.3 indépendants peuvent avancer après validation de leurs contrats ; 8.4–8.5 nécessitent le noyau partagé, les repères et le SIG ; 8.8 réutilise C2 porté ; 8.10 s'intègre aux cartes Studio existantes ou prévues. Voir la [spécification complète](GEOSPATIAL-DIAGRAM-ENGINE.md) pour les exigences et critères.

Le [banc de robustesse du lot 16](lot-16/README.md) sépare ordonnanceur, rendu, durée GPU et mémoire. Les mesures Node et les contrôles sur doubles ne remplacent pas la preuve Chromium, les modes graphiques effectifs ou un téléphone physique. Aucun budget n’est arrêté à partir de ce seul relevé.

## Gouvernance et référence

Priorité fonctionnelle demandée le 4 décembre. Les extensions et décisions de frontière restent à documenter et à faire valider selon AGENTS.md/ADR. Pas de modification du périmètre des PR 2–5. Le mandat de réalisation est dans [CODEX-MISSION-GEOSPATIAL-DIAGRAM.md](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md). Actualiser les concepts complets et leurs paires MD/DOCX si leur publication officielle est autorisée ; conserver les versions antérieures. 

## Incrément 2D des zones GeoData

Le premier adaptateur 2D consomme ZoneRecue de GeoData. Le modèle pur valide le GeoJSON et prépare les chemins en projection Mercator pour affichage. Les mesures restent celles de PostGIS. Le lecteur 3D et les Workers ne sont pas sollicités. Voir [l’audit 8.0](AUDIT-8-0.md).

La barre graphique réutilise le rayon terrestre du module de mesures indicatives. Les aires ellipsoïdales de l’analyse restent du ressort de PostGIS.

La recette P.118 utilise les bornes WGS 84 livrées avec la source et reprend sa notice de précision. Le premier plan natif fonctionne sans WebGL sur écran mobile.

### Proposition CE-01 à arbitrer pour le prochain lot

Le [contrat de référence du pilote et ses frontières](CE-01-CONTRAT-PILOTE.md) qualifient les lots 01–02 : la résolution par versions est exercée sans introduire d’exécuteur, de stockage ou de nouveau moteur. La décision d’historique demeure distincte.

| Entrée | Identité à conserver | Vérification à la résolution |
|---|---|---|
| Zone | id et révision, repère, ordre des axes, unité | L’API des zones actives de l’espace personnel fournit la révision courante. Si elle diffère, signaler la révision indisponible. |
| Composition | id et révision de la carte | Résoudre geodata-composition/1 et vérifier la disponibilité de chaque version de couche. Un changement local de style reste une modification du brouillon. |
| Analyse de superficie | id du résultat, zoneId/zoneRevision, coucheId/versionId, méthode/version | Reprendre l’entrée géométrique figée et les valeurs issues de PostGIS. Présenter les motifs de recalcul existants. |
| Rendu | références résolues, ordre et visibilité autorisés | Les chemins projetés, la caméra et la barre d’échelle sont temporaires. Leur modification laisse les valeurs de l’analyse intactes. |
| Export | composition et versions résolues, format et usage demandés | Le serveur vérifie accès, licences et attributions à la génération. La définition sauvegardée ne peut accorder de droit. |

Décision à prendre pour GDE-10 : conserver une référence de révision et refuser une réouverture périmée, ou archiver les entrées nécessaires à la relecture historique. La route actuelle renvoie la zone active ; la géométrie figée de l’analyse existe uniquement pour son propre résultat. Une table d’historique ou un nouvel exécuteur requiert une décision distincte. Le contrat de contour utilisé dans le démonstrateur ne crée aucun de ces services.
