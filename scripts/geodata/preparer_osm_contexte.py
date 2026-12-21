#!/usr/bin/env python3
"""Prépare la voirie GeoData depuis un dossier Overpass acquis et vérifié."""

import argparse
from datetime import datetime
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from osm_contexte_fiche import MOTIF_BATI, MOTIF_OVERTURE, fiche_voirie
from osm_contexte_geometries import normaliser_voirie


FICHIERS = {
    "brutVoirie": ("voirie.osm.json", "voirie-osm.json"),
    "brutBati": ("bati.osm.json", "bati-osm.json"),
    "requeteVoirie": ("voirie.requete.overpassql", "voirie-requete.overpassql"),
    "requeteBati": ("bati.requete.overpassql", "bati-requete.overpassql"),
    "manifesteFournisseur": ("MANIFESTE.md", "manifeste-fournisseur.md"),
}
TAILLE_MAX = 200 * 1024 * 1024  # Plafond vectoriel de la chaîne d'import de référence.
OBJETS_MAX = 5_000
ATTRIBUTION = "© les contributeurs d'OpenStreetMap"
LICENCE = "Open Database License (ODbL) 1.0"
URL_LICENCE = "https://opendatacommons.org/licenses/odbl/1-0/"
SERVICE = "https://overpass-api.de/api/interpreter"


def empreinte(contenu):
    return sha256(contenu).hexdigest()


def lire_fichier(dossier, nom):
    chemin = dossier / nom
    if chemin.is_symlink() or not chemin.is_file() or chemin.stat().st_size > TAILLE_MAX:
        raise ValueError(f"Fichier attendu, local et borné : {nom}.")
    with chemin.open("rb") as fichier:
        contenu = fichier.read(TAILLE_MAX + 1)
    if not contenu or len(contenu) > TAILLE_MAX:
        raise ValueError(f"Taille de fichier invalide : {nom}.")
    return contenu


def lire_originaux(dossier, empreinte_inventaire):
    attendus = {nom for nom, _ in FICHIERS.values()}
    declaration = {}
    sommes = lire_fichier(dossier, "SHA256SUMS")
    if empreinte(sommes) != empreinte_inventaire:
        raise ValueError("Empreinte de l'inventaire différente de celle du dossier attesté.")
    for ligne in sommes.decode("utf-8").splitlines():
        resultat = re.fullmatch(r"([0-9a-f]{64})  ([A-Za-z0-9._-]+)", ligne)
        if resultat is None:
            raise ValueError("Ligne SHA256SUMS invalide.")
        somme, nom = resultat.groups()
        if nom not in attendus or nom in declaration:
            raise ValueError(f"Fichier inattendu ou en double dans SHA256SUMS : {nom}.")
        declaration[nom] = somme
    if set(declaration) != attendus:
        raise ValueError("Inventaire d'origine incomplet.")
    fichiers = {nom: lire_fichier(dossier, nom) for nom in declaration}
    if any(empreinte(contenu) != declaration[nom] for nom, contenu in fichiers.items()):
        raise ValueError("Les octets reçus et SHA256SUMS divergent.")
    return fichiers, sommes


def objet_sans_doublons(paires):
    objet = {}
    for cle, valeur in paires:
        if cle in objet:
            raise ValueError(f"Clé JSON en double : {cle}.")
        objet[cle] = valeur
    return objet


def constante_invalide(valeur):
    raise ValueError(f"Constante JSON non admise : {valeur}.")


def lire_reponse(contenu, base_le):
    reponse = json.loads(contenu.decode("utf-8"), object_pairs_hook=objet_sans_doublons,
                         parse_constant=constante_invalide)
    if not isinstance(reponse, dict) or reponse.get("version") != 0.6 or reponse.get("remark"):
        raise ValueError("Réponse Overpass incomplète ou invalide.")
    osm3s = reponse.get("osm3s")
    if not isinstance(osm3s, dict) or osm3s.get("timestamp_osm_base") != base_le:
        raise ValueError("Horodatage de la base OSM différent de la provenance demandée.")
    generateur = reponse.get("generator")
    if not isinstance(generateur, str) or not generateur.startswith("Overpass API "):
        raise ValueError("Identification du générateur Overpass absente.")
    if not isinstance(reponse.get("elements"), list):
        raise ValueError("Liste d'éléments Overpass absente.")
    return reponse


def lire_emprise(valeur):
    try:
        ouest, sud, est, nord = map(float, valeur.split(","))
    except ValueError as exc:
        raise argparse.ArgumentTypeError("Emprise attendue : ouest,sud,est,nord en WGS 84.") from exc
    bornes = (ouest, sud, est, nord)
    if not all(map(isfinite, bornes)) or not (-180 <= ouest < est <= 180 and -90 <= sud < nord <= 90):
        raise argparse.ArgumentTypeError("Emprise invalide en WGS 84.")
    return bornes


def verifier_requete(contenu, filtres, emprise):
    extrait = contenu.decode("utf-8")
    motifs = re.findall(r'\b(way|relation)\s*\[\s*"(highway|building)"\s*\]\s*\(([^()]*)\)', extrait)
    if [(type_objet, filtre) for type_objet, filtre, _ in motifs] != filtres:
        raise ValueError("Filtres Overpass différents du périmètre attesté.")
    ouest, sud, est, nord = emprise
    for _, _, bbox in motifs:
        if tuple(map(float, bbox.split(","))) != (sud, ouest, nord, est):
            raise ValueError("Emprise de requête Overpass différente de l'emprise demandée.")


def encoder(data):
    return (json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
                       allow_nan=False) + "\n").encode("utf-8")


