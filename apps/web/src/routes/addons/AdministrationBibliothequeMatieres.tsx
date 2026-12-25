/**
 * Section « Bibliothèque de matières de la Planche » de l'onglet Administration (famille F12, lot 2, validation #93 du
 * 4.12.2026 ; maquette `analyses/familles/F12-Matieres/maquettes/f12-lot2b-administration.png`). Même marche que la
 * bibliothèque d'éléments : un fichier CSV sourcé est d'abord jugé par le serveur sans rien écrire (mêmes règles que la
 * Planche) ; rien n'est ajouté avant l'accord de l'administrateur. Les fichiers restent archivés tels quels et se
 * téléchargent. Aucune matière n'est fournie par Fadi.
 *
 * (F12, lot 5a, validation 111 ; maquette `f12-lot5b-administration.png`) Le fichier se choisit avec ses images (PNG ou
 * JPEG, sous licence libre) : la colonne `image` les nomme, `largeur_m`, `hauteur_m` et `licence` sont obligatoires.
 * L'essai montre chaque texture (vignette, taille réelle, pixels et poids, licence) et refuse avec son motif une taille
 * ou une licence absente, une image manquante ou trop lourde.
 *
 * (F12, lot 5c, repris de #699) Après l'import, le serveur range aussi chaque image de texture sous `/sandbox/textures`
 * avec ses tâches de dérivés ; tant qu'aucun travailleur du Compute Engine ne les prend, ce navigateur produit les
 * dérivés WebP (`producteur-derives.ts`) et les dépose, contrôlés par le serveur. Rien ne change à l'écran.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BORNES_MATIERES } from "@parcours/sandbox-planche-model";
import { bibliothequeAdminApi, enBase64, matieresAdminApi, refusFichier, type EssaiMatieres, type ImageJointe } from "../../lib/bibliotheque-admin";
import { LANGUE_INTERFACE, t, type CleMessage } from "../../modules/sandbox/messages";
import { contenuSurface } from "../../modules/sandbox/planche/section-surface";
import { produireManquants } from "../../modules/sandbox/planche/producteur-derives";
import { deposerDerive, lireTexture } from "../../modules/sandbox/planche/textures-client";

/** (F12, lot 5c) Produit et dépose les dérivés WebP manquants des images importées ; rend le nombre de dérivés déposés. */
async function produireDerives(images: readonly ImageJointe[]): Promise<number> {
  let n = 0;
  for (const x of images) {
    const octets = Uint8Array.from(atob(x.contenu), (c) => c.charCodeAt(0));
    const original = new Blob([octets]);
    const texture = await lireTexture(await empreinteFichier(original));
    if (!texture) continue;
    n += await produireManquants(texture, { lireOriginal: async () => original, deposer: (e, tache, b, p) => deposerDerive(e, tache.niveau, tache.format, b, p) }).catch(() => 0);
  }
  return n;
}

export const CLE_MATIERES_ADMIN = ["bibliotheque-matieres-admin"] as const;

type Dialogue =
  | { readonly genre: "essai"; readonly nom: string; readonly taille: number; readonly contenu: string; readonly essai: EssaiMatieres; readonly images: readonly ImageJointe[]; readonly vignettes: ReadonlyMap<string, { readonly url: string; readonly taille: number }> }
  | { readonly genre: "refus"; readonly nom: string; readonly motif: string; readonly detail: string };

const dateHeure = (iso: string): string => new Date(iso).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Empreinte SHA-256 (hexadécimal) d'un fichier choisi, pour retrouver sa vignette dans le jugement du serveur. */
async function empreinteFichier(f: Blob): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
  return Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("");
}
const mm = (m: number): string => Math.round(m * 1000).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH").replace(/[\u2019']/g, "\u202f");
const nomSur = (n: string, defaut: string): string => n.replace(/[\\/\u0000-\u001f]/g, "_").replace(/^\./, "_").slice(0, 80) || defaut;
const ko = (octets: number): string => (octets < 1024 ? t("extensions.fichier.taille.octets", { n: String(octets) }) : t("extensions.fichier.taille.ko", { n: String(Math.round(octets / 102.4) / 10).replace(".", LANGUE_INTERFACE === "en" ? "." : ",") }));

