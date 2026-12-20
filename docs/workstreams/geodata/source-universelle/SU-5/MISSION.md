# SU-5 — Acquisition contrôlée et stockage sélectif (P5) : mission

Programme GeoData « Source universelle » (Issue parapluie [#687](https://github.com/RachEma-ux/Fadi/issues/687)).
Branche `claude/geodata-su5-acquisition`, partie de la branche SU-1 (`claude/geodata-su1-registre-en-base`, PR #706) le
5 décembre 2026. GeoData est sous délégation totale (25 octobre 2026) ; ce lot n'est ni fusionné ni accepté.

## Concept (validé)

- Quatre modalités : stockage permanent, accès distant, stockage hybride (distant + cache), acquisition à la demande
  (combinable avec les trois). Une donnée disponible n'a pas besoin d'être stockée.
- Aucune source n'est activée sur preuve documentaire seule : l'activation est la décision explicite et tracée d'un rôle
  GeoData habilité.
- L'usage de Fadi est commercial (décision) : le droit `commercial` est toujours exigé.

## Mandat

1. Plan d'acquisition persisté (migration **0027** ; 0023 / 0024 SU-1, 0025 SU-3, 0026 SU-4) : source, version visée,
   modalité, portée, budget (octets, requêtes), durée de cache (hybride), état (brouillon, refusé avec motifs, autorisé,
   en cours, terminé, échoué, annulé), journal de provenance (qui, quand, quoi, empreinte, adresse construite depuis une
   fiche approuvée seulement), reprise idempotente.
2. Décision côté serveur seulement, par la porte de SU-1 évaluée sur les conditions réelles en base (droit « inconnu »
   bloquant) ; activation d'une source par un rôle GeoData, tracée dans `geodata_journal`.
3. Exécution par les seuls adaptateurs existants (terrain : téléchargement, fenêtre COG, distant) et un adaptateur « fiche
   qualifiée » qui délègue à la chaîne d'import ; aucun nouveau fournisseur ; aucun réseau dans les tests. Stockage
   sélectif : permanent → versions publiées ; hybride → cache borné avec durée de vie et éviction ; distant → aucune copie ;
   privé → jamais de requête externe paramétrée par une géométrie privée.
4. API authentifiée (créer, évaluer, autoriser, lancer, annuler, lire) ; interface minimale dans l'onglet Source
   (« Préparer un plan d'acquisition », motifs en clair, état du plan) ; français + `en.json`.
5. Tests : modèle pur, API (suite DB-3 listée dans `scripts/check-api-tests-db3.mjs`), sans réseau.
6. Documentation : ce dossier, sections SU-5 à la fin de `STATUS.md` et `HANDOFF.md`.

## Hors périmètre

Connecteur vers un nouveau fournisseur ; activation réelle d'une source en production ; contenu du registre (SU-2) ;
sites privés (SU-3) ; matrice de disponibilité (SU-4) ; restructuration de `BarreOutilsCarte.tsx` ; push, PR, fusion
(superviseur).
