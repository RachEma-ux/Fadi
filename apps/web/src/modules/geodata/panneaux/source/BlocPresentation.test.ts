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
    expect(carte).toContain("Afficher les données sur la carte de Source.");
    expect(tableau).toContain('aria-pressed="true"');
    expect(tableau).toContain("Lire les valeurs et leurs unités.");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain("Aperçu du mode actif");
  });

  it("désactive chaque mode indisponible et associe son motif visible à la commande", () => {
    const html = rendu("3d");
    for (const [bouton, mode] of boutons(html).slice(2)) {
      const etat = MODES[mode as ModePresentationSource];
      if (etat.disponible) throw new Error(`Mode disponible dans la fixture : ${mode}`);
      const description = bouton.match(/aria-describedby="([^"]+)"/)?.[1];
      expect(description).toBeTruthy();
      expect(bouton).toContain('disabled=""');
      expect(bouton).toContain(`id="${description}" class="gd-source-presentation-detail">${etat.motif}<`);
    }
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).not.toContain("Aperçu du mode actif");
  });
});
