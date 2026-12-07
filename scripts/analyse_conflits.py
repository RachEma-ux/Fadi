"""Publish one merge-conflict check per open PR head, using only Git objects."""
import html
import itertools
import json
import os
import re
import subprocess
from collections import defaultdict
from pathlib import Path

NAME = "Analyse des conflits"


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def merge(left, right):
    proc = subprocess.run(
        ["git", "merge-tree", "--write-tree", "--name-only", "-z", left, right],
        stdout=subprocess.PIPE, check=False,
    )
    if proc.returncode not in (0, 1):
        raise RuntimeError("git merge-tree indisponible")
    fields = proc.stdout.split(b"\0")
    if not re.fullmatch(rb"[0-9a-f]{40}|[0-9a-f]{64}", fields[0]) or b"" not in fields[1:]:
        raise RuntimeError("Réponse git merge-tree indisponible")
    tree = fields[0].decode("ascii")
    if proc.returncode == 0:
        return tree, []
    # With -z the empty field separates conflicting paths from Git messages.
    paths = [p.decode("utf-8", "replace") for p in fields[1:fields.index(b"", 1)]]
    if not paths:
        raise RuntimeError("Liste de conflits indisponible")
    return tree, paths


def analyse(base, heads):
    rows = {n: [] for n in heads}
    blocked = set()
    integrated = {}
    for n, head in heads.items():
        tree, paths = merge(base, head)
        if paths:
            blocked.add(n)
            rows[n].append((f"main × #{n}", paths))
        else:
            integrated[n] = git("-c", "user.name=Simulation", "-c", "user.email=ci@localhost",
                                "commit-tree", tree, "-p", base, "-p", head, "-m", "Simulation")
    for a, b in itertools.combinations(integrated, 2):
        _, paths = merge(integrated[a], integrated[b])
        if paths:
            for n in (a, b):
                rows[n].append((f"#{a} × #{b}", paths))
    return rows, blocked


def solution(path):
    if path.endswith("/registre-sandbox.test.ts"):
        return "Conserver les contrôles des deux outils, recompter les entrées du registre fusionné et exécuter les tests du catalogue."
    if path.endswith("/panneaux-objets.tsx"):
        return "Réconcilier les imports et les usages des deux panneaux, conserver chaque type utilisé, puis exécuter npm run typecheck."
    if path.endswith((".ts", ".tsx")):
        return "Réconcilier les blocs TypeScript des deux versions, puis vérifier les types et les tests concernés."
    if path.endswith(".css"):
        return "Comparer les sélecteurs concurrents, préserver les styles attendus et vérifier le rendu."
    if path.endswith(".md"):
        return "Réconcilier les deux contributions et vérifier les références du document."
    return "Comparer les deux versions à leur base commune, résoudre le bloc signalé et tester les usages concernés."


def report(n, base, heads, rows, blocked):
    conclusion = "failure" if n in blocked else "success"
    title = "Conflit avec main" if n in blocked else (
        "Compatible avec main · avertissement entre PR" if rows[n] else "Compatible avec main")
    lines = [f"PR #{n} · tête `{heads[n]}` · main `{base}`",
             "", "| Étape conflictuelle | Conflit | Solution proposée |", "|---|---|---|"]
    for pair, paths in rows[n]:
        for path in paths:
            safe = html.escape(ascii(path)[1:-1] if not path.isprintable() else path).replace("|", "&#124;").replace("`", "&#96;")
            lines.append(f"| 2. Fusion du code | {pair} · <code>{safe}</code> | {solution(path)} |")
    if not rows[n]:
        lines.append("| — | Aucun conflit Git détecté dans les comparaisons effectuées. | Aucune résolution Git nécessaire. |")
    if n in blocked:
        lines.append("\nComparaisons entre PR suspendues jusqu’à résolution du conflit avec main.")
    elif blocked:
        lines.append("\nPR exclues des paires car en conflit avec main : " + ", ".join(f"#{i}" for i in sorted(blocked)))
    return conclusion, title, "\n".join(lines)


