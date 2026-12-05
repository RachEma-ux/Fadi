# SU-2 — Plan

| Étape | Contenu | État |
| --- | --- | --- |
| 0 | Lecture AGENTS / CLAUDE / README GeoData / fiches qualifiées / programme ; validateur de #688 | fait |
| 1 | Script `scripts/geodata/verifier-registre.mjs` + tests `node --test` ; contrôle du registre d'origine | fait |
| 2 | Paquet « mondial » : 12 candidats GL-* (EPSG, SRTM, CMIP, AQUA, RAMSAR, GFW, FLOOD, GEM, EMDAT, CLIMATECENTRAL, VIIRS, GEOLOGY) | fait |
| 3 | Paquet « Maroc » : 23 candidats MA-* (portail data.gov.ma, organisations, fiches de jeux ; Mobility Database, FDSN) | fait |
| 4 | Fiches D : pages de licence lues, droits par usage | fait (35 fiches) ; reste à approfondir, voir QUALIFICATION |
| 5 | Comptages, notes, date, empreinte parente ; contrôle final | fait |
| 6 | STATUS / HANDOFF ; corps de PR | fait |

Méthode : recherche web, puis ouverture de la page officielle (WebFetch) ; seules les affirmations lues sur la page
sont reportées. Règle de droits : licence explicite seulement (CC BY 4.0, ODbL, Licence Ouverte 2.0, domaine public
déclaré…) → `autorise` ; interdiction explicite → `refuse` ; licence NC lorsque la nature commerciale de Fadi n'est pas
qualifiée → `commercial` refusé, autres usages `inconnu` ; usage non nommé → `inconnu`.

Outil de travail : les décisions sont appliquées par un script hors dépôt (round-trip JSON vérifié identique octet pour
octet : `json.dumps(…, ensure_ascii=False, indent=2)` + saut de ligne final), ce qui garde un diff limité aux champs
modifiés.
