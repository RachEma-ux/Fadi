"""Contrôle de gel et de traçabilité. Les entrées restent hors du bundle web."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

MANIFEST = "34f0e8763de6f8d083d9d126de4e98ff5576869859ff115c57e8cdbd27eff177"
PLAN = "5617f47a3eeb44f71859d2a455512680a25c369130bc2c17dbc1ba425eb40366"
INDEX = "94a9959689bd900163ac341b931529685e82131fc145ee3247fc3f1179276257"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def pinned(path, digest):
    data = path.read_bytes()
    check(hashlib.sha256(data).hexdigest() == digest, f"Empreinte différente pour {path.name}")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="répertoire des trois références de la PR 787")
    parser.add_argument("--html", type=Path, help="original binaire de la maquette v1")
    args = parser.parse_args()
    manifest = json.loads(pinned(args.directory / "Fadi-05-Reference-Manifest.json", MANIFEST))
    plan = pinned(args.directory / "Fadi-05-Plan-Implementation.md", PLAN).decode()
    pinned(args.directory / "Fadi-05-Index.md", INDEX)
    ids = [board["id"] for board in manifest["boards"]]
    check(ids == re.findall(r"^\| (P\d\d) \|", plan, re.M), "Discordance matrice des planches")
    tabs = {tab["label"] for tab in manifest["navigation"]}
    check(all(board["tab"] in tabs for board in manifest["boards"]), "Onglet inconnu")
    metrics = {
        "onglets": len(tabs), "planches": len(ids), "familles": len(manifest["analysisFamilies"]),
        "modes": len(manifest["modes"]), "vues": len(manifest["views"]),
        "familles GDE": len(manifest["gdeFamilyReference"]["families"]),
        "images": len(manifest["assets"]), "polices": len(manifest["fonts"]),
        "tailles": len(manifest["acceptanceViewports"]),
    }
    print(json.dumps(metrics, ensure_ascii=False))
    if args.html:
        data = pinned(args.html, manifest["source"]["sha256"])
        check(len(data) == manifest["source"]["bytes"], "Taille HTML différente")
        print(f"HTML vérifié ({len(data)} octets)")
    else:
        print("Inventaire seul. Fournir --html pour vérifier le binaire.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
