// Roda a suíte e exige cobertura mínima POR ARQUIVO. O "all files" do Node soma todas as instâncias de
// módulo carregadas pelos testes (páginas são recarregadas a cada load) e não serve de limite.
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'

const MIN_LINES = 90, MIN_BRANCHES = 80
const files = readdirSync('test').filter((f) => f.endsWith('.test.mjs')).map((f) => `test/${f}`)
const r = spawnSync(process.execPath, ['--test', '--experimental-test-coverage',
  ...['app-side', 'app-service', 'page', 'secondary-widget', 'utils', 'setting', 'legacy', 'scripts/legacy-i18n.js']
    .map((d) => `--test-coverage-include=${d.endsWith('.js') ? d : `${d}/**`}`),
  // legacy/shared/** é cópia vendorizada do runtime 1.0 (DeviceRuntimeCore), não código nosso: fica fora do gate.
  '--test-coverage-exclude=legacy/shared/**', ...files],
{ encoding: 'utf8' })
process.stdout.write(r.stdout)
process.stderr.write(r.stderr)

// Node 22 prefixa as linhas da tabela com "#", Node 24 com "ℹ". O nome do arquivo vem sem diretório.
const rows = [...r.stdout.matchAll(/^(?:#|\u2139)\s+(\S+\.js)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/gm)]
if (!rows.length) {
  console.error('\nCobertura não encontrada na saída do node --test (formato não reconhecido).')
  process.exit(r.status || 1)
}
const low = rows
  .filter(([, , l, b]) => +l < MIN_LINES || +b < MIN_BRANCHES)
  .map(([, f, l, b]) => `${f}: ${l}% linhas, ${b}% branches`)
if (low.length) console.error(`\nCobertura abaixo de ${MIN_LINES}%/${MIN_BRANCHES}%:\n  ${low.join('\n  ')}`)
process.exit(r.status || (low.length ? 1 : 0))