def api(path, *, method="GET", payload=None, paginate=False):
    cmd = ["gh", "api", "--method", method, path]
    if paginate:
        cmd.extend(["--paginate", "--slurp"])
    if payload is not None:
        cmd.extend(["--input", "-"])
    return json.loads(subprocess.check_output(cmd, input=json.dumps(payload) if payload is not None else None, text=True))


def tetes_inchangees(heads, lues):
    """Split PR heads into those still current and those replaced while reading.

    A replaced head has its own newer run queued (pull_request synchronize), so it is not analysed here.
    """
    gardees = {n: h for n, h in heads.items() if lues.get(n) == h}
    remplacees = {n: h for n, h in heads.items() if lues.get(n) != h}
    return gardees, remplacees


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    root = f"repos/{repo}"
    base = git("rev-parse", "HEAD")
    pages = api(root + "/pulls?base=main&state=open&per_page=100", paginate=True)
    heads = {pr["number"]: pr["head"]["sha"] for page in pages for pr in page}
    groups = defaultdict(list)
    for n, head in heads.items():
        groups[head].append(n)
    checks = {}
    results = {}
    url = f"{os.environ['GITHUB_SERVER_URL']}/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']}"
    unavailable = ("failure", "Analyse indisponible", f"Base main `{base}`. Consulter le journal du workflow.")
    try:
        for head in groups:
            checks[head] = api(root + "/check-runs", method="POST", payload={
                "name": NAME, "head_sha": head, "status": "in_progress", "details_url": url,
                "output": {"title": "Analyse en cours", "summary": f"Base main `{base}`."},
            })["id"]
        if not heads:
            return
        git("fetch", "--no-tags", "origin", *[f"+refs/pull/{n}/head:refs/analyse/{n}" for n in heads])
        # A head pushed while reading is left to its own newer run instead of failing every head (07.12.2026).
        lues = {n: git("rev-parse", f"refs/analyse/{n}") for n in heads}
        heads, remplacees = tetes_inchangees(heads, lues)
        for head in {h for h in remplacees.values() if h not in heads.values()}:
            results[head] = ("neutral", "Tête remplacée pendant l'analyse",
                             f"Base main `{base}`. Une nouvelle tête a été poussée ; son propre run publie l'analyse.")
        if not heads:
            return
        rows, blocked = analyse(base, heads)
        if api(root + "/git/ref/heads/main")["object"]["sha"] != base:
            # The push run of the new main republishes every head: no failure on unrelated PRs (07.12.2026).
            for head in groups:
                results[head] = ("neutral", "main a changé pendant l'analyse",
                                 f"Base main `{base}` dépassée ; le run du nouveau main republie l'analyse.")
            return
        for head, numbers in groups.items():
            numbers = [n for n in numbers if n in heads]
            if not numbers:
                continue
            reports = [report(n, base, heads, rows, blocked) for n in numbers]
            state, title, _ = max(reports, key=lambda r: (r[0] == "failure", "avertissement" in r[1]))
            results[head] = state, title, "\n\n".join(r[2] for r in reports)
    finally:
        publish_errors = []
        for head, check in checks.items():
            state, title, summary = results.get(head, unavailable)
            if len(summary.encode()) > 60000:
                summary = summary.encode()[:59000].decode("utf-8", "ignore") + "\n\nListe tronquée."
            with Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a") as output:
                output.write(f"### {title}\n\n{summary}\n\n")
            try:
                api(f"{root}/check-runs/{check}", method="PATCH", payload={
                    "status": "completed", "conclusion": state,
                    "output": {"title": title, "summary": summary},
                })
            except subprocess.CalledProcessError:
                publish_errors.append(head)
        if publish_errors:
            raise RuntimeError("Publication indisponible sur " + ", ".join(publish_errors))


if __name__ == "__main__":
    main()
