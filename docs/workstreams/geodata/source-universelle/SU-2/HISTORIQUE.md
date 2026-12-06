# SU-2 — Historique (heure suisse, CET)

- 2026-12-05 17 h 43 — Premier commit de la branche : registre V2 repris de #688 tel quel
  (SHA-256 `01ff54f1…6a624`).
- 2026-12-05 17 h 43 – 17 h 55 — Lecture des règles, du programme et du validateur ; constat : 109 entrées (D 64, C 35,
  R 6, V 3, X 1), droits tous inconnus. Le proxy de la session refuse `curl` vers la plupart des hôtes (403) : toutes
  les pages sont lues par l'outil de lecture web. Recherches et lectures des pages officielles (candidats mondiaux,
  portail data.gov.ma, pages de licence).
- 2026-12-05 17 h 57 — Commit 1 : script de contrôle et tests (7/7) ; registre d'origine conforme.
- 2026-12-05 17 h 57 — Commit 2 : paquet mondial, 12 candidats GL-* passent en D (EPSG, NASADEM, CMIP6, AQUASTAT, RSIS,
  Hansen GFC v1.12, cartes d'aléa inondation JRC v2.1.2, GEM GSHM v2023.1, EM-DAT, CoastalDEM v3, VIIRS VNL, OneGeology).
- 2026-12-05 17 h 57 — Commit 3 : paquet Maroc, 23 candidats revus ; 10 passent en D sur des jeux ODbL de data.gov.ma
  (MENPS, MTAESS, DPM, Département de l'agriculture, MJCC, MSISF, MEE, NARSA, MATNUHPV, ABH Souss-Massa) ; 13 restent C.
- 2026-12-05 ≈ 18 h 00 — Commit 4 : 34 fiches D avec page de licence lue (26 nouvelles `preuve_licence_url`,
  8 confirmées) et droits qualifiés ; comptages, notes, date, `revision_parent_sha256` (= empreinte du V2 d'origine) ;
  QUALIFICATION, STATUS, HANDOFF ; contrôle conforme, tests 7/7.
| 2026-12-06 | 01 h 05 | Superviseur : recette `geodata.mjs` — le diagnostic de l'onglet Source vise la première source dont un droit reste non autorisé (lue par l'API), la première du registre ayant désormais tous ses droits qualifiés « autorisé » ; attentes inchangées. |
