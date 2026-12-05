# SU-2 — Historique (heure suisse)

- 2026-12-05 17 h 43 — Premier commit de la branche : registre V2 repris de #688 tel quel
  (SHA-256 `01ff54f1…6a624`).
- 2026-12-05 ≈ 17 h 50 — Lecture des règles, du programme et du validateur ; constat : 109 entrées (D 64, C 35, R 6,
  V 3, X 1), droits tous inconnus ; le proxy de la session refuse `curl` vers la plupart des hôtes (403) : toutes les
  pages sont lues par l'outil de lecture web.
- 2026-12-05 ≈ 18 h 00 — Script de contrôle et tests (7/7) ; registre d'origine conforme.
- 2026-12-05 ≈ 18 h 05 — Paquet mondial appliqué : 12 candidats GL-* revus, 12 passent en D (EPSG, NASADEM, CMIP6,
  AQUASTAT, RSIS, Hansen GFC v1.12, cartes d'aléa inondation JRC v2.1.2, GEM GSHM v2023.1, EM-DAT, CoastalDEM v3,
  VIIRS VNL, OneGeology) ; contrôle conforme.
- 2026-12-05 ≈ 18 h 15 — Paquet Maroc appliqué : 23 candidats MA-* revus ; 10 passent en D grâce aux jeux ODbL du
  portail national data.gov.ma (MENPS, MTAESS, DPM, Département de l'agriculture, MJCC, MSISF, MEE, NARSA, MATNUHPV,
  ABH Souss-Massa) ; 13 restent C (permis, domaines, géologie, sismicité, eaux et forêts, sols, intérieur, routes, rail,
  transport urbain, ONEE, énergie, Avito) avec les manques écrits dans `limites`.
