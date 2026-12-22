"""Conversion des axes d'une réponse Overpass JSON (out body; >; out skel).

La fenêtre de sélection appartient à la requête archivée. Les nœuds des voies
peuvent être extérieurs à cette fenêtre : les axes restent entiers, dans
l'ordre source, sans interpolation, reprojection ou simplification.
"""

import math
import re

# La balise OSM width utilise les mètres par défaut ; une largeur métrique
# simple peut aussi porter l'unité « m ». Aucune autre expression n'est évaluée.
# https://github.com/openstreetmap/id-tagging-schema/blob/main/data/fields/width.json
# Absente ou non interprétable, la largeur a un seul motif, « non-evaluee » : celui que
# l'indicateur de la fiche inscrit (motifSiAbsente), pour que propriété et indicateur
# disent la même chose.
LARGEUR_METRIQUE = re.compile(r"([0-9]+(?:\.[0-9]+)?)(?: ?m)?")


def largeur_voie(width):
    if width is None:
        return None, "non-evaluee"
    lecture = LARGEUR_METRIQUE.fullmatch(width.strip()) if isinstance(width, str) else None
    if lecture is None:
        return None, "non-evaluee"
    valeur = float(lecture.group(1))
    if not math.isfinite(valeur) or valeur <= 0:
        return None, "non-evaluee"
    return valeur, None


def id_valide(valeur):
    return type(valeur) is int and valeur > 0


def position_noeud(noeud):
    lon, lat = noeud.get("lon"), noeud.get("lat")
    if not (type(lon) in (int, float) and -180 <= lon <= 180
            and type(lat) in (int, float) and -90 <= lat <= 90):
        raise ValueError(f"Nœud OSM {noeud['id']} : position WGS84 invalide.")
    return lon, lat


def indexer_elements(reponse):
    if not isinstance(reponse, dict) or not isinstance(reponse.get("elements"), list):
        raise ValueError("Réponse Overpass JSON avec une liste d'éléments attendue.")
    if reponse.get("remark"):
        raise ValueError("Réponse Overpass signalée incomplète ou en erreur (remark).")
    noeuds, voies = {}, {}
    for element in reponse["elements"]:
        if not isinstance(element, dict):
            raise ValueError("Élément OSM invalide.")
        type_element, identifiant = element.get("type"), element.get("id")
        if type_element not in ("node", "way") or not id_valide(identifiant):
            raise ValueError("Nœud ou voie avec identifiant OSM positif attendu.")
        index = noeuds if type_element == "node" else voies
        if identifiant in index:
            raise ValueError(f"Élément OSM en double : {type_element}/{identifiant}.")
        index[identifiant] = position_noeud(element) if type_element == "node" else element
    return noeuds, voies


def normaliser_voie(voie, noeuds):
    code = f"way/{voie['id']}"
    tags = voie.get("tags")
    highway = tags.get("highway") if isinstance(tags, dict) else None
    if not isinstance(highway, str) or not highway.strip() or not highway.isprintable():
        raise ValueError(f"Voie OSM {code} : balise highway absente ou invalide.")
    references = voie.get("nodes")
    if not isinstance(references, list) or len(references) < 2:
        raise ValueError(f"Voie OSM {code} : deux références de nœuds au moins.")
    positions = []
    for reference in references:
        if not id_valide(reference):
            raise ValueError(f"Voie OSM {code} : référence de nœud invalide.")
        if reference not in noeuds:
            raise ValueError(f"Voie OSM {code} : nœud référencé {reference} absent.")
        positions.append(noeuds[reference])
    if all(position == positions[0] for position in positions):
        raise ValueError(f"Voie OSM {code} : axe dégénéré.")
    largeur, motif = largeur_voie(tags.get("width"))
    return {
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": [list(position) for position in positions]},
        "properties": {"code": code, "highway": highway, "largeur_m": largeur, "motif_largeur": motif},
    }


def normaliser_voirie(reponse):
    """Renvoie les axes GeoJSON triés par ID OSM, ou refuse le lot (ValueError)."""
    noeuds, voies = indexer_elements(reponse)
    if not voies:
        raise ValueError("L'extrait ne contient aucune voie à publier.")
    return {
        "type": "FeatureCollection",
        "features": [normaliser_voie(voies[identifiant], noeuds) for identifiant in sorted(voies)],
    }
