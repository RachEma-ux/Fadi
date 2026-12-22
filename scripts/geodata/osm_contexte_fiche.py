"""Assemble la fiche GeoData de voirie OSM à partir du lot Overpass vérifié."""

from collections.abc import Mapping, Sequence
import re


_ARCHIVES = (
    "brutVoirie", "brutBati", "requeteVoirie", "requeteBati",
    "manifesteFournisseur", "inventaireFournisseur", "manifesteNormalise",
)
_USAGES = (
    "consultation", "stockage", "calcul", "tuiles",
    "commercial", "partage", "telechargement", "export",
)
_LICENCE_OSM = "Open Database License (ODbL) 1.0"
_URL_LICENCE_OSM = "https://opendatacommons.org/licenses/odbl/1-0/"
_ATTRIBUTION_OSM = "© les contributeurs d'OpenStreetMap"
_EMPREINTE = re.compile(r"[0-9a-f]{64}")
_CHEMIN = re.compile(r"donnees/[A-Za-z0-9][A-Za-z0-9._/-]{0,191}")
_DERIVE = re.compile(r"donnees/[a-z0-9-]+\.geojson")
MOTIF_BATI = "couverture source absente sur l’emprise"
MOTIF_BATI_HORS_PERIMETRE = "présent dans la source, hors du périmètre de ce lot (aucune couche bâtie préparée)"
MOTIFS_BATI = (MOTIF_BATI, MOTIF_BATI_HORS_PERIMETRE)
MOTIF_OVERTURE = "non joué, lecteur Parquet absent"


def _texte(objet: Mapping[str, object], champ: str) -> str:
    valeur = objet.get(champ)
    if not isinstance(valeur, str) or not valeur.strip():
        raise ValueError(f"Métadonnée absente ou vide ({champ}).")
    return valeur


def _piece(chemin: str, empreinte: str) -> dict[str, str]:
    if not _CHEMIN.fullmatch(chemin) or ".." in chemin or any(
        segment in ("", ".") for segment in chemin.split("/")
    ):
        raise ValueError("Le chemin de la pièce doit être relatif au dossier de données.")
    if not _EMPREINTE.fullmatch(empreinte):
        raise ValueError("L’empreinte SHA-256 de la pièce est invalide.")
    return {"fichier": chemin, "empreinte": empreinte}


def _emprise(valeur: object) -> list[float]:
    if not isinstance(valeur, Sequence) or len(valeur) != 4 or any(
        type(coordonnee) not in (int, float) for coordonnee in valeur
    ):
        raise ValueError("L’emprise doit contenir quatre coordonnées WGS 84.")
    ouest, sud, est, nord = valeur
    if not (-180 <= ouest < est <= 180 and -90 <= sud < nord <= 90):
        raise ValueError("L’emprise WGS 84 est vide, inversée ou hors domaine.")
    return [ouest, sud, est, nord]


def fiche_voirie(
    cle: str,
    provenance: Mapping[str, object],
    fichier_derive: str,
    empreinte_derive: str,
    archives: Mapping[str, Mapping[str, object]],
    synthetique: bool,
    motif_bati: str = MOTIF_BATI,
) -> dict[str, object]:
    """Construit la seule fiche importable. L'appelant contrôle les octets du lot.

    `motif_bati` dit l'état du bâti dans la source (absent, ou présent hors du périmètre du lot) : la fiche ne décrit
    jamais que la voirie.
    """
    if motif_bati not in MOTIFS_BATI:
        raise ValueError("État du bâti non reconnu.")
    if type(synthetique) is not bool or cle != (
        "temoin-osm-voirie" if synthetique else "osm-p118-voirie"
    ):
        raise ValueError("La clé de fiche doit correspondre au caractère synthétique déclaré.")
    if not _DERIVE.fullmatch(fichier_derive):
        raise ValueError("Le fichier importé doit être un GeoJSON sous donnees/.")
    derive = _piece(fichier_derive, empreinte_derive)
    if set(archives) != set(_ARCHIVES):
        raise ValueError("Les sept pièces d’archive doivent être déclarées.")
    pieces = {
        label: _piece(_texte(archives[label], "fichier"), _texte(archives[label], "empreinte"))
        for label in _ARCHIVES
    }
    if len({fichier_derive, *(piece["fichier"] for piece in pieces.values())}) != len(pieces) + 1:
        raise ValueError("Les chemins des archives et du dérivé doivent être distincts.")

    source = {
        champ: _texte(provenance, champ) for champ in (
            "baseLe", "hypotheseCrs", "attribution", "licence", "urlLicence", "service", "generateur"
        )
    }
    if (source["licence"], source["urlLicence"], source["attribution"]) != (
        _LICENCE_OSM, _URL_LICENCE_OSM, _ATTRIBUTION_OSM
    ):
        raise ValueError("La licence ou l’attribution ne correspond pas au lot OSM attesté.")

    emprise = _emprise(provenance.get("emprise"))
    ouest, sud, est, nord = emprise
    titre = "Voirie OSM (témoin synthétique)" if synthetique else "Voirie autour de P.118 (OpenStreetMap)"
    date_base = source["baseLe"]
    return {
        "cle": cle,
        "titre": titre,
        "producteur": _ATTRIBUTION_OSM.removeprefix("© "),
        "theme": "infrastructures",
        "couverture": f"Fenêtre Overpass en WGS 84 ({ouest}, {sud}, {est}, {nord}).",
        "description": (
            "Voies portant la propriété highway, reprises en entier depuis la réponse Overpass. "
            "Les nœuds de ces voies peuvent sortir de la fenêtre de requête. "
            f"Le cadrage de l'acquisition repose sur {source['hypotheseCrs']}. "
            f"Bâti, {motif_bati}. Overture, {MOTIF_OVERTURE}."
        ),
        "provenance": {**source, "emprise": emprise},
        "origine": pieces["brutVoirie"],
        "archives": pieces,
        "version": {
            "libelle": f"OpenStreetMap, base au {date_base}",
            "url": source["service"],
            **derive,
            "periode": date_base,
            "licence": source["licence"],
            "attribution": source["attribution"],
            # ODbL 1.0 autorise ces usages sous les conditions enregistrées ci-dessous.
            "droits": {usage: "autorise" for usage in _USAGES},
            "precision": None,
            "synthetique": synthetique,
            "conditions": (
                f"{source['licence']} ({source['urlLicence']}). "
                f"Attribution obligatoire « {source['attribution']} ». "
                "Toute base dérivée redistribuée reste soumise à l’ODbL 1.0. "
                f"Acquisition par {source['generateur']} sur la base du {date_base}. "
                f"Fenêtre WGS 84 ({ouest}, {sud}, {est}, {nord}), cadrée avec {source['hypotheseCrs']}. "
                f"Le manifeste qualifié porte l’empreinte {pieces['manifesteNormalise']['empreinte']}."
            ),
        },
        "couche": {
            "titre": titre,
            "description": "Voies OpenStreetMap. Une largeur absente ou non interprétable reste non évaluée.",
            "niveau": None,
            "champCode": "code",
            "champNom": None,
            "proprietesExposees": ["code", "highway", "largeur_m", "motif_largeur"],
            "styleDefaut": {"mode": "simple", "couleur": "#2b8cbe"},
        },
        "indicateurs": [{
            "propriete": "largeur_m",
            "titre": "Largeur de la voie",
            "unite": "m",
            "periode": date_base,
            "denominateur": None,
            "description": "Largeur explicitement renseignée dans la source OpenStreetMap.",
            "motifSiAbsente": "non-evaluee",
        }],
        "superficie": False,
    }
