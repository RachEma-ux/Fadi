# Décisions et ADR — continuité Fadi

Ce répertoire hébergera les **ADR transversales futures** quand une décision d'architecture ne dispose pas déjà d'un journal métier canonique.

- [Modèle d'ADR](../templates/ADR.md).
- Décisions Atelier existantes : [`docs/atelier/decisions.md`](../../atelier/decisions.md) — **ne pas les réécrire, renuméroter ou dupliquer**.
- Décisions Planche et cahiers : [`docs/planche/`](../../planche/README.md), avec le suivi de lots déjà présent.
- [ADR-STUDIO-NAV-01](ADR-STUDIO-NAV-01.md) — navigation de Studio (acceptée) ; [ADR-STUDIO-PILOTE-01](ADR-STUDIO-PILOTE-01.md) — délégation totale et arbitrages du pilote Studio (RESP, DEC-01 à 18) ; [ADR-STUDIO-CONSOLE-01](ADR-STUDIO-CONSOLE-01.md) — Console : outils des quatre domaines sans projet.
- [ADR-GEODATA-01](ADR-GEODATA-01.md) — GeoData autonome des projets ; décision de périmètre, sans implémentation.
- [ADR-GEODATA-02](ADR-GEODATA-02.md) — Délégation totale et décisions de réalisation de GeoData V1 (D-GD-01 à D-GD-10).
- [ADR-GDE-01](ADR-GDE-01.md) — GDE-L01 : définition de diagramme géospatial (`geospatial-diagram/1`) et réouverture GDE-10 ; le serveur juge seul de la restitution et de l'export.
- [ADR-BD-01](ADR-BD-01.md) — Isolation entre projets par contrôle applicatif, sans RLS pour l'instant (D-BD-5, acceptée).
- [ADR-MOTEUR3D-01](ADR-MOTEUR3D-01.md) — noyau 3D commun à l’Atelier, Studio et Planche (acceptée).
- [ADR-MOTEUR3D-02](ADR-MOTEUR3D-02.md) — étape 6 du noyau 3D : porter le lecteur de présentation C2 sur le lecteur générique, adaptateur Planche (acceptée).
- [ADR-COMPUTE-01](ADR-COMPUTE-01.md) — contrat commun des calculs, plans navigateur / serveur et dossier neutre `lib/calcul` (Compute Engine, CE-01, acceptée).
- Architecture actuelle documentée : [`docs/architecture.md`](../../architecture.md).

Une ADR comporte un numéro local non réutilisé, un état `Proposé` / `Accepté` / `Remplacé`, la date, les options et preuves, la justification, les conséquences et l'accord décisionnaire. Une nouvelle décision qui contredit une ancienne doit expliciter ce qu'elle remplace.

**Aucune nouvelle décision d'architecture pour la WebApp Fadi n'a été prise par la création du présent cadre de continuité.** Les priorités architecturales restent à définir avec le responsable.
