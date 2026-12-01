const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

test('item refresh validates before writing and preserves historical rows', async t => {
  const script = await readFile(path.join(__dirname, '../scripts/update-items.cjs'), 'utf8');
  const original = "export const items = [\n"
    + "  { name: 'item_current', origin: 'Old', price: 1 },\n"
    + "  { name: 'item_historical', origin: 'Old Relic', price: 75 },\n"
    + "  { name: 'item_current', origin: 'Old', price: 1 },\n"
    + "];\nexport default items;\n";
  async function run(data, source = original, ok = true) {
    const writes = [];
    const errors = [];
    const process = {};
    await vm.runInNewContext(script, {
      __dirname: path.join(__dirname, '../scripts'),
      require: name => name === 'node:fs/promises' ? {
        readFile: async () => source,
        writeFile: async (file, value) => { writes.push(value); }
      } : require(name),
      fetch: async () => ({ ok, status: 503, json: async () => data }),
      AbortSignal,
      console: { log() {}, error: message => errors.push(message) },
      process
    });
    return { writes, errors, exitCode: process.exitCode };
  }

  await t.test('HTTP errors, empty catalogs and invalid costs never write', async () => {
    for (const data of [null, [], {}, { bad: { cost: -1 } },
      { bad: { cost: '100' } }, { bad: { cost: 1.5 } }, { bad: { cost: Infinity } }]) {
      const result = await run(data);
      assert.equal(result.exitCode, 1);
      assert.equal(result.writes.length, 0);
    }
    const result = await run({}, original, false);
    assert.match(result.errors[0], /HTTP 503/);
    assert.equal(result.writes.length, 0);
  });

  await t.test('merge handles duplicates, recipes, missing fields and escaped names idempotently', async () => {
    const data = {
      current: { dname: "Crella's \\ Crozier", cost: 4800 },
      recipe_new: { cost: 300 },
      neutral: { dname: 'Neutral' }
    };
    const result = await run(data);
    assert.equal(result.errors.length, 0);
    const output = result.writes[0];
    assert.ok(output.includes("  { name: 'item_historical', origin: 'Old Relic', price: 75 },"));
    const compiled = require('typescript').transpileModule(output, {
      compilerOptions: { module: require('typescript').ModuleKind.CommonJS }
    }).outputText;
    const sandbox = { exports: {} };
    vm.runInNewContext(compiled, sandbox);
    assert.deepEqual(JSON.parse(JSON.stringify(sandbox.exports.items)), [
      { name: 'item_current', origin: data.current.dname, price: 4800 },
      { name: 'item_historical', origin: 'Old Relic', price: 75 },
      { name: 'item_current', origin: data.current.dname, price: 4800 },
      { name: 'item_recipe_new', origin: 'recipe_new', price: 300 },
      { name: 'item_neutral', origin: 'Neutral', price: 0 }
    ]);
    const repeat = await run(data, output);
    assert.equal(repeat.errors.length, 0);
    assert.equal(repeat.writes.length, 0);
    const malformed = await run(data, original.replace('  {', '    {'));
    assert.equal(malformed.exitCode, 1);
    assert.equal(malformed.writes.length, 0);
  });
});
