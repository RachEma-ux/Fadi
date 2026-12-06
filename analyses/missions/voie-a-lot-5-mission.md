# Voie A, lot A5 — Étape 5 : lecteur générique extrait de `scene3d.ts`

Fiche de lot (plan exhaustif d'implémentation V1, §2 ; ADR-MOTEUR3D-01, point 5.5). Fil Claude « Reprendre la voie A du
moteur 3D », 6 décembre 2026. Lot L, découpé en trois sous-lots pour garder chaque pas vérifiable par les mesures.

| Rubrique | Contenu |
|---|---|
| Responsable | Fil Claude « Reprendre la voie A du moteur 3D » |
| Fichiers | `apps/web/src/lib/moteur-3d/lots.ts`, puis `lecteur.ts` (nouveaux, avec tests) ; `modules/atelier/nouveau/vue3d/scene3d.ts` |
| Dépendances bloquantes | A4 |
| Livrables (faits le 6.12) | A5a lots groupés ; A5b caméras perspective et parallèle, orbite, cadrage, point de vue lu et rejoué, projection à l'écran ; A5c rendu à la demande, capture PNG, `Scene3D` compose le lecteur |
| Charge | L (4 unités) |
| Preuves | Tests du noyau ; `window.fadiMesures3D` identique (62 lectures dans 5 recettes) ; P.118 : appels de dessin et triangles identiques avant / après chaque sous-lot (A5a : 308 et 69 128) |
| Risques | Cœur de la 3D de l'Atelier ; three.js hors du paquet principal |
| Restent dans l'Atelier (ADR-01, point 6) | Calcul des maillages et cache, coupes et chapeaux, éclatés, visite, manipulateur, références externes, Planches posées, ombres, instrumentation |
| Hors périmètre | Besoins C2 (ADR-MOTEUR3D-02 : adaptateur Planche) ; `Planche.tsx` |
