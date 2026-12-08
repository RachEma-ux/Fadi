# ASP-L02 · Contrats d’étude

Le lot fournit des schémas de lecture et d’écriture partagés pour Studio 05, exportés par les paquets publics domain-model et geodata-model. La référence GeoData de première génération garde son lecteur et son empreinte. Les périmètres géographiques enrichis conservent tous leurs anneaux. Chaque surface cadastrale ou locale référence explicitement son repère.

La définition, le résultat, la représentation, le transfert et le reçu de publication ont des formats distincts. Le consommateur reçoit la révision de chaque objet. Le serveur injecte l’autorité de session pour ouvrir un transfert privé. Les autorisations et la qualification déclarées par le fournisseur se traitent séparément.

L03 prend la persistance transactionnelle, le contrôle des révisions attendues, l’archivage et les droits dans le serveur. L04 prend les mesures sur les géométries qualifiées. Le test du port de transfert injecte une autorité en mémoire.
