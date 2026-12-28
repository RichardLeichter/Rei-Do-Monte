// Reconstrói as imagens (favicon, cartas, logos e taças dos três temas)
// a partir da ponte base64 (.b64), conferindo o sha256 de cada uma antes
// do build. O transporte do GitHub usado na sincronização só carrega
// texto UTF-8; os bytes originais voltam exatamente aqui, ou o build para.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const assetsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "client", "src", "assets");
const manifest = JSON.parse(readFileSync(join(assetsDir, "sha256.json"), "utf8"));
let total = 0;
for (const [name, expected] of Object.entries(manifest)) {
  const b64 = readFileSync(join(assetsDir, name + ".b64"), "utf8").replace(/\s+/g, "");
  const bytes = Buffer.from(b64, "base64");
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) {
    throw new Error(`Imagem ${name}: sha256 ${actual} != esperado ${expected}`);
  }
  const out = join(assetsDir, name);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, bytes);
  total += bytes.length;
}
console.log(`${Object.keys(manifest).length} imagens reconstruídas (${total} bytes), sha256 confere em todas`);
