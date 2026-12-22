# Fiches de connecteur à la demande (`docs/geodata/sources/connecteurs/`)

**Règle (22.12.2026, coordinateur, sous délégation de Roch).** Une source lue à la demande par un connecteur, sans fichier
ni version importée (par exemple les mailles OpenStreetMap de GEO-OSM), ne passe pas par la chaîne d'import : elle n'a ni
empreinte de données ni version publiée immuable. Elle est qualifiée par sa **fiche de connecteur**, relue en PR et versée
ici, au schéma `fadi-geodata/fiche-connecteur/1` (`packages/geodata-model/src/fiche-connecteur.ts`).

**Raison.** La qualification « fiche relue, version importée » ne s'applique pas à une lecture par zones à la demande. Sans
règle, la couche serait soit déclarée qualifiée dans le code (contraire à « Interface ≠ base de données »), soit
inutilisable. La fiche porte ce qui se qualifie réellement : la source et ses conditions.

**Ce que qualifie la fiche** : producteur, licence, attribution, droits par usage (avec la raison de chacun), conditions du
fournisseur lues à une date, hôtes autorisés.

**Ce qu'elle ne qualifie pas** : l'exactitude et l'exhaustivité des objets. L'interface et l'export indiquent la mention de
la fiche (« Contenu OpenStreetMap, non vérifié ») avec la date de la base de chaque zone.

**Effets.**
- Une zone non lue reste « Non évaluée ».
- Fiche absente ou invalide, ou usage demandé qui n'y est pas `autorise` : la couche est inactive, avec le motif.
- Les droits de la fiche sont ceux que la licence et les conditions permettent réellement ; un usage incertain est
  `inconnu`, jamais autorisé.
- La fiche autorise des hôtes, mais l'activation reste un réglage du serveur, vide par défaut.
- L'empreinte SHA-256 de la fiche est journalisée à chaque requête au fournisseur et gardée sur chaque zone lue ; les
  objets posés dans la Planche ou Studio 05 gardent la référence de l'empreinte en vigueur à la lecture. Si la fiche
  change, les imports passés gardent l'ancienne.

**Hôte : ce qui est contrôlé, et ce qui ne l'est pas.** Le serveur compare le nom d'hôte de l'adresse réglée (https,
sans port ni identifiants, casse et point final normalisés, adresse IP refusée) à la liste fermée de la fiche, et ne suit
aucune redirection. Il ne contrôle **pas** l'adresse IP vers laquelle ce nom se résout : un DNS compromis ou un
« rebinding » (le nom résout ensuite vers une adresse interne) est **hors champ** de ce contrôle, déclaré ici. Le
certificat TLS doit rester valide pour le nom demandé, ce qui empêche de servir une réponse sous ce nom sans le
certificat ; la sortie du serveur vers des adresses internes relève du pare-feu de l'hébergement, pas de la fiche.

**Cache par espace (22.12.2026, coordinateur).** Ce qu'un connecteur lit pour un espace est gardé pour cet espace seul :
aucun autre compte n'en voit l'état « en cache », la date de lecture, l'emprise ni le compte de requêtes ; pour lui la
zone est une zone jamais lue. Seul le quota du fournisseur est commun.

Elle vaut pour tout connecteur à la demande.

| Fiche | Connecteur |
| --- | --- |
| `osm-contexte-emprise.json` | GEO-OSM, voirie et bâti voisin lus à l'emprise (`docs/workstreams/geodata/GEO-OSM.md`) |
