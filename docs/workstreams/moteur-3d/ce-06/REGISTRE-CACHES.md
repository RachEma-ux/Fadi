# CE-06 — Registre des caches et artefacts

## 1. Périmètre

Ce relevé contient uniquement l'inscription B6c. Le registre B6b n'est pas présent sur `origin/main@efebe80d`. Rapprocher cette entrée du §2 du registre B6b à son intégration. [Visa B6c et consigne d'inscription](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475555928)

## 2. Rétention technique

### `studio-jobs` — B6c

| Aspect | Règle |
| --- | --- |
| Données | Lignes techniques `studio_jobs` dans PostgreSQL. La catégorie conserve la portée et les droits Studio existants. |
| Activation | L'administrateur peut renseigner `FADI_RETENTION_STUDIO_JOBS_JOURS` dans l'environnement. Sans durée configurée, la catégorie est désactivée et sa requête de purge n'est pas lancée. La durée est le seul réglage propre à la catégorie. |
| Éligibilité | Essais de commande en échec final ou abandonnés, avec date de fin, échus au regard du dernier événement du job et sans référence à conserver. |
| Conservation | Jobs actifs, en reprise, confirmables, de simulation ou liés à une migration ou à un événement de révision. Les données, résultats et références des jobs conservés restent intacts. |
| Exploitation | Même boucle de rétention technique, même cadence, même taille de lot et même verrou consultatif `fadi:retention-technique`. Le bilan expose un compteur agrégé. |
| Preuve | L'essai de conservation sur base attestée relève de DB-3 en CI. Il vérifie l'inertie sans durée puis la suppression des seules lignes éligibles et la conservation des lignes protégées. Les preuves de restauration relèvent de B6d. |
| Intégration | B6c passe après B5 dans la file de fusion. Le développement B6c et son contrôle local sont autorisés. |

Sources de l'inscription [fiche de mission B6c](../../../../analyses/missions/voie-b-lot-6c-mission.md) · [rétention technique](../../../../apps/api/src/lib/retention-technique.ts) · [jobs Studio](../../../../apps/api/src/lib/studio-jobs.ts) · [schéma PostgreSQL](../../../../apps/api/src/db/init.sql) · [ordre de file B5, PR #753](https://github.com/RachEma-ux/Fadi/pull/753) · [autorisation B6c](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7477932522)
