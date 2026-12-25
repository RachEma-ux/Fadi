# Écarts Fadi — ambiance et son de la présentation (cas 4 du catalogue des extensions, lot C2, volet P, étape 4)

Référence des réglages « Ambiance » et « Son par plan » du panneau Scène de présentation (« C2 Note 1 » du 29 novembre
2026, volet P, étape 4 ; maquette `C2-Presentation/maquettes/p4/c2-p4a-ambiance-sons.png`, point 60 validé le 29 novembre
2026 sous délégation du maître d'ouvrage ; rendu visé : maquettes p3a à p3c des points 52-57). Propre à Fadi, hors
catalogue.

## § 1 — Réglages et rendu

- **Données** : `annotations.presentation` (`presentation.ts`, pur) : interrupteurs éteints seulement (allumés par défaut)
  et un son par plan sous la clé stable du plan (`nature:ref`), gardé dans la Planche comme les images de fond (décision
  du 29.11.2026) ; porté par le delta et « Dessiner à plusieurs » ; un pas d'annulation par changement ; relecture
  refusée pour un son hors contrôle.
- **Sons** : .ogg, .mp3, .wav, 2 Mo au plus ; « vos fichiers » ou « bibliothèque libre » avec source et licence
  obligatoires ; aucun son fourni par Fadi. Dans le lecteur : coupé au premier affichage, bouton « Activer le son »,
  fondu entre les plans, en boucle.
- **Lecteur** : éclairage d'environnement = ciel du soir, brume, lumière chaude du soleil de la vue (date, heure et lieu
  de l'affichage de la Planche ; sans soleil au-dessus de l'horizon, lumière douce sans ombre), lumières chaudes dans les
  locaux, ombres douces hors téléphone ; halo = baies émissives et passe de halo de Three.js ; étalonnage et grain = passe
  écrite dans le dépôt (grain, vignettage, teinte) ; étiquettes = interrupteur. Version allégée : ni halo ni grain.

## § 2 — Écarts déclarés

1. **Ciel par temps clair (F4-011).** Le ciel est calculé sur l'appareil d'après la direction du soleil de la scène
   (`ciel-lecteur.ts` : air, poussières et ozone, coefficients publiés et cités) ; rien ne s'ajoute à la présentation
   envoyée. La météo du jour n'est pas connue, elle n'est pas représentée. Sous l'horizon, une brume neutre tirée de sa
   couleur : aucun sol n'est inventé. Sans soleil au-dessus de l'horizon, le dégradé du soir des maquettes reste ; une
   copie sans position garde un ciel uniforme, qui ne dit ni l'heure ni l'orientation.
2. **Matières.** Les maquettes montrent des matières chaudes ; le lecteur garde les matières de la Planche (F12 à venir).
3. **Fluidité mesurée.** Le passage à l'allégée sous 30 images par seconde se fait après deux secondes de lecture ; sur une
   machine lente, la première image peut montrer brièvement le halo et le grain.
4. **Formulaire de dépôt.** La maquette montre « Déposer… » ; le dépôt ouvre une petite zone (origine, source, licence,
   choix du fichier) pour saisir la source et la licence d'un son de bibliothèque, exigées par la décision.
5. **Reflets propres à chaque pièce (X-359).** À la première visite d'un local ou de l'entrée, le lecteur prend la scène
   vue de ce point et s'en sert de reflet ; ailleurs, le reflet est le ciel. Le reflet est pris d'un seul point : loin de
   lui, sur une grande surface polie, il se décale. Il n'ajoute aucune lumière diffuse, déjà calculée. Il suit le poli de
   la matière ; sans poli saisi, la matière reste mate, aucune valeur n'est supposée. Version allégée : pas de reflets.
