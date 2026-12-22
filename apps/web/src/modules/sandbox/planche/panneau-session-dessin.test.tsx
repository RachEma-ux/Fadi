import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PanneauSessionDessin, type PropsPanneauSession } from "./panneau-session-dessin";

const rien = () => {};
const props = (proprietesRetenues: number): PropsPanneauSession => ({
  etat: { genre: "hors-session", projets: [], invitations: [], position: null, proprietesRetenues },
  couleurs: new Map(), projetChoisi: "", inviteChoisi: "", erreur: null, note: null, occupe: false,
  onProjet: rien, onOuvrir: rien, onRejoindre: rien, onInvite: rien, onInviter: rien, onDroit: rien, onRetirer: rien, onArreter: rien, onQuitter: rien,
} as unknown as PropsPanneauSession);

describe("ouverture d'une session de dessin", () => {
  it("l'hôte lit combien de propriétés IFC ne partent pas ; rien quand toutes partent", () => {
    const html = renderToStaticMarkup(<PanneauSessionDessin {...props(3)} />);
    expect(html).toContain("Propriétés IFC non partagées : 3.");
    expect(renderToStaticMarkup(<PanneauSessionDessin {...props(0)} />)).not.toContain("data-planche-session-proprietes");
  });
});
