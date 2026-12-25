/**
 * La liste des objets d'architecture (« Propriétés ») est pliée d'office, avec un groupe plié par nature : un geste
 * ouvre la section, un autre le groupe. Rend le bouton de l'objet, visible.
 */
export async function deplierObjet(bouton) {
  await bouton.waitFor({ state: "attached" });
  for (const cle of ["data-studio-architecture-liste", "data-studio-architecture-groupe"]) {
    const section = bouton.locator(`xpath=ancestor::details[@${cle}]`);
    if (!(await section.evaluate((d) => d.open))) await section.locator("> summary").click();
  }
  return bouton;
}
