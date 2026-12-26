// Le tas du lecteur reste borné par le même lanceur qu'en production.
process.once("message", () => {
  const blocs = [];
  // Garder au moins 768 Mio de cases en vie (4 octets par case avec pointeurs compressés).
  for (let i = 0; i < 192; i += 1) blocs.push(new Array(1024 * 1024).fill(i));
  // Si le plafond n'a pas interrompu le lecteur, sortir sans signal pour faire échouer le témoin.
  process.exitCode = 1;
  process.disconnect();
});
