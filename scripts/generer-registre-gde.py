"""Projeter le CSV de l'audit partagé sur les champs lus par Studio 05."""
import csv
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / "Studio/Fadi-Studio-V3-Matrice-GDE.csv"
destination = root / "apps/web/src/modules/studio/analyse-sites/registre-gde.json"
with source.open(encoding="utf-8-sig", newline="") as fichier:
    registre = [{
        "famille": f"{row['domaine_exact']} — {row['famille_exacte']}",
        "producteur": row["compute_observe_ou_limite"],
        "prerequis": row["conditions_activation_documentaires"],
        "vue2D": row["rendu_2d"],
        "vue3D": row["rendu_3d"],
        "qualification": row["statut_audit"],
        "preuve": row["preuve_qualification"],
    } for row in csv.DictReader(fichier, delimiter=";")]
destination.write_text(json.dumps(registre, ensure_ascii=False, indent=2) + "\n")