def preparer(dossier, sortie, emprise, base_le, hypothese_crs, empreinte_inventaire, temoin=False):
    if sortie.exists() or sortie.is_symlink():
        raise ValueError("Le dossier de sortie existe déjà.")
    if not hypothese_crs.strip() or datetime.fromisoformat(base_le.replace("Z", "+00:00")).utcoffset() is None:
        raise ValueError("L'hypothèse de CRS et l'horodatage OSM avec fuseau sont requis.")
    originaux, sommes = lire_originaux(dossier, empreinte_inventaire)
    document = originaux["MANIFESTE.md"].decode("utf-8")
    if temoin:
        if "Témoin synthétique" not in document:
            raise ValueError("Le manifeste du témoin doit l'identifier comme synthétique.")
    elif any(preuve not in document for preuve in ("P.118", hypothese_crs, base_le, ATTRIBUTION, URL_LICENCE, SERVICE)):
        raise ValueError("La provenance demandée diverge du manifeste fournisseur.")
    verifier_requete(originaux["voirie.requete.overpassql"], [("way", "highway")], emprise)
    verifier_requete(originaux["bati.requete.overpassql"], [("way", "building"), ("relation", "building")], emprise)
    voirie = lire_reponse(originaux["voirie.osm.json"], base_le)
    bati = lire_reponse(originaux["bati.osm.json"], base_le)
    if bati["generator"] != voirie["generator"] or bati["elements"]:
        raise ValueError("Les extraits doivent partager le générateur et attester l'absence de bâti.")
    couche = normaliser_voirie(voirie)
    if not 0 < len(couche["features"]) <= OBJETS_MAX:
        raise ValueError("La voirie est vide ou au-delà de la borne de l'import de référence.")

    cle = "temoin-osm-voirie" if temoin else "osm-p118-voirie"
    provenance = {"baseLe": base_le, "emprise": list(emprise), "hypotheseCrs": hypothese_crs,
                  "attribution": ATTRIBUTION, "licence": LICENCE, "urlLicence": URL_LICENCE,
                  "service": SERVICE, "generateur": voirie["generator"]}
    statuts = {
        "voirie": {"etat": "preparee", "objets": len(couche["features"])},
        "bati": {"etat": "indisponible", "motif": MOTIF_BATI,
                 "preuve": "Requête building valide, réponse vide à la date de la base OSM."},
        "overture": {"etat": "non joue", "motif": MOTIF_OVERTURE,
                     "release": "2026-12-16.0", "schema": "v2.1.0"},
    }
    archives = {}
    with TemporaryDirectory(dir=sortie.parent, prefix=".osm-contexte-") as espace:
        lot = Path(espace) / "lot"
        (lot / "donnees").mkdir(parents=True)
        for role, (nom, suffixe) in FICHIERS.items():
            contenu = originaux[nom]
            somme = empreinte(contenu)
            fichier = f"donnees/{cle}-{somme}-{suffixe}"
            (lot / fichier).write_bytes(contenu)
            archives[role] = {"fichier": fichier, "empreinte": somme}
        chemin_sommes = f"donnees/{cle}-{empreinte(sommes)}-sha256sums.txt"
        (lot / chemin_sommes).write_bytes(sommes)
        manifeste = encoder({"format": "geodata-osm-contexte/1", "sourceRegistre": "GL-OSM",
                             "synthetique": temoin, "provenance": provenance, "statuts": statuts,
                             "archives": archives, "sommesFournisseur": {"fichier": chemin_sommes,
                                                                         "empreinte": empreinte(sommes)}})
        somme_manifeste = empreinte(manifeste)
        chemin_manifeste = f"donnees/{cle}-{somme_manifeste}-manifeste.json"
        (lot / chemin_manifeste).write_bytes(manifeste)
        archives["manifesteNormalise"] = {"fichier": chemin_manifeste, "empreinte": somme_manifeste}
        couche["provenanceGeoData"] = {"manifesteSha256": somme_manifeste, "sourceRegistre": "GL-OSM"}
        derive = encoder(couche)
        if len(derive) > TAILLE_MAX:
            raise ValueError("Dérivé au-delà du plafond de l'import de référence.")
        somme_derive = empreinte(derive)
        chemin_derive = f"donnees/{cle}-{somme_derive}.geojson"
        (lot / chemin_derive).write_bytes(derive)
        fiche = fiche_voirie(cle, provenance, chemin_derive, somme_derive, archives, temoin)
        nom_fiche = f"{cle}.json"
        (lot / nom_fiche).write_bytes(encoder(fiche))
        lot.rename(sortie)
    return {"fiche": nom_fiche, "manifestSha256": somme_manifeste, "geojsonSha256": somme_derive,
            "statuts": statuts}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--originaux", type=Path, required=True)
    parser.add_argument("--sortie", type=Path, required=True)
    parser.add_argument("--emprise", type=lire_emprise, required=True)
    parser.add_argument("--base-osm", required=True)
    parser.add_argument("--hypothese-crs", required=True)
    parser.add_argument("--empreinte-inventaire", required=True, help="SHA-256 de SHA256SUMS après vérification du dossier reçu")
    parser.add_argument("--temoin-synthetique", action="store_true")
    args = parser.parse_args()
    try:
        resultat = preparer(args.originaux, args.sortie, args.emprise, args.base_osm, args.hypothese_crs,
                            args.empreinte_inventaire, args.temoin_synthetique)
    except (OSError, ValueError) as exc:
        parser.exit(1, f"Préparation OSM refusée. {exc}\n")
    print(json.dumps(resultat, ensure_ascii=False))


if __name__ == "__main__":
    main()
