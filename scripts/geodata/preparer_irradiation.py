#!/usr/bin/env python3
"""
Irradiation solaire du Maroc depuis NASA POWER v10 (E15) — script hors application :

    python3 scripts/geodata/preparer_irradiation.py [--sortie <dossier>]

Climatologie 2001–2020 en heure solaire (zarr public `power_syn1deg_climatology_temporal_lst`), sur la maille native de 1° :
aucun rééchantillonnage, aucune valeur comblée. Sortie : `<sortie>/donnees/nasa-power-mar-irradiation.tif` (GeoTIFF EPSG:4326)
et sa fiche. Bandes, base 1 :
  1        irradiation globale annuelle, sol horizontal, kWh/m² (somme des mois) : la seule que montre la carte ;
  2–289    rayonnement global, W/m², mois m (0–11), heure h (0–23) : bande 2 + 24 m + h ;
  290–577  rayonnement diffus, W/m², même ordre.
L'heure h couvre [h, h + 1[ dans l'heure du fuseau nautique de la maille (UTC + ⌊(longitude + 7,5) / 15⌋) : contrôlé ici par
le midi solaire du rayonnement, à un quart d'heure près.
Dépendances : `pip install rasterio numpy numcodecs`.
"""
import argparse
import concurrent.futures
import hashlib
import json
import math
import os
import sys
import urllib.request

import numcodecs
import numpy as np
import rasterio
from rasterio.transform import from_bounds

RACINE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
CLE = "nasa-power-mar-irradiation"
BASE = "https://nasa-power.s3.us-west-2.amazonaws.com/syn1deg/temporal/power_syn1deg_climatology_temporal_lst.zarr"
OUEST, SUD, EST, NORD = -18, 20, 0, 37
NODATA = -9999.0
JOURS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]


def lire(chemin):
    return urllib.request.urlopen(f"{BASE}/{chemin}", timeout=300).read()


