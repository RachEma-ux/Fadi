# CE-03, Voie B — B3-b : scan des murs et contrôle de l'enveloppe sur l'hôte commun

Mis à jour : 2026-12-20 (UTC). Lot visé par le coordinateur le 20.12 : suite du pilote Sandbox (B3, PR #756), deux
calculs de la Planche passés sur l'hôte commun des Workers `apps/web/src/lib/calcul/hote-worker.ts`, un commit chacun,
comportement identique prouvé par des caractérisations avant / après.

## 1. Périmètre

| Calcul | Client | Travailleur | Table de traitements |
| --- | --- | --- | --- |
| Murs depuis un plan scanné | `murs-scan-hors-fil.ts` | `murs-scan.worker.ts` | `murs-scan-traitements.ts` (`planche.murs-scan`) |
| Contrôle de l'enveloppe | `controle-enveloppe.ts` | `enveloppe-planche.worker.ts` | `enveloppe-traitements.ts` (`planche.enveloppe`) |

Exclus, volontairement : ensoleillement et irradiation (B9), scripts et extensions (bacs à sable de sécurité, autre
contrat), import et nuages (branches actives à côté), noyaux exacts (B4 tranche 3). `Planche.tsx` n'est pas touché :
les API `calculerMursScan` et `creerControleurEnveloppe` sont inchangées.

## 2. Correspondance des comportements

| Contrat | Avant | Après (hôte commun) |
| --- | --- | --- |
| Scan : sans Worker | Calcul direct | `direct` = même table, seulement si `Worker` est absent |
| Scan : délai | `DELAI_SCAN_MS` (5 s) → « trop long », travailleur arrêté | `delaiMs: DELAI_SCAN_MS` → code `delai` → « trop long » |
| Scan : annulation | Issue nulle, travailleur arrêté | `AbortSignal` → `annulee` → issue nulle, hôte arrêté |
| Scan : image | Copiée | Copiée (l'hôte ne transfère jamais une charge) |
| Scan : travailleur qui tombe | « erreur » (message de l'`ErrorEvent`) | « erreur » (message de l'hôte, `interrompu`) |
| Scan : construction impossible | Exception levée dans l'effet de la Planche | « erreur » rendue (comme la réduction, revue de Dot sur #756) |
| Enveloppe : travailleur | Unique, créé à la première demande | Hôte unique, travailleur créé paresseusement |
| Enveloppe : dernier résultat seul | Compteur `n` | Canal de l'hôte (`remplacee` écartée) |
| Enveloppe : erreur du contrôle | Rendue avec son message | `ErreurHote("calcul", message)` → rendue avec le même message |
| Enveloppe : arrêt | `terminate`, recréation à la demande suivante | `arreter()` de l'hôte, recréation à la demande suivante |
| Enveloppe : délai | Aucun | Aucun (borne technique : 2³¹ − 1 ms, la plus longue attente de `setTimeout`) |
| Enveloppe : travailleur qui tombe | Attente sans fin, rien n'est rendu | Erreur rendue (après trois chutes : hôte indisponible pour la session) |

Aucune valeur nouvelle, aucune interface, aucune migration.

## 3. Preuves

- `hors-fil-b3b.test.ts` (11 essais de caractérisation, plus 2 essais des écarts voulus : construction impossible du travailleur du scan, chutes du travailleur d'enveloppe jusqu'à « indisponible ») : faux Worker qui exécute le **vrai** module du travailleur dans le processus
  d'essai ; verts sur le code d'avant (commit de caractérisation) et sur le code d'après, à l'identique (les imports des
  modules ont ensuite été rendus littéraux pour le contrôle des frontières, rejoué vert sur les deux versions).
- Recettes `planche-murs-scan.mjs` et `planche-enveloppe.mjs` (déjà en CI, tranche `planche`) vertes en local sur la
  build de la branche (API + application servies, PostgreSQL local).
- Suite web complète, `check-module-deps`, typecheck.
