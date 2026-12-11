// Gera legacy/lib/strings.js a partir de page/i18n/*.po (uma só fonte de textos para o modern e o legacy).
// Só entram as chaves dos prefixos que o legacy usa (ex.: `dash.`, `list.`), para não carregar texto à toa no relógio 1.0.
// Uso: node scripts/legacy-i18n.js [--write]   (sem --write imprime). O build chama gen() e grava no pacote 1.0.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
// Tabela oficial de idiomas: hmSetting.getLanguage() devolve o NÚMERO (https://docs.zepp.com/docs/reference/related-resources/language-list/).
const CODES = ["zh-CN", "zh-TW", "en-US", "es-ES", "ru-RU", "ko-KR", "fr-FR", "de-DE", "id-ID", "pl-PL", "it-IT", "ja-JP", "th-TH", "ar-EG", "vi-VN", "pt-PT", "nl-NL", "tr-TR", "uk-UA", "iw-IL", "pt-BR", "ro-RO", "cs-CZ", "el-GR", "sr-RS", "ca-ES", "fi-FI", "nb-NO", "da-DK", "sv-SE", "hu-HU", "ms-MY", "sk-SK", "hi-IN"];

const parse = (src) => Object.fromEntries([...src.matchAll(/^msgid "(.*)"\nmsgstr "(.*)"$/gm)].map((m) => [m[1], m[2].replace(/\\"/g, '"').replace(/\\n/g, "\n")]));

function legacySources() {
  const out = [];
  for (const d of ["page", "utils", "app-side"]) {
    const dir = path.join(ROOT, "legacy", d);
    for (const f of fs.readdirSync(dir)) if (f.endsWith(".js")) out.push(fs.readFileSync(path.join(dir, f), "utf8"));
  }
  return out.join("\n");
}

function gen() {
  const src = legacySources();
  // prefixos usados: 'dash.x', `flow.${f}`; chaves soltas ('skip', 'taken')
  const prefixes = new Set([...src.matchAll(/['"`]([a-z]+)\.(?:\$\{|\w)/g)].map((m) => m[1]));
  const dir = path.join(ROOT, "page", "i18n");
  const strings = {};
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".po")).sort()) {
    const all = parse(fs.readFileSync(path.join(dir, f), "utf8"));
    strings[f.slice(0, -3)] = Object.fromEntries(Object.entries(all).filter(([k]) => (k.includes(".") ? prefixes.has(k.split(".")[0]) : src.includes(`'${k}'`))));
  }
  return `// Gerado por scripts/legacy-i18n.js a partir de page/i18n/*.po. Não edite: rode \`node scripts/legacy-i18n.js --write\`.\nexport const CODES = ${JSON.stringify(CODES)}\nexport const STRINGS = ${JSON.stringify(strings, null, 1)}\n`;
}

module.exports = { gen, CODES };
if (require.main === module) {
  const out = gen();
  if (process.argv.includes("--write")) fs.writeFileSync(path.join(ROOT, "legacy", "lib", "strings.js"), out);
  else process.stdout.write(out);
}
