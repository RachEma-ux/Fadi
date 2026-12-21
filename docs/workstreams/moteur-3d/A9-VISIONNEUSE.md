# A9 — Visionneuse Planche : garder ou converger / Planche viewer: keep or converge

**Base** : `main@465f026c` (20 décembre 2026). **Décision** : **garder** la visionneuse autonome ; pas de convergence sur `lib/moteur-3d`. Visa du coordinateur le 20.12.2026. Aucun changement de produit dans ce lot.

## Ce que fait la visionneuse aujourd'hui

`packages/sandbox-planche-model/src/visionneuse.ts` écrit un **fichier HTML unique**, consultable hors ligne (cas 4, lot C4, étape 7d). Il contient :

- la maquette en coordonnées locales (millimètres entiers, Z vers le haut), les balises sur option et les vues enregistrées retenues ;
- la version et l'empreinte de la Planche ;
- une CSP `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:`, sans réseau, sans serveur et sans ressource externe ;
- le script `visionneuse-script.ts`, embarqué tel quel : WebGL 1 sans bibliothèque, avec orbite, vues, plan de coupe horizontal, mesure accrochée aux sommets et balises affichées ou masquées. Il fonctionne en lecture seule.

Le texte est reproductible : même modèle et mêmes options donnent les mêmes octets. L'appel se fait depuis `apps/web/src/modules/sandbox/planche/panneau-visionneuse.tsx`.

## Mesures

Méthode : tout a été mesuré sur ce serveur, avec Node 22.24, esbuild du dépôt et Chromium headless 1194 (Playwright 1.56). Le rendu passe par SwiftShader, les fichiers sont ouverts en `file://` et chaque mesure est faite trois fois (on retient la médiane). Les scripts de mesure ne sont pas versionnés : seuls les chiffres le sont.

### Taille

| Variante | Script | gzip -9 |
|---|---:|---:|
| Visionneuse actuelle (`SCRIPT_VISIONNEUSE`) | 17 101 o | 6 031 o |
| three 0.186.1 réduit au nécessaire (renderer, caméras, géométrie, matériaux, lumières, plan), IIFE minifié | 539 755 o | 134 558 o |
| Lecteur `lib/moteur-3d` (`lecteur`, `cameras`, `webgl2` et dépendances), IIFE minifié | 1 450 504 o | 390 249 o |

| Témoin (fichier complet) | Triangles | Actuelle | Avec three réduit |
|---|---:|---:|---:|
| Rectangle | 2 | 21 581 o | 539 081 o |
| 100 boîtes | 1 200 | 72 071 o | 589 571 o |
| 400 boîtes | 4 800 | 235 871 o | 753 371 o |

Le seul moteur three multiplie le script par 31,6. Pour une petite maquette, le fichier passe d'environ 22 Ko à environ 540 Ko.

### CSP et réseau

- Ouverture des deux variantes sous la même CSP : **0 violation** (`securitypolicyviolation`) et **0 erreur** console.
- Le paquet du lecteur commun contient trois appels `fetch(` (chargement de ressources). Ils seraient bloqués par `default-src 'none'` et devraient être neutralisés ou retirés.
- Aucun `eval`, `new Function`, `Worker` ni import dynamique n'a été trouvé dans les deux paquets.

### Reproductibilité

- Visionneuse actuelle : deux écritures donnent un **SHA-256 identique**, pour les quatre témoins.
- Paquets esbuild : deux compilations donnent des **octets identiques**. Ils dépendent toutefois de la version exacte d'esbuild et de three. Il faudrait donc figer et versionner le paquet produit, et non le recompiler à l'export.

### Ouverture et compatibilité

| Profil Chromium | Actuelle (rectangle / 100 / 400) | three réduit (rectangle / 100 / 400) |
|---|---|---|
| WebGL2 disponible | 52 / 62 / 65 ms, rendu | 100 / 102 / 116 ms, rendu |
| WebGL2 désactivé (`--disable-webgl2`) | rendu | **échec** : « THREE.WebGLRenderer: Error creating WebGL context. » |

three 0.186 n'a plus de chemin WebGL 1. Une visionneuse convergée ne s'ouvrirait donc plus sur un navigateur ou un appareil sans WebGL2, alors que le fichier actuel s'y affiche.

## Comparaison et décision

| Critère | Garder | Converger sur `lib/moteur-3d` |
|---|---|---|
| Taille d'un petit fichier | 22 Ko | 540 Ko au moins (1,45 Mo avec le lecteur) |
| CSP `default-src 'none'` | Tenue | Tenue pour three ; trois `fetch(` du lecteur à retirer |
| Reproductibilité | Octets identiques | Possible, à condition de figer et versionner le paquet produit |
| Compatibilité | WebGL 1 et WebGL 2 | WebGL 2 seulement |
| Ouverture | 52 à 65 ms | 100 à 117 ms |
| Fonctions communes gagnées | Aucune | Matières, GLB, navigation : non demandés par ce fichier en lecture seule |
| Coût de maintenance | Un script de 17 Ko à part, déjà testé | Un paquet généré à suivre à chaque montée de three |

**Garder.** La convergence multiplierait la taille par plus de 30, perdrait le repli WebGL 1, et imposerait un paquet figé et versionné pour préserver la reproductibilité. Tout cela pour des fonctions dont le fichier hors ligne n'a pas besoin. Le doublon reste limité à un script de 17 Ko, déjà couvert par `visionneuse.test.ts`.

**Réexamen** si l'une de ces conditions change : la visionneuse doit porter des matières, des textures ou des GLB ; three retrouve un chemin WebGL 1 ; WebGL 2 devient une exigence déclarée de Fadi pour les fichiers remis.

## Garde

`packages/sandbox-planche-model/src/visionneuse-a9.test.ts` (Vitest) tient la décision :

- la CSP exacte est posée ;
- aucune balise `link`, `iframe`, `object`, `embed`, `base` ni `script src`, et aucune URL externe ;
- le script ne contient ni `fetch`, ni XHR, ni WebSocket, ni `EventSource`, ni `sendBeacon`, ni Worker, ni import dynamique, ni `eval`, ni `new Function`, ni `createObjectURL` ;
- deux écritures donnent les mêmes octets ;
- WebGL 1, sans `webgl2` ;
- aucun import de three ni de `moteur-3d` ;
- **plafond du script : 20 480 octets**, soit la mesure de 17 101 octets plus une marge explicite de 3 379 octets.

Le dépassement du plafond est le signal d'un réexamen d'A9. Il ne s'agit pas de relever la valeur en silence.

**English summary.** The offline Planche viewer stays self-contained and does not converge on `lib/moteur-3d`. Measured on 20 Dec 2026: the current script is 17,101 bytes (6,031 gzipped), while a minimal three.js bundle is 539,755 bytes and the shared reader bundle is 1,450,504 bytes. Both open under the same closed CSP without violations, and both are byte-reproducible. Three.js 0.186 fails when WebGL 2 is unavailable, whereas the current WebGL 1 viewer still renders. A Vitest guard keeps the CSP, the absence of external resources, byte reproducibility, WebGL 1 and a 20,480-byte script cap (measurement plus an explicit 3,379-byte margin).