def variable(meta, nom):
    """Valeurs (13 pas, latitude croissante, longitude croissante) de l'emprise ; le 13e pas est la moyenne annuelle."""
    z, attributs = meta[nom + "/.zarray"], meta[nom + "/.zattrs"]
    if attributs["units"] != "W m-2" or attributs["status"] != "official" or z["shape"] != [13, 180, 360]:
        sys.exit(f"{nom} : forme, unité ou statut inattendus")
    h, l = z["chunks"][1:]
    sortie = np.full((13, 180, 360), np.nan, "float64")
    for i in range((SUD + 90) // h, (NORD + 89) // h + 1):
        for j in range((OUEST + 180) // l, (EST + 179) // l + 1):
            octets = numcodecs.get_codec(z["compressor"]).decode(lire(f"{nom}/0.{i}.{j}"))
            for f in reversed(z["filters"] or []):
                octets = numcodecs.get_codec(f).decode(octets)
            sortie[:, i * h:(i + 1) * h, j * l:(j + 1) * l] = np.frombuffer(octets, z["dtype"]).reshape(z["chunks"])
    return sortie[:, SUD + 90:NORD + 90, OUEST + 180:EST + 180]


def controler_heures(global_h):
    """Midi solaire moyen de l'année, lu dans les valeurs, comparé à celui de la convention annoncée."""
    heures = np.arange(24)[:, None, None] + 0.5
    annee = global_h.mean(axis=1)
    lu = (annee * heures).sum(axis=0) / annee.sum(axis=0)
    for j in range(lu.shape[1]):
        lon = OUEST + j + 0.5
        attendu = 12 - lon / 15 + math.floor((lon + 7.5) / 15)
        if abs(np.median(lu[:, j]) - attendu) > 0.25:
            sys.exit(f"Convention horaire non retrouvée à {lon}° : {np.median(lu[:, j]):.2f} h au lieu de {attendu:.2f} h")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--sortie", default=os.path.join(RACINE, "docs", "geodata", "sources"))
    a = p.parse_args()
    meta = json.loads(lire(".zmetadata"))["metadata"]
    noms = [f"ALLSKY_SFC_SW_{k}_{h:02d}" for k in ("DWN", "DIFF") for h in range(24)] + ["ALLSKY_SFC_SW_DWN"]
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        v = np.array(list(ex.map(lambda n: variable(meta, n), noms)))
    global_h, diffus_h, moyen = v[:24, :12], v[24:48, :12], v[48, :12]
    if np.isnan(v).any():
        sys.exit("Valeur absente dans l'emprise")
    if np.abs(global_h.mean(axis=0) - moyen).max() > 0.05:
        sys.exit("Les 24 heures ne redonnent pas la moyenne du mois")
    controler_heures(global_h)
    annuel = sum(global_h[:, m].sum(axis=0) * JOURS[m] for m in range(12)) / 1000
    bandes = np.array([annuel] + [x[h, m] for x in (global_h, diffus_h) for m in range(12) for h in range(24)])[:, ::-1]

    os.makedirs(os.path.join(a.sortie, "donnees"), exist_ok=True)
    fichier = f"donnees/{CLE}.tif"
    chemin = os.path.join(a.sortie, fichier)
    with rasterio.open(chemin, "w", driver="GTiff", width=EST - OUEST, height=NORD - SUD, count=len(bandes), dtype="float32", crs="EPSG:4326",
                       transform=from_bounds(OUEST, SUD, EST, NORD, EST - OUEST, NORD - SUD), nodata=NODATA, compress="deflate", interleave="pixel") as d:
        d.write(bandes.astype("float32"))
    fiche = {
        "cle": CLE,
        "titre": "Irradiation solaire au Maroc (NASA POWER)",
        "description": "NASA POWER v10, climatologie SYN1deg en heure solaire : rayonnement au sol sous tout ciel, sur la maille d'origine de 1°. La carte montre l'irradiation globale annuelle reçue par un sol horizontal ; le fichier porte aussi les moyennes par mois et par heure solaire, global et diffus. Valeur régionale, pas une mesure du lieu.",
        "producteur": "NASA Langley Research Center, projet POWER (Prediction Of Worldwide Energy Resources)",
        "theme": "climat",
        "couverture": "Maroc (mailles de 1° entre 18° O et 0°, 20° N et 37° N, pays voisins et mer compris)",
        "version": {
            "libelle": "v10.0.0 du " + meta[".zattrs"]["date_created"][:10],
            "url": None,
            "fichier": fichier,
            "empreinte": hashlib.sha256(open(chemin, "rb").read()).hexdigest(),
            "periode": "Moyenne 2001–2020",
            "licence": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
            "attribution": "NASA POWER v10, NASA Langley Research Center",
            "droits": {u: "autorise" for u in ["consultation", "stockage", "calcul", "tuiles", "commercial", "partage", "telechargement", "export"]},
            "precision": "Maille d'origine de 1° (environ 100 km), sans rééchantillonnage ; estimation par satellite et modèle",
            "synthetique": False,
            "conditions": "CC BY 4.0 : réutilisation libre, y compris commerciale, avec attribution de la source.",
        },
        "couche": {
            "titre": "Irradiation solaire au Maroc (NASA POWER)",
            "description": "Irradiation globale annuelle, sol horizontal",
            "niveau": None,
            "champCode": "code",
            "champNom": None,
            "proprietesExposees": [],
            "styleDefaut": {"mode": "raster"},
            "raster": {"unite": "kWh/m²/an", "grandeur": "Irradiation globale annuelle, sol horizontal", "palette": "energie"},
        },
        "indicateurs": [],
        "superficie": False,
    }
    with open(os.path.join(a.sortie, f"{CLE}.json"), "w", encoding="utf-8") as f:
        f.write(json.dumps(fiche, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"cle": CLE, "empreinte": fiche["version"]["empreinte"], "bandes": len(bandes), "min": round(float(annuel.min())), "max": round(float(annuel.max()))}))


if __name__ == "__main__":
    main()
