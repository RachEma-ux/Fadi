# Calage partagé avec le BET (suite du cas 3, n° 16, D4-F22-017) : écarts déclarés

L'extension Coordination structure reçoit un panneau « Calage partagé avec le BET », d'après les maquettes 16a et 16b validées par le maître d'ouvrage le 28.11.2026 à 23 h 19 (`analyses/catalogue-extensions/cas-3/suite/`). Elle s'appuie sur le protocole 1.10 (`calage.lire`).

Deux commandes de la famille Échanges :
- « Exporter le calage pour le BET » : Ctrl+Maj+Espace, Maj+I, K ;
- « Importer le calage du BET » : Ctrl+Maj+Espace, Maj+I, Maj+K.

**Export.** Le fichier texte est daté. Il porte l'origine locale, la rotation, les niveaux (nom et altitude), les axes de trame (nom, direction et position) et les hypothèses telles que saisies. Fadi ne propose aucune hypothèse.

**Import.** Le fichier est archivé en base tel quel, puis gardé dans la Planche en un pas d'annulation. Chaque niveau et chaque axe est comparé par son nom à celui du modèle. L'écart est donné en mm et marqué s'il dépasse la tolérance saisie. Un élément absent d'un côté est « non évalué » et marqué. Rien n'est recalé.

Précisions et écarts :
1. **Rotation.** C'est celle du point de base déclaré dans Info planche. Sans point de base, elle est « non évaluée », jamais zéro, et le panneau le dit. L'écart de rotation est donné en degrés, sans tolérance : la tolérance saisie est en millimètres.
2. **Axes.** Ce sont les files droites des groupes balisés « Trame » (ou « Grid »), posés par l'extension Trame d'axes.
   - Le nom d'un axe est le texte de sa bulle, posée sur le prolongement de la file, à moins de 1,5 m de son bout.
   - Une file sans bulle n'est pas exportée.
   - La position est la distance signée depuis l'origine du dessin, le long de la normale à la file. La normale est orientée vers les x positifs, ou vers les y positifs pour une file parallèle à l'axe x.
   - La direction est donnée en degrés, de 0 à 180, depuis l'axe +x. Le fichier écrit cette convention à chaque ligne d'axe.
3. **Format du fichier.** En-tête « # Calage pour le BET — Fadi 1 », puis une ligne « clé = valeur » par donnée, avec les nombres en point décimal et les champs séparés par « ; ». La première ligne est obligatoire, et une ligne illisible refuse le fichier avec son numéro.
4. **Tolérance.** Elle est saisie dans le panneau et gardée le temps de la séance, sans pas d'annulation. Sans tolérance, les écarts sont donnés sans marque. Seuls les éléments absents restent marqués, et le panneau le dit.
5. **Taille d'un import.** Il est gardé dans les données du projet de l'extension, limitées à 4 000 caractères. Un fichier trop grand pour y tenir est refusé, jamais tronqué.
6. **Hypothèses.** Elles sont saisies dans le champ du panneau et gardées dans la Planche au moment de l'export, en un pas d'annulation s'il y a eu un changement. Une ligne de texte donne une ligne « hypothese » dans le fichier.

## Revue de #562 (Codex, 28.11.2026)

- La direction de chaque axe reçu est gardée. Un axe de même nom mais d'une autre direction (écart supérieur à 0,01°,
  modulo 180°) est marqué « direction différente » et compté hors tolérance. Sa position n'est pas comparée, car deux
  positions mesurées sur des normales différentes ne se comparent pas. Un import gardé avant cette correction n'a pas de
  direction : il est comparé comme avant.
- Le panneau n'envoie les hypothèses et la tolérance qu'une fois le champ touché. À l'ouverture, les hypothèses gardées
  sont relues, et jamais remplacées par un champ vide.
