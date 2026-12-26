import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BlocPresentation, type EtatModePresentationSource, type ModePresentationSource } from "./BlocPresentation";

const MODES: Readonly<Record<ModePresentationSource, EtatModePresentationSource>> = {
  carte: { disponible: true, aide: "Afficher les données sur la carte de Source." },
  tableau: { disponible: true, aide: "Lire les valeurs et leurs unités." },
  diagramme: { disponible: false, motif: "Le rendu de diagrammes est indisponible dans Source." },
  serie: { disponible: false, motif: "La lecture de séries temporelles est indisponible dans Source." },
  profil: { disponible: false, motif: "Le tracé de profils est indisponible dans Source." },
  "3d": { disponible: false, motif: "Le moteur 3D est indisponible dans Source." },
};

function rendu(modeActif: ModePresentationSource | null) {
  return renderToStaticMarkup(createElement(BlocPresentation, {
    modeActif, modes: MODES, choisirMode: vi.fn(), children: "Aperçu du mode actif",
  }));
}

function boutons(html: string) {
  return [...html.matchAll(/<button[^>]*data-gd-presentation-mode="([^"]+)"[^>]*>.*?<\/button>/g)];
}

describe("Bloc Présentation de Source", () => {
  it("ordonne les six commandes et livre les deux libellés adaptés au téléphone", () => {
    const html = rendu("carte");
    expect(boutons(html).map((bouton) => bouton[1])).toEqual(["carte", "tableau", "diagramme", "serie", "profil", "3d"]);
    expect(html).toContain('gd-source-presentation-libelle-complet">Série temporelle<');
    expect(html).toContain('gd-source-presentation-libelle-court">Série temp.<');
    expect(html).toContain('gd-source-presentation-libelle-complet">Profil / Coupe<');
    expect(html).toContain('gd-source-presentation-libelle-court">Profil<');
  });

  it("rend seule active la commande disponible sélectionnée et affiche l’aide des deux commandes disponibles", () => {
    const html = rendu("tableau");
    const [carte, tableau] = boutons(html).map((bouton) => bouton[0]);
    expect(carte).toContain('aria-pressed="false"');
    expect(carte).toContain(">Disponible</span>");
    expect(carte).toContain("Afficher les données sur la carte de Source.");
    expect(tableau).toContain('aria-pressed="true"');
    expect(tableau).toContain(">Actif</span>");
    expect(tableau).toContain("Lire les valeurs et leurs unités.");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain("Aperçu du mode actif");
  });

  it("associe chaque commande désactivée à son motif nommé sous la grille mobile", () => {
    const html = rendu("3d");
    const liste = html.match(/<ul class="gd-source-presentation-motifs"[^>]*>.*?<\/ul>/)?.[0] ?? "";
    expect(liste).not.toBe("");
    expect(html.indexOf(liste)).toBeGreaterThan(html.lastIndexOf("</button>"));

    const noms = ["Diagramme", "Série temporelle", "Profil / Coupe", "3D"];
    for (const [index, [bouton, mode]] of boutons(html).slice(2).entries()) {
      const etat = MODES[mode as ModePresentationSource];
      if (etat.disponible) throw new Error(`Mode disponible dans la fixture : ${mode}`);
      const description = bouton.match(/aria-describedby="([^"]+)"/)?.[1];
      expect(description).toBeTruthy();
      expect(bouton).toContain('disabled=""');
      expect(bouton).not.toContain("gd-source-presentation-etat");
      expect(bouton).toContain(`aria-hidden="true" class="gd-source-presentation-detail">${etat.motif}<`);
      expect(liste).toContain(`<li><strong>${noms[index]}</strong>: <span id="${description}">${etat.motif}</span></li>`);
      expect(html.split(`id="${description}"`)).toHaveLength(2);
    }
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).not.toContain("Aperçu du mode actif");
  });
});
