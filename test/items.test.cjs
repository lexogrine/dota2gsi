const assert = require('node:assert/strict');
const { test } = require('node:test');

// OpenDota constants/items snapshot, 2026-11-23, Dota 7.42.
const newItems = [
  ['horn_of_battle_greater', 'Greater Horn of Battle', 0],
  ['bloodslinger', 'Bloodslinger', 925],
  ['caduceus', 'Caduceus', 5400],
  ['ristuls_devotion', "Ristul's Devotion", 3800],
  ['berserkers_sabatons', 'Sabatons of Mordiggian', 5950],
  ['skypiercer', 'Skypiercer', 6000],
  ['starforge', 'Starforge', 6000],
  ['red_ledger', 'Red Ledger', 0],
  ['brick', 'Brick', 0],
  ['balmhook', 'Balmhook', 0],
  ['vile_phial', 'Vile Phial', 0],
  ['helm_of_the_hivemind', 'Helm of the Hivemind', 0]
];

for (const format of ['CJS', 'ESM']) {
  test(`${format}: item catalog`, async t => {
    const { getItem } = format === 'CJS'
      ? require('@lexogrine/dotagsi')
      : await import('@lexogrine/dotagsi');

    for (const [key, origin, price] of newItems) {
      await t.test(`7.42 ${key}`, () => {
        const name = `item_${key}`;
        assert.deepEqual(getItem(name), { name, origin, price });
      });
    }

    await t.test('current costs, recipes, fallback names and escaped apostrophes', () => {
      for (const [key, origin, price] of [
        ['quarterstaff', 'Quarterstaff', 900],
        ['arcane_boots', 'Arcane Boots', 1500],
        ['specialists_array', "Specialist's Array", 2550],
        ['recipe_bloodslinger', 'recipe_bloodslinger', 420],
        ['recipe_caduceus', 'Caduceus Recipe', 600],
        ['recipe_starforge', 'Starforge Recipe', 450],
        ['recipe_skypiercer', 'Skypiercer Recipe', 300],
        ['recipe_berserkers_sabatons', 'recipe_berserkers_sabatons', 2000],
        ['idol_of_screeauk', "Idol of Scree'auk", 0]
      ]) {
        const name = `item_${key}`;
        assert.deepEqual(getItem(name), { name, origin, price });
      }
    });

    await t.test('historical entries remain accessible and unknown fallback is unchanged', () => {
      assert.deepEqual(getItem('item_voidwalker_scythe'), {
        name: 'item_voidwalker_scythe', origin: 'Voidwalker Scythe', price: 3900
      });
      assert.deepEqual(getItem('item_recipe_samurai_tabi'), {
        name: 'item_recipe_samurai_tabi', origin: 'Recipe: Samurai Tabi', price: 1100
      });
      assert.deepEqual(getItem('item_unknown_regression'), {
        name: 'item_unknown_regression', origin: 'unknown', price: 0
      });
    });
  });
}
