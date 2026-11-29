# Fadi — Index des décisions

Les décisions vivent dans le dépôt. Ce fichier dit **où** les trouver et rappelle les plus structurantes.
Ne pas les recopier ni les renuméroter : en cas de doute, le dépôt fait foi.

## Où sont les décisions

| Registre | Emplacement dans le dépôt | Contenu |
|---|---|---|
| Décisions D-001 à D-224 | `docs/atelier/decisions.md` | Décisions métier et produit (Atelier, Planche, interface…) |
| ADR | `docs/continuity/decisions/` | ADR-GEODATA-01 et 02, ADR-STUDIO-CONSOLE-01, ADR-STUDIO-NAV-01, ADR-STUDIO-PILOTE-01 |
| Décisions par chantier | `docs/workstreams/<chantier>/DECISIONS.md` | axes (AX-D), collaboration-rules (CR-D, CR-R), communication (COM-D), organisations-participation (OP), real-time-collaboration (RT-D), geodata/terrain |
| Pratiques GitHub | ADR-GIT-10 à 15 (fichiers du projet, `PRATIQUES-GITHUB.md`) | File de fusion, délégation, gel, intermittents |

## Décisions structurantes à garder en tête

| Réf. | Date | Décision |
|---|---|---|
| D-163 | 07.10.2026 | Interface bilingue français / anglais, le français reste la langue source |
| D-202 | 10.10.2026 | Règle d'or de la Planche : icône propre, barre d'outils, raccourci pour chaque outil |
| ADR-STUDIO-CONSOLE-01 | 20.10.2026 | Console du Studio, outils sans projet, Sandbox copie indépendante de la Planche |
| UM D-1 à D-7 | 23.10.2026 | Comptes : SMTP Infomaniak provisoire, accès support admin accordé par le propriétaire (≤ 72 h, journalisé), suppression avec 30 jours de grâce, mots de passe 12 caractères et TOTP admin, schémas `public` / `auth` / `admin` et rôles à moindre privilège |
| Consigne | 23.10.2026 | Pendant le développement, tout se déploie sur la préprod ; la production attend l'accord explicite de Roch |
| COM-D1 à D14 | 24.10.2026 | Décisions du module Communication, acceptées |
| CR-D1 à D10 | 24.10.2026 | Règles communes de collaboration, répondues (CR-R1, CR-R2) |
| RT-D1 à D8 | 25.10.2026 | Temps réel : Studio seul, canal propre ; lots RTC-1 à RTC-5 acceptés |
| OP-5 | 25.10.2026 | Organisations et revue externe acceptées par Roch |
| D-GD-29 | 26.10.2026 | Interface et base de données toujours distinctes |
| HCP | 26.10.2026 | Données HCP réutilisables sous CC BY 4.0 (fichiers seulement, pas d'aspiration de la plateforme RGPH) — à consigner en ADR si ce n'est pas fait |
| Consigne GeoData | 27.11.2026 17 h 29 | Aucune fusion des améliorations GeoData avant le déploiement complet |
| ADR-GIT-11 | 28.11.2026 4 h 06 | « Fusionne moi tout ça d'abord » : la PR suivante n'attend plus la CI de main de la précédente |
| ADR-GIT-10 | 28.11.2026 2 h 26 | Délégation des validations au coordinateur, sauf production, réinstallation serveur et choix produit |
| Capitalisation GitHub | 28.11.2026 13 h 07 à 14 h 55 | Un fichier central `Claude HQ/Skills/github-skill.md`, du nom du skill du compte, pour TOUS les projets : directement les instructions (règle pure + renvoi [Projet E-NN]), puis Ordre des tâches, Description, Consolidation, Contrôle final, Détail des cas ; ni version ni historique ; aucun projet privilégié. Chaque projet tient `00-Pilotage/GithubExpSkill.md` ; consolidation chaque semaine, contradiction soumise à Roch avec les deux cas |
| GeoData barre | 28.11.2026 20 h 34 | Colonne complète de la barre latérale GeoData remise (maquette v2, PR #548) ; Plan et Satellite rangés dans la liste Fonds et calques ; décisions D3/D4 du lot P5 GeoData annulées |
| Extensions : conformité | 28.11.2026 21 h 43 | Audit contre la proposition du 25.11 (`analyses/conformite-extensions/rapport-conformite-proposition.md`). A) Les 15 paquets d'extension du dépôt sont déposés automatiquement au déploiement : plus rien à importer par l'administrateur. B) L'administration n'accepte que les paquets dont l'empreinte vient du dépôt (pas de code tiers) |
| Extensions : petits écarts | 28.11.2026 21 h 48 | Validés : 1 chargement à la demande du code des 6 extensions livrées ; 2 Maj+S active l'extension d'un clic et couvre les extensions ajoutées ; 3 DXF dans ☰ Importer / Exporter ; 4 page Extensions : bascule immédiate, « Activer / Désactiver » ; 5 angle du nord dans le panneau Ombres (maquettes d'abord pour 2 à 5). 6 Pas d'épingle de localisation : le point de base en tient lieu (écart assumé). 7 Vérification serveur des opérations et 8 catalogue d'éléments en base : à faire dès que possible |
| Extensions : écarts 7 et 8 | 29.11.2026 4 h 51 | « Ok » de Roch à la liste consolidée. 7 : option A, les Planches du compte sont enregistrées sur le serveur (privées, copie locale gardée, enregistrements versionnés, relecture serveur avec les règles du navigateur). 8 : maquettes de la bibliothèque d'éléments validées telles quelles (panneau Maj+B, L ; « Poser » remplit l'outil Mur ou Baie, élément nommé dans la barre ; import CSV sourcé jugé avant l'ajout dans Extensions › Administration ; table livrée vide) |

## Décisions en attente de Roch (relevées dans le dépôt)
- **Méthode de gestion de projet** : proposition du 28.11.2026 (Kanban avec limite de 3 lots en cours, un seul fil dans la file de fusion, acceptation humaine lot par lot) — voir `00-Pilotage/METHODE.md`.
- Bases de données : BD-7 à BD-9 attendent le maître d'ouvrage (`docs/workstreams/bases-de-donnees/`).
- Architecture WebApp : périmètre « à définir ».
- Purge DrawAll : arbitrage en cours (Issue #147).
- Garde-fous d'architecture : activation du ruleset de `main` (connexion administrateur requise).

28.11 — Les commandes d'extension passent par le menu par familles (protocole 1.8, option A de Roch) ; lot 5 rangé dans Bâtiment (Maj+B : C, V, P, S et U, G, H, T), choix délégué au fil. Règle 7 de Claude HQ : un problème dans un fil est signalé de suite, analysé, puis suivi toutes les 20 min par le coordinateur.

28.11 soir — Lot C1 du cas 4 entièrement fusionné (#541 à #543, #546) ; correctif intermittent planche-etage #549. Cas 2 et cas 3 clos.

28.11 22 h 06 — Décision de Roch : les fichiers de pilotage ont pour source le dépôt (`analyses/capitalisation/hq/00-Pilotage/`), mis à jour par les fils dans la PR de leur travail ; Drive est synchronisé à la fin de chaque session, pour les seuls projets modifiés ; un projet non modifié n'est jamais réécrit (règle 8 de Claude HQ, `SYNCHRONISATION.md`). 22 h 09 : contrôle de l'exécution des règles de CLAUDE.md en fin de session et à la clôture de chaque fil (`CONTROLE-CLAUDE-MD.md`).

29.11 7 h 00 — Sous délégation (fil du cas 4) : l'outil Dalle passe de Maj+B, L à Maj+B, F, L étant pris par la bibliothèque d'éléments (#566) et S par l'extension Coordination et structure (#569, `ecarts-fadi-dalles.md`).

29.11 12 h 27 — Roch valide les maquettes du point 10 (« Ok », option 10a telle quelle) : Planches enregistrées sur le serveur, état et version dans Informations › Gérer, dialogue de conflit « Garder les deux / Garder la mienne / Prendre celle du serveur », bandeau de refus avec « Détails ». Choix du fil sous délégation : le même dessin renvoyé ne change pas la version du serveur ; une Planche retirée du serveur ailleurs y repart comme nouvelle ; les Planches présentes seulement sur le serveur ne sont pas encore ajoutées à la liste de ce navigateur (hors maquette).

29.11 12 h 44 — « Ok » de Roch : étape 6 « Dessiner à plusieurs », option 11a (le projet se choisit à l'ouverture de la session, seuls ses membres rejoignent, rattachement enregistré avec la Planche sur le serveur ; code après #568) ; étape 7 « Raccord des murs » (D4-F5-027) telle que les maquettes 7a et 7b.

29.11 13 h 29 — Roch change son choix pour l'étape 8 « Élévations développées cotées » (D5-F6-032) : option 13b, objets montrés jusqu'à une profondeur saisie dans le panneau, 0,05 m par défaut (« Changement de choix 13b avec 0.05 comme valeur par défaut ») ; maquettes 8a et 8b accordées (« Ok », 13 h 27). Écarts déclarés dans `ecarts-fadi-elevations.md`.

29.11 14 h 05 — Sous délégation (fil du cas 4) : la commande Élévations développées prend Maj+B, N au lieu de Maj+B, V (maquette 8a), V étant pris par « Collisions » de l'extension Coordination et structure (`ecarts-fadi-elevations.md`).

29.11 16 h 10 — « Ok » de Roch (point 15) : contrôle de la maquette bâtiment (suite C1, point 1, D4-F5-039) tel que maquetté ; escaliers contrôlés contre les hauteurs des niveaux finis à 0,02 m ; tolérance des murs non raccordés 0,10 m réglable dans le panneau, gardée avec la Planche. Écarts déclarés : `docs/planche/reference/ecarts-fadi-controle-batiment.md`.

29.11 16 h 10 — « Ok » de Roch (point 14 = 14a) : le temps réel (Studio, sessions de dessin de la Planche) est activé en préproduction seulement, pas en production. `deploy/preprod/compose.yml` pose `FADI_TEMPS_REEL=${PREPROD_FADI_TEMPS_REEL:-1}` sur le service app ; actif au premier déploiement qui contient ce commit, sans commande sur le serveur ; `PREPROD_FADI_TEMPS_REEL=0` dans `.env.preprod` le coupe.

29.11 15 h 55 — Sous délégation (fil du cas 4), étape 6 « Dessiner à plusieurs » : canal séparé `/temps-reel-dessin` sur le socle du temps réel du Studio (drapeau `FADI_TEMPS_REEL`, absent en préproduction et en production : son activation revient à Roch) ; opérations enregistrées par le serveur dans l'ordre d'arrivée, reportées ou refusées en conflit ; annuler = opération inverse de ses propres opérations, rétablir = annuler son annulation ; rattachement au projet enregistré avec la session ; un invité reçoit le dessin dans une Planche à part (`ecarts-fadi-a-plusieurs.md`).

29.11 15 h 50 — Roch valide la suite du lot C1 après l'étape 6 : contrôle de la maquette bâtiment, types de murs en couches (et remplacement), scinder / joindre un mur en gardant ses baies, réduction de maillage, volume ou plan scanné vers murs et dalles ; le coordinateur ajoute le congé / chanfrein d'arête en 6e point et reporte le chiffrage après C3.


29.11 19 h 10 — Roch valide la feuille de route de la famille F23 « IA et assistants » (« Ok, que tous les threads commence le travail ») : l'assistant de la personne branché par jeton d'abord, l'assistant intégré plus tard sur décision à part ; commandes dans la porte Collaboration Maj+L (A « Agents », P « Propositions », règle des portes 21a) ; toute proposition confirmée par la personne, en un pas d'annulation ; code de l'agent seulement en script lisible exécuté après accord ; lots 0 à 6, le 6 conditionnel. Règle adoptée pour toutes les familles : une commande livrée entre au catalogue de l'agent dans la même PR.


29.11 21 h 20 — F23 lot 1 : un jeton de la Planche (`fadi_pl_`) n'ouvre que `/mcp/planche`, jamais une session ; une Planche hors de la portée est « introuvable » pour l'agent, et le journal ne la nomme que si la lecture a réussi ; le relais local de Studio sert aussi à la Planche (deux préfixes). Écarts déclarés à la maquette : croix de fermeture dans l'en-tête de la boîte (nécessaire au téléphone) et libellé « relais local, mode d'emploi ».


29.11 21 h 27 — F23 lot 1b : le connecteur de claude.ai utilise le jeton d'agent de la Planche en en-tête fixe (le connecteur personnalisé accepte des en-têtes, OAuth non nécessaire) ; /mcp/planche sort du basic_auth de la préprod, sa propre authentification par jeton suffisant ; OAuth reste une option ultérieure.
