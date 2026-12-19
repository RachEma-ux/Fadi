# Plan d’exécution ASP-L00

1. Récupérer les trois références à la tête immuable de la PR #787. Comparer leurs octets aux pièces fournies. Comparer les 34 identifiants de planches à la matrice du plan.
2. Monter la copie privée du HTML puis lancer le vérificateur avec son chemin. Exiger une taille de 14 622 784 octets et le SHA-256 `d958710fc9c2dd3197726e19ea38be4f4dcba026cc507aed3248e8072cd8e9d8`.
3. Capturer l’original hors réseau, après chargement des polices et des ressources. Consigner navigateur, DPR, langue, journal d’erreurs, état du globe et sélection. Couvrir les 42 couples définis par le manifeste. Conserver séparément les captures de l’original et celles du candidat.
4. Comparer les mesures et les pixels à contexte égal. Reporter les écarts par région, examiner le seuil de 0,5 % et vérifier la tolérance de 1 px des géométries desktop fixes (§13.1). Tester aussi à ±1 px des sept points de rupture prescrits. Recueillir la revue de conception.
5. Mesurer les budgets initiaux avec appareil et réseau identifiés. Contrôles en cache disponibles en 2 s, temps de trame p95 au plus 33 ms sur ordinateur et 50 ms sur téléphone, absence de croissance continue des ressources après 20 ouvertures/fermetures. Transmettre les résultats à L15.
6. Relier les écarts aux lots concernés et remettre le dossier au superviseur pour la revue J0.

## Commande reproductible depuis la racine du dépôt

```bash
git fetch origin refs/pull/787/head
ref=6ec477c46e219a3e4575c14dc82fd49a00d36d7d
dir=$(mktemp -d)
git archive "$ref" 'Studio/05 Analyse de sites de projets' | tar -x -C "$dir"
python3 docs/workstreams/studio05/ASP-L00/verifier.py "$dir/Studio/05 Analyse de sites de projets"
# Lorsque le HTML original est monté, ajouter --html "/chemin/vers/la-maquette.html".
```
