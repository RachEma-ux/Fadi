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

## 6 décembre 2026 — SU-6b, base et API

- Décision (mode Auto) sur la provenance, laissée ouverte par SU-6a : une couche n'est chargée que si **chaque** entrée
  de son résultat cite une version `geodata_versions` publiée, publique (sans espace), non synthétique, de source
  qualifiée (pas « provisoire »), et dont les droits autorisent consultation, calcul et usage commercial (usage de Fadi
  décidé commercial le 5 décembre). Sinon elle est refusée et dite dans le bilan d'import, jamais chargée à moitié.
- Révision immuable : même identifiant × révision avec un autre contenu → l'import s'arrête, rien n'est écrit. Une
  nouvelle révision remplace la courante ; l'ancienne reste lisible (`?revision=`), marquée retirée. Une seule révision
  courante par couche (index unique partiel).
- Une couche E0 est décrite (preuve, instants, grille) sans aucune valeur ; l'échantillon E0 répond `valeur: null`,
  motif `niveau-illustratif`. Les résultats analytiques isolés ne sont pas encore en base : une référence de récit
  « resultat » est dite inconnue (E0).
- `champs/champs.json` livré vide : aucune donnée inventée ; le chargement réel attend une source qualifiée qui publie
  un champ (fiche dans `docs/geodata/sources/`).
- Contrôles : 7 tests purs verts ; migration 0033 et requêtes du chargement rejouées sur PostgreSQL local (unicité de
  la révision courante vérifiée) ; suite DB-3 `geodata-champs.test.ts` non exécutable dans cette session (clé de
  signature de la CI), à constater en CI.
- Revue Codex (#732) : la valeur d'un résultat E0 n'est plus servie (provenance gardée) ; la qualification des versions
  citées est revérifiée à chaque lecture (une version retirée coupe aussitôt la couche, anciennes révisions comprises :
  409 `champ_non_qualifie` ; un récit la dit inconnue) ; le chargement des champs a lieu après la publication des fiches
  et l'application des retraits déclarés.

## SU-6c — client web (6 décembre 2026)

- SU-6b fusionnée (#732, main `1a5725ca`) après correction de la suite DB-3 : la remise à zéro (`TRUNCATE users …
  CASCADE`) emportait les versions d'essai créées une seule fois ; elles sont recréées avant chaque essai.
- Volet « Champs et récits » (`panneaux/Champs.tsx`), bouton en bas de la mini-barre, raccourci **Alt+F** (lettre libre ;
  règle d'or : icône propre, barre, raccourci, contrôlés par test). Client `apiChamps` dans `client.ts` (seul appelant).
- Décisions (mode Auto) :
  - la carte ne reçoit une grille que si son repère est `EPSG:4326` / `OGC:CRS84` ; un repère projeté n'est **pas**
    converti (repères tagués, aucune conversion implicite) : le volet le dit et la lecture au point se fait dans le
    repère de la couche ;
  - E0 : emprise seule (tiretée), aucune image, aucune légende chiffrée ; E1 : image et légende ; E2 / E3 : animation
    (un pas par seconde) en plus ; la lacune est transparente, jamais colorée comme un zéro ; légende commune à tous les
    pas ; emprise = nœuds de la grille, sans débord ;
  - calque hors composition (jamais enregistré), masqué à l'export comme les autres calques de lecture ;
  - lecteur de récit : niveau du récit et de chaque étape, motifs lisibles, références citées ; « Montrer sur la
    carte » applique la vue de présentation (temporaire) et ouvre la couche citée à l'instant de l'étape.
- Contrôles : `champs-ops.test.ts` (9), raccourcis (Alt+F, 22 lettres), règle d'or du bouton ; recette `geodata.mjs`
  (Alt+F, état vide dit, fermeture sans couche, interface anglaise relevée).

## 25 décembre 2026 — E57, premiers champs réels

- `champs/champs.json` n'est plus vide : trois couches décrites (pluie annuelle 2024, pluie de chaque mois de 2025, vent
  moyen à 100 m), sans aucune valeur dans le fichier ; méthode : `CHAMPS-DEPUIS-VERSION.md`.
- Nouvelle fiche `chirps-mar-precipitations-mensuelles-2025` (CHIRPS v2.0, copie Digital Earth Africa, une bande par mois),
  produite par `scripts/geodata/preparer_rasters.py`.
- Décision du coordinateur (délégation du maître d'ouvrage) : une **estimation datée** (E1, une période par pas) peut
  s'animer, sous conditions. La règle d'origine (« E1 : pas d'animation ») reste vraie pour toute autre couche E1. Essais :
  `champs-recit.test.ts`, `contexte-champ.test.ts`.
- Aucune interpolation dans le temps entre deux cumuls : hors d'une période, la valeur est « non évaluée ».
- Les fichiers `champs/*.json` sont archivés avant tout champ : une couche pointe vers son fichier dès le premier import.
