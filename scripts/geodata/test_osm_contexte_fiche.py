"""Contrats de la fiche de voirie sur un témoin synthétique."""

import json
import unittest

from osm_contexte_fiche import fiche_voirie


class FicheVoirieTest(unittest.TestCase):
    def arguments(self):
        pieces = {
            "brutVoirie": "voirie.osm.json",
            "brutBati": "bati.osm.json",
            "requeteVoirie": "voirie.requete.overpassql",
            "requeteBati": "bati.requete.overpassql",
            "manifesteFournisseur": "manifeste-fournisseur.md",
            "inventaireFournisseur": "sha256sums.txt",
            "manifesteNormalise": "manifeste-normalise.json",
        }
        return {
            "cle": "temoin-osm-voirie",
            "provenance": {
                "baseLe": "2026-01-01T00:00:00Z",
                "hypotheseCrs": "Hypothèse déclarée du témoin synthétique.",
                "attribution": "© les contributeurs d'OpenStreetMap",
                "licence": "Open Database License (ODbL) 1.0",
                "urlLicence": "https://opendatacommons.org/licenses/odbl/1-0/",
                "service": "https://example.test/interpreter",
                "generateur": "Générateur du témoin synthétique",
                "emprise": [-1, -1, 1, 1],
            },
            "fichier_derive": "donnees/temoin-voirie.geojson",
            "empreinte_derive": "0" * 64,
            "archives": {
                label: {"fichier": f"donnees/temoin/{fichier}", "empreinte": str(i) * 64}
                for i, (label, fichier) in enumerate(pieces.items(), 1)
            },
            "synthetique": True,
        }

    def test_fiche_de_voirie_reference_le_derive_et_toutes_les_archives(self):
        arguments = self.arguments()
        fiche = fiche_voirie(**arguments)
        self.assertTrue(fiche["version"]["synthetique"])
        self.assertEqual(fiche["theme"], "infrastructures")
        self.assertEqual(fiche["version"]["fichier"], arguments["fichier_derive"])
        self.assertEqual(fiche["version"]["empreinte"], arguments["empreinte_derive"])
        self.assertEqual(fiche["archives"], arguments["archives"])
        self.assertEqual(fiche["origine"], arguments["archives"]["brutVoirie"])
        self.assertEqual(fiche["provenance"], arguments["provenance"])
        self.assertEqual(json.dumps(fiche), json.dumps(fiche_voirie(**arguments)))

    def test_etat_du_bati_dit_sans_couche_batie(self):
        absent = fiche_voirie(**self.arguments())
        self.assertIn("Bâti, couverture source absente sur l’emprise.", absent["description"])
        present = fiche_voirie(**self.arguments(), motif_bati="présent dans la source, hors du périmètre de ce lot (aucune couche bâtie préparée)")
        self.assertIn("Bâti, présent dans la source, hors du périmètre de ce lot", present["description"])
        self.assertEqual(present["couche"]["proprietesExposees"], ["code", "highway", "largeur_m", "motif_largeur"])
        with self.assertRaisesRegex(ValueError, "État du bâti"):
            fiche_voirie(**self.arguments(), motif_bati="bâti complet")

    def test_largeur_et_motif_d_absence_sont_exposes(self):
        fiche = fiche_voirie(**self.arguments())
        couche = fiche["couche"]
        self.assertEqual(couche["champCode"], "code")
        self.assertEqual(couche["proprietesExposees"], ["code", "highway", "largeur_m", "motif_largeur"])
        self.assertEqual(fiche["indicateurs"][0]["propriete"], "largeur_m")
        self.assertEqual(fiche["indicateurs"][0]["motifSiAbsente"], "non-evaluee")
        # Même motif que la propriété motif_largeur d'une voie sans balise width.
        from osm_contexte_geometries import largeur_voie
        self.assertEqual(largeur_voie(None), (None, fiche["indicateurs"][0]["motifSiAbsente"]))

    def test_droits_lies_au_texte_et_a_l_attribution_du_lot(self):
        arguments = self.arguments()
        version = fiche_voirie(**arguments)["version"]
        provenance = arguments["provenance"]
        self.assertEqual(version["attribution"], provenance["attribution"])
        self.assertEqual(version["licence"], provenance["licence"])
        self.assertIn(provenance["urlLicence"], version["conditions"])
        self.assertIn("base dérivée redistribuée", version["conditions"])
        self.assertEqual(len(version["droits"]), 8)
        self.assertEqual(set(version["droits"].values()), {"autorise"})
        provenance["attribution"] = "Crédit différent"
        with self.assertRaisesRegex(ValueError, "attribution"):
            fiche_voirie(**arguments)

    def test_refuse_une_archive_manquante_un_chemin_invalide_ou_un_témoin_deguise(self):
        arguments = self.arguments()
        del arguments["archives"]["inventaireFournisseur"]
        with self.assertRaisesRegex(ValueError, "sept pièces"):
            fiche_voirie(**arguments)

        arguments = self.arguments()
        arguments["archives"]["requeteBati"]["fichier"] = "../requete.overpassql"
        with self.assertRaisesRegex(ValueError, "relatif"):
            fiche_voirie(**arguments)

        arguments = self.arguments()
        arguments["synthetique"] = False
        with self.assertRaisesRegex(ValueError, "synthétique"):
            fiche_voirie(**arguments)


if __name__ == "__main__":
    unittest.main()
