# Écarts Fadi : télémètre laser (cas 4, lot C1, étape 3 : D1-F19-028)

Maquettes validées le 28.11.2026 : `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-3a-telemetre-appairage.png` et
`c1-etape-3b-telemetre-mesure.png` (fichiers du projet).

## 1. Commande et association

- « Télémètre laser » : Ctrl+Maj+Espace, Maj+I, T (famille Échanges), aussi dans la recherche de l'encadré.
- Elle ouvre la fenêtre d'association du navigateur (accord explicite de la personne), filtrée sur les profils lus en
  base, puis le panneau Télémètre (état, appareil, dernier tir). La même commande déconnecte.
- Navigateur sans Bluetooth (Safari, Firefox) : la Planche le dit ; la saisie manuelle de Mesures reste entière.

## 2. Profils d'appareils (Interface ≠ base de données)

- Table `sandbox_telemetres_profils`, lue par `GET /sandbox/telemetres/profils` : fabricant, modèle, début du nom
  annoncé, service et caractéristique Bluetooth, format de la trame (`texte` ou `float32-le`, décalage), unité, source.
- Livrée **vide** : un profil n'y entre que depuis la documentation publiée par le fabricant (colonne `source`, exigée).
  Sans profil, aucun appareil n'est reconnu, et la Planche le dit. Aucun profil n'est codé dans l'application.

## 3. Tir et provenance

- Chaque tir remplit Mesures en mètres, au millimètre (« 3,482 m »), marqué « télémètre » ; un nouveau tir remplace le
  précédent tant qu'il n'est pas validé ; Entrée ou un toucher sur Mesures valide.
- Les arêtes créées par cette validation, longues de la valeur relevée, gardent cette longueur (`Arete.mesureeTelemetre`) :
  l'Info entité dit « Provenance : mesurée au télémètre », puis « saisie » dès que l'arête a été retouchée.
- La CI simule l'appareil (Bluetooth injecté dans la page, profil d'essai) ; l'essai sur un vrai télémètre revient au
  maître d'ouvrage, une fois un profil sourcé rangé en base.
