import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from preparer_osm_contexte import ATTRIBUTION, FICHIERS, SERVICE, URL_LICENCE, empreinte, preparer


class PreparationTest(unittest.TestCase):
    def setUp(self):
        espace = TemporaryDirectory()
        self.addCleanup(espace.cleanup)
        self.racine = Path(espace.name)
        self.originaux = self.racine / "originaux"
        self.originaux.mkdir()
        self.sortie = self.racine / "sortie"
        self.emprise = (-1, -1, 1, 1)
        self.base = "2026-12-21T00:44:36Z"
        self.hypothese = "Hypothèse synthétique"
        reponse = {
            "version": 0.6, "generator": "Overpass API (témoin synthétique)",
            "osm3s": {"timestamp_osm_base": self.base},
        }
        self.ecrire_json("bati.osm.json", {**reponse, "elements": []})
        self.ecrire_json("voirie.osm.json", {**reponse, "elements": [
            {"type": "node", "id": 1, "lon": 0, "lat": 0},
            {"type": "node", "id": 2, "lon": 2, "lat": 0},
            {"type": "way", "id": 10, "nodes": [1, 2], "tags": {"highway": "service", "lanes": "2"}},
        ]})
        (self.originaux / "voirie.requete.overpassql").write_text(
            '[out:json];(way["highway"](-1,-1,1,1););out body;>;out skel qt;\n', encoding="utf-8"
        )
        (self.originaux / "bati.requete.overpassql").write_text(
            '[out:json];(way["building"](-1,-1,1,1);relation["building"](-1,-1,1,1););out body;>;out skel qt;\n',
            encoding="utf-8",
        )
        (self.originaux / "MANIFESTE.md").write_text("# Témoin synthétique\n", encoding="utf-8")
        self.recalculer_sommes()

    def ecrire_json(self, nom, valeur):
        (self.originaux / nom).write_text(json.dumps(valeur) + "\n", encoding="utf-8")

    def recalculer_sommes(self):
        contenu = "".join(f"{empreinte((self.originaux / nom).read_bytes())}  {nom}\n"
                          for nom, _ in FICHIERS.values())
        (self.originaux / "SHA256SUMS").write_text(contenu, encoding="utf-8")
        self.empreinte_inventaire = empreinte(contenu.encode("utf-8"))

    def preparer(self):
        return preparer(self.originaux, self.sortie, self.emprise, self.base,
                        self.hypothese, self.empreinte_inventaire, temoin=True)

    def manifeste_fournisseur(self, texte_overture=""):
        (self.originaux / "MANIFESTE.md").write_text(
            "# Préparation de référence\n"
            f"{self.base}\n{ATTRIBUTION}\n{URL_LICENCE}\n{SERVICE}\n"
            "## Pourquoi ce n'est pas Overture Maps\n"
            f"{texte_overture}\n"
            "## Emprise\n"
            "Boîte WGS 84 (EPSG:4326)\n"
            "- Bornes de la parcelle du corpus P.118 (dossier du témoin) : emprise, en EPSG:26191.\n"
            "- **Hypothèse sur le CRS** : le corpus déclare lui-même « LAMBERT — EPSG:26191 sous hypothèse ».\n",
            encoding="utf-8",
        )
        self.recalculer_sommes()

    def preparer_fournisseur(self, hypothese):
        return preparer(self.originaux, self.sortie, self.emprise, self.base,
                        hypothese, self.empreinte_inventaire)

    def test_archive_octets_et_absence_de_couche_batie(self):
        resultat = self.preparer()
        self.assertEqual([p.name for p in self.sortie.glob("*.json")], ["temoin-osm-voirie.json"])
        fiche = json.loads((self.sortie / resultat["fiche"]).read_bytes())
        self.assertTrue(fiche["version"]["synthetique"])
        self.assertIn("couverture source absente sur l’emprise", fiche["description"])
        self.assertIn("non joué, lecteur Parquet absent", fiche["description"])
        self.assertIn(self.hypothese, fiche["version"]["conditions"])
        for role, (nom, _) in FICHIERS.items():
            piece = fiche["archives"][role]
            attendu = (self.originaux / nom).read_bytes()
            self.assertEqual((self.sortie / piece["fichier"]).read_bytes(), attendu)
            self.assertEqual(piece["empreinte"], empreinte(attendu))
        manifeste = json.loads((self.sortie / fiche["archives"]["manifesteNormalise"]["fichier"]).read_bytes())
        self.assertEqual(manifeste["format"], "geodata-osm-contexte/2")
        inventaire = fiche["archives"]["inventaireFournisseur"]
        self.assertEqual(manifeste["sommesFournisseur"], inventaire)
        self.assertEqual(inventaire["empreinte"], self.empreinte_inventaire)
        self.assertEqual((self.sortie / inventaire["fichier"]).read_bytes(),
                         (self.originaux / "SHA256SUMS").read_bytes())
        self.assertEqual(manifeste["provenance"]["emprise"], list(self.emprise))
        self.assertEqual(manifeste["provenance"]["hypotheseCrs"], self.hypothese)
        self.assertEqual(manifeste["statuts"]["bati"]["motif"], "couverture source absente sur l’emprise")
        self.assertEqual(manifeste["statuts"]["overture"]["motif"], "non joué, lecteur Parquet absent")
        self.assertNotIn("release", manifeste["statuts"]["overture"])
        self.assertNotIn("schema", manifeste["statuts"]["overture"])
        derive = (self.sortie / fiche["version"]["fichier"]).read_bytes()
        self.assertEqual(fiche["version"]["empreinte"], empreinte(derive))
        geojson = json.loads(derive)
        self.assertEqual(geojson["provenanceGeoData"]["manifesteSha256"], resultat["manifestSha256"])
        self.assertEqual(geojson["features"][0]["geometry"]["coordinates"], [[0, 0], [2, 0]])
        self.assertIsNone(geojson["features"][0]["properties"]["largeur_m"])

    def test_hypothese_de_la_parcelle_attestee_doit_concorder_exactement(self):
        self.manifeste_fournisseur()
        for hypothese in ("EPSG:4326", "EPSG:26191", "P.118"):
            with self.subTest(hypothese=hypothese):
                with self.assertRaisesRegex(ValueError, "Hypothèse de CRS différente"):
                    self.preparer_fournisseur(hypothese)
                self.assertFalse(self.sortie.exists())
        resultat = self.preparer_fournisseur("EPSG:26191 sous hypothèse")
        fiche = json.loads((self.sortie / resultat["fiche"]).read_bytes())
        manifeste = json.loads((self.sortie / fiche["archives"]["manifesteNormalise"]["fichier"]).read_bytes())
        self.assertEqual(manifeste["provenance"]["hypotheseCrs"], "EPSG:26191 sous hypothèse")

    def test_versions_overture_relevees_du_texte_sans_lecture_des_donnees(self):
        self.manifeste_fournisseur("La source demandée était Overture Maps, publication 2025-09-01.3, schéma v9.2.1.")
        resultat = self.preparer_fournisseur("EPSG:26191 sous hypothèse")
        self.assertEqual(resultat["statuts"]["overture"], {
            "etat": "non joue", "motif": "non joué, lecteur Parquet absent", "release": "2025-09-01.3", "schema": "v9.2.1",
        })

    def test_sortie_deterministe_et_ecrasement_refuse(self):
        resultat = self.preparer()
        with self.assertRaisesRegex(ValueError, "existe déjà"):
            self.preparer()
        self.sortie = self.racine / "autre-sortie"
        self.assertEqual(resultat, self.preparer())

    def test_refuse_octets_divergents_sans_publier_de_dossier_partiel(self):
        fichier = self.originaux / "voirie.osm.json"
        fichier.write_bytes(fichier.read_bytes() + b"\n")
        with self.assertRaisesRegex(ValueError, "SHA256SUMS divergent"):
            self.preparer()
        self.assertFalse(self.sortie.exists())

    def test_refuse_inventaire_remplace_avec_ses_fichiers(self):
        attendu = self.empreinte_inventaire
        fichier = self.originaux / "MANIFESTE.md"
        fichier.write_bytes(fichier.read_bytes() + b"\n")
        self.recalculer_sommes()
        self.empreinte_inventaire = attendu
        with self.assertRaisesRegex(ValueError, "Empreinte de l'inventaire"):
            self.preparer()

    def test_bati_present_reste_hors_perimetre_sans_bloquer_la_voirie(self):
        bati = json.loads((self.originaux / "bati.osm.json").read_bytes())
        bati["elements"] = [{"type": "way", "id": 7, "tags": {"building": "yes"}, "nodes": [1, 2, 3, 1]},
                            {"type": "node", "id": 1, "lat": 0, "lon": 0}]
        self.ecrire_json("bati.osm.json", bati)
        self.recalculer_sommes()
        resultat = self.preparer()
        statut = resultat["statuts"]["bati"]
        self.assertEqual(statut["etat"], "hors-perimetre")
        self.assertEqual(statut["objets"], 1)
        self.assertEqual(statut["motif"], "présent dans la source, hors du périmètre de ce lot (aucune couche bâtie préparée)")
        self.assertEqual(resultat["statuts"]["voirie"]["etat"], "preparee")
        fiche = json.loads((self.sortie / resultat["fiche"]).read_bytes())
        self.assertIn("Bâti, présent dans la source, hors du périmètre de ce lot", fiche["description"])
        self.assertNotIn("couverture source absente", fiche["description"])
        self.assertEqual(sorted(p.name for p in (self.sortie / "donnees").glob("*.geojson")), [Path(fiche["version"]["fichier"]).name])

    def test_reponse_sans_batiment_reste_couverture_absente(self):
        bati = json.loads((self.originaux / "bati.osm.json").read_bytes())
        bati["elements"] = [{"type": "node", "id": 1, "lat": 0, "lon": 0}]
        self.ecrire_json("bati.osm.json", bati)
        self.recalculer_sommes()
        statut = self.preparer()["statuts"]["bati"]
        self.assertEqual((statut["etat"], statut["motif"]), ("indisponible", "couverture source absente sur l’emprise"))
        self.assertIn("réponse sans bâtiment", statut["preuve"])

    def test_refuse_generateurs_differents(self):
        bati = json.loads((self.originaux / "bati.osm.json").read_bytes())
        bati["generator"] = "Overpass API 0.0.0 autre"
        self.ecrire_json("bati.osm.json", bati)
        self.recalculer_sommes()
        with self.assertRaisesRegex(ValueError, "générateur"):
            self.preparer()
        self.assertFalse(self.sortie.exists())

    def test_refuse_emprise_non_attestee_par_les_requetes(self):
        self.emprise = (-1, -1, 1, 2)
        with self.assertRaisesRegex(ValueError, "Emprise de requête"):
            self.preparer()

    def test_refuse_date_differente(self):
        self.base = "2026-12-21T00:45:00Z"
        with self.assertRaisesRegex(ValueError, "Horodatage"):
            self.preparer()


if __name__ == "__main__":
    unittest.main()
