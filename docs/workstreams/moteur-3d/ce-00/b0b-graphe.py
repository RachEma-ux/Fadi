# Graphe des dépendances entre composants CE-00 (B0b). Lecture seule : lit les imports statiques et dynamiques.
import json, os, re, sys
racine = sys.argv[1]; comp = json.load(open(sys.argv[2]))
fichier_vers = {f: k for k, fs in comp.items() for f in fs}
paquets = {"@parcours/sandbox-planche-model": "packages/sandbox-planche-model/src/", "@parcours/atelier-model": "packages/atelier-model/src/",
           "@parcours/geometry-exact": "packages/geometry-exact/src/", "@parcours/core-geometry": "packages/core-geometry/src/",
           "@parcours/domain-model": "packages/domain-model/src/", "@parcours/geodata-model": "packages/geodata-model/src/"}
rx = re.compile(r'''(?:from\s+|import\s*\(\s*|new URL\(\s*|import\s+)["']([^"']+)["']''')
def resoudre(src, spec):
    if not spec.startswith("."): return None
    base = os.path.normpath(os.path.join(os.path.dirname(src), spec))
    base = re.sub(r"\.js$", "", base)
    for ext in ("", ".ts", ".tsx", ".js", "/index.ts"):
        if os.path.isfile(os.path.join(racine, base + ext)): return base + ext
    return None
aretes = {}; externes = {}
for k, fs in comp.items():
    for f in fs:
        txt = open(os.path.join(racine, f), encoding="utf-8").read()
        for spec in rx.findall(txt):
            cible = resoudre(f, spec)
            if cible and cible in fichier_vers and fichier_vers[cible] != k:
                aretes.setdefault((k, fichier_vers[cible]), set()).add(os.path.basename(cible))
            elif not spec.startswith(".") and not spec.startswith("node:"):
                nom = "/".join(spec.split("/")[:2]) if spec.startswith("@") else spec.split("/")[0]
                externes.setdefault(k, set()).add(nom)
print("## Arêtes internes (composant -> composant : fichiers importés)")
for (a, b), fs in sorted(aretes.items()): print(f"{a} -> {b} : {', '.join(sorted(fs))}")
print("## Dépendances de paquets par composant")
for k in comp:
    print(f"{k} : {', '.join(sorted(externes.get(k, []))) or '—'}")
print("## Appelants (fichiers hors composant qui importent un fichier du composant ; tests exclus)")
import subprocess
tous = subprocess.run(["git", "-C", racine, "ls-files", "apps/*/src/*", "packages/*/src/*"], capture_output=True, text=True).stdout.split()
tous = [f for f in tous if re.search(r"\.(ts|tsx|mjs)$", f) and not re.search(r"\.test\.|/e2e/", f)]
appelants = {}
for f in tous:
    txt = open(os.path.join(racine, f), encoding="utf-8").read()
    for spec in rx.findall(txt):
        cible = resoudre(f, spec)
        if cible and cible in fichier_vers and fichier_vers.get(f) != fichier_vers[cible]:
            appelants.setdefault(fichier_vers[cible], set()).add(f)
for k in comp:
    fs = sorted(appelants.get(k, []))
    print(f"{k} ({len(fs)}) : {', '.join(fs) or '—'}")
