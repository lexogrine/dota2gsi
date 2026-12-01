const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const ts = require('typescript');

const sourceUrl = 'https://api.opendota.com/api/constants/items';
const catalogPath = path.join(__dirname, '../src/items.ts');
const quote = value => `'${JSON.stringify(value).slice(1, -1).replace(/'/g, "\\'")}'`;
const render = item => `{ name: ${quote(item.name)}, origin: ${quote(item.origin)}, price: ${item.price} }`;

async function main() {
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`OpenDota returned HTTP ${response.status}`);
  const data = await response.json();
  if (!data || Array.isArray(data) || typeof data !== 'object' || !Object.keys(data).length) {
    throw new Error('OpenDota returned an empty or invalid item catalog');
  }
  const current = new Map(Object.entries(data).map(([key, item]) => {
    if (!/^[a-z0-9_]+$/.test(key) || !item || typeof item !== 'object'
      || (item.dname != null && typeof item.dname !== 'string')
      || (item.cost != null && (!Number.isSafeInteger(item.cost) || item.cost < 0))) {
      throw new Error(`Invalid OpenDota item: ${key}`);
    }
    const name = `item_${key}`;
    return [name, { name, origin: item.dname || key, price: item.cost || 0 }];
  }));

  const source = await fs.readFile(catalogPath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText;
  const sandbox = { exports: {} };
  vm.runInNewContext(compiled, sandbox, { timeout: 1000 });
  const existing = sandbox.exports.items;
  if (!Array.isArray(existing) || !existing.length) throw new Error('Invalid existing catalog');
  const seen = new Set();
  let matched = 0;
  let updated = 0;
  // Keep historical rows and surrounding formatting, including duplicate IDs.
  let output = source.replace(/^  \{ name: '(?:\\.|[^'\\])*', origin: '(?:\\.|[^'\\])*', price: \d+ \},$/gm, line => {
    const previous = existing[matched++];
    const item = current.get(previous.name);
    seen.add(previous.name);
    if (!item || (item.origin === previous.origin && item.price === previous.price)) return line;
    updated++;
    return `  ${render(item)},`;
  });
  if (matched !== existing.length) throw new Error('Unsupported catalog formatting; nothing written');
  const added = [...current.values()].filter(item => !seen.has(item.name));
  if (!/\n\];\nexport default items;\s*$/.test(output)) throw new Error('Missing catalog footer');
  output = output.replace('\n];\nexport default items;',
    `${added.map(item => `\n  ${render(item)},`).join('')}\n];\nexport default items;`);
  if (output !== source) await fs.writeFile(catalogPath, output);
  console.log(JSON.stringify({ source: sourceUrl, fetchedAt: new Date().toISOString(),
    catalogSha256: createHash('sha256').update(JSON.stringify([...current.values()])).digest('hex'),
    current: current.size, updatedRows: updated, added: added.length,
    retainedHistoricalRows: existing.filter(item => !current.has(item.name)).length,
    totalRows: existing.length + added.length, addedItems: added }, null, 2));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