export function AdministrationBibliothequeMatieres({ online }: { online: boolean }) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_MATIERES_ADMIN, queryFn: matieresAdminApi.fichiers });
  const choisir = useRef<HTMLInputElement | null>(null);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState<string | null>(null);
  /** (F12, lot 5c) Dérivés déposés après le dernier import (`null` pendant la production) : lu par la recette. */
  const [derives, setDerives] = useState<number | null>(0);
  const importer = useMutation({
    mutationFn: (d: { nom: string; contenu: string; images: readonly ImageJointe[] }) => matieresAdminApi.importer(d.nom, d.contenu, d.images),
    onSuccess: (r, d) => {
      setBilan(t("extensions.matieres.importe", { n: String(r.ajoutees), fichier: r.fichier.nom }));
      setDerives(null);
      void produireDerives(d.images).then(setDerives, () => setDerives(0));
      void client.invalidateQueries({ queryKey: CLE_MATIERES_ADMIN });
    },
    onError: () => setErreur(t("extensions.matieres.erreur.import")),
  });

  const presenter = async (choisis: readonly File[]) => {
    setErreur(null);
    setBilan(null);
    // (F12, lot 5a) Le fichier CSV et ses images se choisissent ensemble : les images sont les fichiers PNG ou JPEG.
    const estImage = (x: File) => /^image\/(png|jpeg)$/.test(x.type) || /\.(png|jpe?g)$/i.test(x.name);
    const fichiers = choisis.filter((x) => !estImage(x));
    if (fichiers.length !== 1) return void setErreur(t("extensions.matieres.erreur.un-fichier"));
    const f = fichiers[0]!;
    const nom = nomSur(f.name, "matieres.csv");
    try {
      const contenu = await enBase64(f);
      const jointes = choisis.filter(estImage);
      const images = await Promise.all(jointes.map(async (x) => ({ nom: nomSur(x.name, "image.png"), contenu: await enBase64(x) })));
      const vignettes = new Map(await Promise.all(jointes.map(async (x) => [await empreinteFichier(x), { url: URL.createObjectURL(x), taille: x.size }] as const)));
      const essai = await matieresAdminApi.essayer(nom, contenu, images);
      setDialogue({ genre: "essai", nom, taille: f.size, contenu, essai, images, vignettes });
    } catch (e) {
      const r = refusFichier(e);
      if (r) setDialogue({ genre: "refus", nom, motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.matieres.erreur.lecture"));
    }
  };
  const telecharger = async (id: string, nom: string) => {
    const f = await bibliothequeAdminApi.fichier(id);
    const octets = Uint8Array.from(atob(f.contenu), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([octets], { type: "text/csv" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = nom;
    lien.click();
    URL.revokeObjectURL(url);
  };
  const fermer = () => {
    if (dialogue?.genre === "essai") for (const v of dialogue.vignettes.values()) URL.revokeObjectURL(v.url);
    setDialogue(null);
  };
  const total = q.data?.reduce((n, f) => n + f.matieres, 0) ?? 0;
  const avecTextures = dialogue?.genre === "essai" && dialogue.essai.nouvelles.some((x) => x.texture);

  return (
    <section className="extensions-bibliotheque extensions-matieres" data-admin-matieres data-admin-matieres-derives={derives ?? "en-cours"}>
      <h2>{t("extensions.matieres.titre")}</h2>
      <p className="h7-muted">{t("extensions.matieres.intro")}</p>
      <div className="extensions-admin-tete">
        <button type="button" className="button-secondary" disabled={!online || importer.isPending} onClick={() => choisir.current?.click()} data-admin-matieres-importer>{t("extensions.matieres.importer")}</button>
        <input ref={choisir} type="file" multiple accept=".csv,text/csv,text/plain,image/png,image/jpeg,.png,.jpg,.jpeg" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void presenter(f); }} data-admin-matieres-fichier />
        {q.data && <span className="h7-muted extensions-admin-bilan" data-admin-matieres-bilan>{t("extensions.matieres.bilan", { n: String(total), f: String(q.data.length) })}</span>}
      </div>
      {q.isError && <p role="alert" className="form-error">{t("extensions.matieres.erreur.lecture")}</p>}
      {erreur && <p role="alert" className="form-error" data-admin-matieres-erreur>{erreur}</p>}
      {bilan && <p role="status" className="extensions-conforme" data-admin-matieres-importe>✓ {bilan}</p>}
      {q.data && q.data.length > 0 && (
        <div className="extensions-table-cadre">
          <table className="extensions-table" data-admin-matieres-fichiers>
            <thead>
              <tr>
                <th scope="col">{t("extensions.matieres.col.fichier")}</th><th scope="col">{t("extensions.matieres.col.importe")}</th><th scope="col">{t("extensions.matieres.col.matieres")}</th><th scope="col">{t("extensions.admin.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((f) => (
                <tr key={f.id} data-admin-matieres-ligne={f.nom}>
                  <td><b>{f.nom}</b></td>
                  <td>{dateHeure(f.importeLe)}</td>
                  <td>{f.matieres}</td>
                  <td><button type="button" className="button-secondary" disabled={!online} onClick={() => void telecharger(f.id, f.nom)} data-admin-matieres-telecharger>{t("extensions.matieres.telecharger")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialogue && (
        <div className="extensions-voile">
          {dialogue.genre === "essai" && (
            <div role="dialog" aria-modal="true" aria-labelledby="matieres-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="matieres">
              <h2 id="matieres-dialogue-titre">{t("extensions.matieres.essai.titre")}</h2>
              <p className="h7-muted">{t("extensions.matieres.essai.fichier", { fichier: dialogue.nom, taille: ko(dialogue.taille), n: String(dialogue.essai.nouvelles.length + dialogue.essai.deja.length + dialogue.essai.refus.length + dialogue.essai.versions.length) })}</p>
              <p className="extensions-conforme" data-admin-matieres-nouveaux={dialogue.essai.nouvelles.length}>✓ {t("extensions.matieres.essai.bilan", { n: String(dialogue.essai.nouvelles.length), d: String(dialogue.essai.deja.length) })}</p>
              {dialogue.essai.nouvelles.length > 0 && (
                <div className="extensions-table-cadre">
                  <table className="extensions-table">
                    <thead>
                      <tr><th scope="col">{t("extensions.matieres.col.matiere")}</th><th scope="col">{t("extensions.matieres.col.categorie")}</th><th scope="col">{t("extensions.matieres.col.couleur")}</th><th scope="col">{t("extensions.admin.col.version")}</th><th scope="col">{t("extensions.matieres.col.source")}</th>{avecTextures && <><th scope="col">{t("extensions.matieres.col.image")}</th><th scope="col">{t("extensions.matieres.col.taille")}</th><th scope="col">{t("extensions.matieres.col.pixels")}</th><th scope="col">{t("extensions.matieres.col.licence")}</th></>}</tr>
                    </thead>
                    <tbody>
                      {dialogue.essai.nouvelles.map((e) => (
                        <tr key={`${e.id}@${e.version}`} data-admin-matieres-nouveau={e.id}><td>{e.nom}</td><td>{e.categorie}</td><td><span style={{ display: "inline-block", width: 14, height: 14, borderRadius: 3, verticalAlign: -2, border: "1px solid rgba(0, 0, 0, 0.25)", background: e.couleur }} aria-hidden="true" /> <code>{e.couleur}</code></td><td>{e.version}</td><td>{e.source}</td>{avecTextures && <CellulesTexture x={e} vignettes={dialogue.vignettes} />}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(dialogue.essai.refus.length > 0 || dialogue.essai.versions.length > 0) && (
                <div className="extensions-refus" data-admin-matieres-refus={dialogue.essai.refus.length + dialogue.essai.versions.length}>
                  <b>{t("extensions.matieres.essai.refus", { n: String(dialogue.essai.refus.length + dialogue.essai.versions.length) })}</b>
                  <ul>
                    {dialogue.essai.refus.map((r) => <li key={`l${r.ligne}`}>{t("extensions.matieres.essai.ligne", { ligne: String(r.ligne), motif: t(`extensions.matieres.motif.${r.motif}` as CleMessage) })}</li>)}
                    {dialogue.essai.versions.map((v) => <li key={`v${v.id}@${v.version}`}>{t("extensions.matieres.essai.version", { id: v.id, version: String(v.version) })}</li>)}
                  </ul>
                </div>
              )}
              <p className="h7-muted">{t("extensions.matieres.essai.accord")}</p>
              <div className="extensions-actions">
                <button type="button" className="button-secondary" onClick={fermer} data-admin-annuler>{t("extensions.admin.annuler")}</button>
                <button type="button" className="button-primary" disabled={dialogue.essai.nouvelles.length === 0 || importer.isPending} onClick={() => { const d = dialogue; fermer(); importer.mutate({ nom: d.nom, contenu: d.contenu, images: d.images }); }} data-admin-matieres-ajouter>
                  {t("extensions.matieres.essai.ajouter", { n: String(dialogue.essai.nouvelles.length) })}
                </button>
              </div>
            </div>
          )}
          {dialogue.genre === "refus" && (
            <div role="alertdialog" aria-modal="true" aria-labelledby="matieres-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="matieres-refus">
              <h2 id="matieres-dialogue-titre">{t("extensions.matieres.refus.titre")}</h2>
              <p className="h7-muted">{dialogue.nom}</p>
              <div className="extensions-refus" data-admin-matieres-motif={dialogue.motif}>
                <b>{t(`extensions.matieres.fichier.${["vide", "en-tete", "trop-de-lignes", "aucune-matiere"].includes(dialogue.motif) ? dialogue.motif : "illisible"}` as CleMessage)}</b>
                <br />
                <small translate="no">{dialogue.detail}</small>
              </div>
              <p className="h7-muted">{t("extensions.matieres.refus.aide", { max: String(BORNES_MATIERES.lignes) })}</p>
              <div className="extensions-actions">
                <button type="button" className="button-secondary" onClick={fermer} data-admin-fermer>{t("extensions.admin.fermer")}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** (F12, lot 5a) Cellules de la texture d'une matière nouvelle : vignette (image choisie), taille réelle, pixels et poids, licence. */
function CellulesTexture({ x, vignettes }: { x: EssaiMatieres["nouvelles"][number]; vignettes: ReadonlyMap<string, { readonly url: string; readonly taille: number }> }) {
  const tx = x.texture;
  if (!tx) return <><td>—</td><td>—</td><td>—</td><td>—</td></>;
  const v = vignettes.get(tx.empreinte);
  return (
    <>
      <td>{v ? <img src={v.url} alt="" width={64} height={28} style={{ objectFit: "cover", borderRadius: 3, verticalAlign: "middle" }} data-admin-matieres-vignette={x.id} /> : "—"}{x.surface && <small data-admin-matieres-surface={x.id} style={{ display: "block" }}>{contenuSurface(x.surface)}</small>}</td>
      <td data-admin-matieres-taille={x.id}>{mm(tx.largeur)} × {mm(tx.hauteur)} mm</td>
      <td>{tx.largeurPx} × {tx.hauteurPx}{v ? ` · ${ko(v.taille)}` : ""}</td>
      <td>{tx.licence}{tx.auteur ? ` · ${tx.auteur}` : ""}</td>
    </>
  );
}
