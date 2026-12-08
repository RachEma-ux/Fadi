// Chromium, shell Studio réel, lectures GeoData simulées.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  page.on("pageerror", error => console.error(error.message));
  await page.route("**/auth/me", r => r.fulfill({ json: {id: "l09", email: "l09@example.invalid", emailVerified: true} }));
  const notices = ["E0", "E1", "E2", "E3"].map(id => ({id, revision: "r1"}));
  await page.route("**/geodata/api/champs", r => r.fulfill({json: {champs: notices}}));
  let lectures = 0;
  await page.route("**/geodata/api/champs/**", r => {
    const url = new URL(r.request().url());
    const id = url.pathname.split("/")[4];
    assert.equal(url.searchParams.get("revision"),"r1");
    if (url.pathname.endsWith("/echantillon")) {
      lectures++;
      assert.notEqual(id,"E0");
      return r.fulfill({json: {valeur: url.searchParams.get("x")==="0" ? null : 0}});
    }
    return r.fulfill({json: {id, revision:"r1", niveau:id, crs:"EPSG:2154", unite:"K", methode:"m1",
      rapportQualite:"q1", sources:[], instants:["2024-01-01T00:00:00Z","2024-01-02T00:00:00Z"],
      grille:{x0:0,y0:0,xmax:2,ymax:2,dx:1,dy:1}, animation:["E2","E3"].includes(id)}});
  });
  await page.goto((process.env.BASE_URL || "http://localhost:3001")+"/studio/analyse-sites?onglet=analyser");
  const studio=page.locator(".analyse-sites");
  await studio.getByRole("button",{name:/Champs environnementaux/}).click();
  const choix=studio.getByRole("combobox",{name:"Champ environnemental",exact:true});
  await choix.selectOption("E0");
  await studio.getByText("Champ illustratif.").waitFor();
  assert.equal(await studio.getByRole("spinbutton").count(),0);
  for(const n of ["E1","E2","E3"]) {
    await choix.selectOption(n);
    await studio.getByRole("heading",{name:n+" · "+n}).waitFor();
    await studio.getByRole("spinbutton",{name:"X",exact:true}).fill("0");
    await studio.getByRole("spinbutton",{name:"Y",exact:true}).fill("1");
    await studio.getByRole("spinbutton",{name:/Pas maximal/}).fill("0.5");
    await studio.getByText("Résolution insuffisante pour le pas demandé.").waitFor();
    await studio.getByRole("spinbutton",{name:/Pas maximal/}).fill("1");
    await studio.getByText("Point non évalué.").waitFor();
    await studio.getByRole("spinbutton",{name:"X",exact:true}).fill("2");
    await studio.getByText("0 K",{exact:true}).waitFor();
    const play=studio.getByRole("button",{name:"Parcourir les instants mesurés"});
    assert.equal(await play.count(),n==="E1"?0:1);
    await studio.getByRole("spinbutton",{name:"X",exact:true}).fill("5");
    await studio.getByText("Point hors couverture.").waitFor();
    assert.equal(await studio.getByText("0 K",{exact:true}).count(),0);
  }
  assert.equal(lectures,6);
  console.log("E0–E3 : portée, échelle, droits de rendu, NoData et zéro vérifiés sur le composant Chromium.");
} finally { await browser.close(); }
