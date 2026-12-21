"""Tests hors réseau sur un témoin Overpass synthétique étiqueté comme tel."""

import math
import unittest

from osm_contexte_geometries import normaliser_voirie


def noeud(identifiant, lon, lat):
    return {"type": "node", "id": identifiant, "lon": lon, "lat": lat}


def voie(identifiant=10, references=(2, 1, 3), **tags):
    return {
        "type": "way", "id": identifiant, "nodes": list(references),
        "tags": {"highway": "residential", **tags},
    }


def reponse(*voies):
    return {
        "generator": "Témoin synthétique",
        "elements": [*voies, noeud(1, 10, 30.5), noeud(2, 9, 30), noeud(3, 11, 31)],
    }


class OSMContexteTest(unittest.TestCase):
    def test_axes_entiers_ordre_des_references_et_tri_stable(self):
        premier = voie(10, highway="path")
        dernier = voie(20, (1, 2, 1), highway="raceway")
        geojson = normaliser_voirie(reponse(dernier, premier))
        self.assertEqual(geojson, normaliser_voirie(reponse(premier, dernier)))
        self.assertEqual(geojson, {"type": "FeatureCollection", "features": [
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": [[9, 30], [10, 30.5], [11, 31]]},
                "properties": {"code": "way/10", "highway": "path", "largeur_m": None, "motif_largeur": "non-publiee"},
            }, {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": [[10, 30.5], [9, 30], [10, 30.5]]},
                "properties": {"code": "way/20", "highway": "raceway", "largeur_m": None, "motif_largeur": "non-publiee"},
            },
        ]})

    def test_largeur_publishable_en_metres(self):
        for texte in ("3.5", "3.5 m", "3.5m"):
            with self.subTest(texte=texte):
                props = normaliser_voirie(reponse(voie(width=texte)))["features"][0]["properties"]
                self.assertEqual(props["largeur_m"], 3.5)
                self.assertIsNone(props["motif_largeur"])

    def test_absence_ne_devient_pas_zero_ou_mesure_de_substitution(self):
        props = normaliser_voirie(reponse(voie(maxwidth="8", est_width="5")))["features"][0]["properties"]
        self.assertIsNone(props["largeur_m"])
        self.assertEqual(props["motif_largeur"], "non-publiee")

    def test_largeurs_ambigues_et_autres_unites_non_evaluees(self):
        for texte in ("0", "-3", "3;4", "3-4", "5 ft", "5' 6\"", "3,5", "5 km", "3e2", "", math.inf, "9" * 400):
            with self.subTest(texte=texte):
                props = normaliser_voirie(reponse(voie(width=texte)))["features"][0]["properties"]
                self.assertIsNone(props["largeur_m"])
                self.assertEqual(props["motif_largeur"], "non-evaluee")

    def test_reference_invalide_absente_ou_voie_degeneree(self):
        for references, motif in (
            ((1, 404), "nœud référencé 404 absent"),
            ((1, "2"), "référence de nœud invalide"),
            ((1, True), "référence de nœud invalide"),
            ((1,), "deux références"),
            ((1, 1), "axe dégénéré"),
        ):
            with self.subTest(references=references), self.assertRaisesRegex(ValueError, motif):
                normaliser_voirie(reponse(voie(references=references)))

    def test_noeuds_et_voies_dupliques_refuses(self):
        data = reponse(voie())
        data["elements"].append(noeud(1, 10, 30.5))
        with self.assertRaisesRegex(ValueError, "en double : node/1"):
            normaliser_voirie(data)
        with self.assertRaisesRegex(ValueError, "en double : way/10"):
            normaliser_voirie(reponse(voie(), voie()))
        # Les espaces d'identifiants node et way sont distincts en OSM.
        self.assertEqual(normaliser_voirie(reponse(voie(1)))["features"][0]["properties"]["code"], "way/1")

    def test_positions_wgs84_non_finies_hors_plage_ou_false_refusees(self):
        for lon, lat in ((180.1, 31), (0, 91), (0, math.inf), (math.nan, 1), (True, 0)):
            data = reponse(voie())
            data["elements"][-1] = noeud(3, lon, lat)
            with self.subTest(lon=lon, lat=lat), self.assertRaisesRegex(ValueError, "position WGS84 invalide"):
                normaliser_voirie(data)

    def test_voie_sans_highway_et_extrait_vide_ne_donnent_aucune_couche(self):
        with self.assertRaisesRegex(ValueError, "highway absente ou invalide"):
            normaliser_voirie(reponse(voie(highway=None, building="yes")))
        with self.assertRaisesRegex(ValueError, "aucune voie"):
            normaliser_voirie({"elements": []})

    def test_un_signal_overpass_d_erreur_bloque_l_extrait(self):
        data = reponse(voie())
        data["remark"] = "runtime error: Query timed out"
        with self.assertRaisesRegex(ValueError, "incomplète ou en erreur"):
            normaliser_voirie(data)
        with self.assertRaisesRegex(ValueError, "une liste d'éléments"):
            normaliser_voirie({"elements": "nœuds absents"})


if __name__ == "__main__":
    unittest.main()
