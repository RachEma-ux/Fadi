/** C2 D5 : axonométrie vectorielle, plan de dessus et coupe explicite sur la même feuille. */
import type { FenetreVue } from "./annotations.js";
import { ECHELLES_NORMALISEES } from "./echelles.js";
import { ajouterFenetre, composerFeuille, creerFeuille, largeurTexteFeuille, numeroFeuilleSuivant, projectionFenetre, type LibellesFeuille, type ResultatFeuille } from "./feuilles.js";
import type { Id, Modele } from "./geometrie-libre.js";

/**
 * Pose les trois fenêtres d'un coup sur une feuille vide. On préserve son format, son cartouche,
 * le modèle et toute autre feuille. Sans vue source, ou si la composition ne tient pas, rien n'est écrit.
 * L'axonométrie est une projection du modèle pour la feuille imprimable, pas un second moteur 3D.
 */
export function installerTrioDeVues(m: Modele, feuille: Id, planDeCoupe: Id, libelles: LibellesFeuille): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  if (f.fenetres.length || f.rouleau !== undefined) return { ok: false, erreur: "position" };
  if (!m.annotations?.plansDeCoupe?.[planDeCoupe]) return { ok: false, erreur: "plans" };
  const v = { scene: null, coupe: "aucune", echelle: 50, x: 0, y: 0 } as const;
  const vues: readonly Omit<FenetreVue, "id">[] = [
    { ...v, nature: "axonometrie", axo: { genre: "isometrique" } },
    v,
    { ...v, nature: "coupe", coupeVue: { plans: [planDeCoupe] } },
  ];
  const plans = vues.map((w, i) => projectionFenetre(m, { ...w, id: `v${i + 1}` }).plan);
  if (plans.some((p) => !p.cadre || (!p.traits.length && !p.poches.length))) return { ok: false, erreur: "plans" };
  const zone = composerFeuille(m, { ...f, reperes: true }, libelles).zones?.dessin;
  if (!zone) return { ok: false, erreur: "position" };
  const ecart = 10;
  for (const echelle of ECHELLES_NORMALISEES.filter((e) => e >= 50)) {
    const cell = (zone.largeur - 4 * ecart) / 3;
    if (cell <= 0) break;
    const k = 1000 / echelle;
    if (plans.some(({ cadre }) => cadre && (cadre.max.x - cadre.min.x) * k > cell)) continue;
    let courant = m;
    let derniere: ResultatFeuille | null = null;
    for (const [i, vue] of vues.entries()) {
      const r = ajouterFenetre(courant, feuille, { ...vue, echelle, x: zone.x + ecart + i * (cell + ecart), y: zone.y + ecart });
      if (!r.ok) return r;
      courant = r.modele;
      derniere = r;
    }
    const fin = courant.annotations!.feuilles![feuille]!;
    const composition = composerFeuille(courant, fin, libelles);
    const tient = composition.fenetres.every((w, i) => {
      const suivant = composition.fenetres[i + 1];
      return !w.depasse && !w.vide && w.y + w.hauteur + 20 <= zone.y + zone.hauteur &&
        w.x + Math.max(w.largeur, largeurTexteFeuille(`${i + 1} — ${w.titre}`, fin.sortie?.style === "permis" ? fin.sortie.permis?.titres ?? 3.5 : fin.textes?.titres ?? 3.5)) <= (suivant?.x ?? (zone.x + zone.largeur)) - 3;
    });
    if (tient && derniere) return derniere;
  }
  return { ok: false, erreur: "position" };
}

/** Trois feuilles A3 nommées et prêtes à exporter ensemble, une projection par feuille. */
export function creerJeuDeVues(
  m: Modele,
  plan: Id,
  libelles: LibellesFeuille,
  noms: readonly [string, string, string],
  projet: string,
): ResultatFeuille {
  // Un modèle temporaire valide d'abord les trois projections ensemble ; il n'est jamais rendu au document.
  const temp = creerFeuille(m, { numero: numeroFeuilleSuivant(m), nom: noms[0] });
  if (!temp.ok) return temp;
  const preuve = installerTrioDeVues(temp.modele, temp.id, plan, libelles);
  if (!preuve.ok) return preuve;
  const vues = preuve.modele.annotations!.feuilles![temp.id]!.fenetres;

  let courant = m;
  let derniere: ResultatFeuille | null = null;
  for (const [i, vue] of vues.entries()) {
    const f = creerFeuille(courant, { numero: numeroFeuilleSuivant(courant), nom: noms[i]!, cartouche: { projet } });
    if (!f.ok) return f;
    const { id: _id, ...reglages } = vue;
    const pose = ajouterFenetre(f.modele, f.id, { ...reglages, x: vues[0]!.x, y: vues[0]!.y });
    if (!pose.ok) return pose;
    courant = pose.modele;
    derniere = { ok: true, id: f.id, modele: courant };
  }
  return derniere ?? { ok: false, erreur: "plans" };
}
