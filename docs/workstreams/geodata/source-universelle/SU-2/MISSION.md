# SU-2 — Qualification documentaire des sources candidates (étape P1)

Programme : GeoData « Source universelle » (`../PROGRAMME.md`, Issue parapluie #687). Branche
`claude/geodata-su2-qualification`, base `origin/main`, premier commit = registre V2 repris tel quel de la PR #688
(`docs/geodata/sources/registre/registre-universel-v2.json`, SHA-256
`01ff54f1c4a958377ec9ce9959a1b0c4d7d9d44035f0248d3d4f36e96e46a624`).

## Objet

1. Pour chacune des 35 entrées de niveau C : rechercher sur les pages officielles (ouvertes, pas seulement des extraits
   de recherche) le jeu ou service précis, l'URL documentaire, le mode d'accès, les formats, la licence et sa page, la
   couverture déclarée et le millésime. Preuve suffisante → niveau D, statut `documentee_a_qualifier` ; sinon l'entrée
   reste C et `limites` dit ce qui manque.
2. Pour les entrées D : ajouter `preuve_licence_url` quand une page de licence est lue ; qualifier les huit usages
   (consultation, stockage, calcul, tuiles, commercial, partage, téléchargement, export) : `autorise` seulement si la
   licence publiée l'autorise explicitement, `refuse` si elle l'interdit explicitement, sinon `inconnu`.
3. Mettre à jour `comptages`, `notes`, `date`, `revision_parent_sha256`.
4. Script de contrôle Node sans dépendance (`scripts/geodata/verifier-registre.mjs`).
5. Documentation : MISSION, PLAN, HISTORIQUE, QUALIFICATION ; section SU-2 à la fin de `STATUS.md` et `HANDOFF.md`.

## Invariants

- Schéma `fadi-geodata/source-registry-seed/2` et noms de champs inchangés (SU-1 charge ce format en base en parallèle) ;
  ajout seulement de champs facultatifs déjà admis par le validateur (`preuve_licence_url`) et d'un objet de revue
  `revue_su2` calqué sur `revue_p1`.
- `autorisation_exploitation` reste `false` partout ; `verification_connecteur` (`non_testee`) et
  `couverture_effective` (`inconnue`) inchangés : une preuve documentaire ne vaut ni test du connecteur, ni couverture
  effective, ni qualification juridique exhaustive.
- Aucune donnée inventée : une information non lue sur la page reste « non évaluée » / à confirmer.

## Hors périmètre

Test des connecteurs, chargement en base (SU-1), fiches qualifiées `docs/geodata/sources/*.json`, interface, entrées R, V
et X, scission des candidats institutionnels en plusieurs enregistrements (le schéma et les liens taxonomiques ne sont
pas modifiés : le jeu précis est décrit dans `jeu_ou_service`).
