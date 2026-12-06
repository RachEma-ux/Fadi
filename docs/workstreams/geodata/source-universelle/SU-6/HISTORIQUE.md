# SU-6 — historique

## 6 décembre 2026 — SU-6a, contrats purs

- Décision (mode Auto délégué par le maître d'ouvrage le 5 décembre 2026, 18 h 24) : le niveau scientifique E0–E3 se
  **déduit** de la nature du résultat (`observed`/`official` → E3, `modelled` → E2, `estimated`/`derived` → E1,
  `scenario` → E0) et de la complétude de sa preuve (`verifierPreuveAnalytique`) ; une preuve incomplète ramène à E0. Le
  concept « Dynamic Environmental Visualization V1 » n'est pas versé dans le dépôt : cette grille est la règle retenue
  pour Fadi et pourra être affinée par décision ultérieure sans casser le contrat (énumération fermée, fonction pure).
- `packages/geodata-model/src/champs-recit.ts` : `niveauScientifique`, `niveauMinimal`, `capacitesRendu`,
  `validerCoucheChamp` (motifs identite, repere, unite, preuve, pas, instant, ordre, grille),
  `echantillonnerCoucheScalaire` / `echantillonnerCoucheVectorielle` (interpolation bilinéaire puis linéaire dans le
  temps, aucune extrapolation, `null` si une valeur voisine manque), `evaluerRecit` (niveau par étape, références
  inconnues ou périmées signalées et ramenées à E0, jamais corrigées).
- `analytique-environnement.ts` (primitives SU-1) et `champs-recit.ts` exportés par `geodata-model`.
- Tests : 9 essais `champs-recit.test.ts`, valeurs synthétiques uniquement.
- Revue Codex (#723) : dates inexistantes refusées (30 février, 24 h) ; l'échantillonnage ne parcourt plus toutes les
  valeurs de la couche à chaque point (contrôle léger O(pas), grilles des deux pas encadrants comparées).
