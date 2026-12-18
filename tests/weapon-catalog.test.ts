import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { ENHANCEMENT_RATES, MAX_ENHANCEMENT_LEVEL, RAID_MAX_HP, weaponAttack } from "../lib/adventure";
import { getWeaponDefinition, getWeaponDrawVariants, isWeaponId, rollWeapon, WEAPON_CATALOG, WEAPON_DRAW_CATALOG, WEAPON_TONE_MULTIPLIERS, WEAPON_TONE_WEIGHTS } from "../lib/weapon-catalog";

const FAMILIES = ["club", "mace", "sword", "bow", "pistol", "popgun"] as const;

test("the archive keeps all thirty original weapons byte-for-byte while adding sixty distinct comic weapons", () => {
  assert.equal(WEAPON_CATALOG.length, 90);
  assert.equal(new Set(WEAPON_CATALOG.map(({ id }) => id)).size, 90);
  assert.equal(new Set(WEAPON_CATALOG.map(({ name }) => name)).size, 90);
  const originals = WEAPON_CATALOG.filter(weapon => weapon.comicArt === null);
  assert.equal(originals.length, 30);
  const originalMetadata = originals.map(({ drawable: _drawable, comicArt: _comicArt, ...original }) => original);
  // Captured before the expansion: includes every original ID, name, story and combat stat.
  assert.equal(createHash("sha256").update(JSON.stringify(originalMetadata)).digest("hex"),
    "84f1a0e97041982bf5245e82b5f0cea57791958ed606adcf3d3dc5a8b34157ae");
  const comics = WEAPON_CATALOG.filter(weapon => weapon.comicArt !== null);
  assert.equal(comics.length, 60);
  assert.equal(new Set(comics.map(({ comicArt }) => comicArt)).size, 60);
  assert.ok(comics.every(weapon => weapon.comicArt === weapon.id && weapon.drawable));
  for (let tone = 0; tone < 5; tone += 1) {
    for (const family of FAMILIES) {
      assert.equal(comics.filter(weapon => weapon.tone === tone && weapon.family === family).length, 2);
    }
  }
  for (const weapon of WEAPON_CATALOG) {
    assert.ok(weapon.name.trim() && weapon.description.trim());
    assert.ok(isWeaponId(weapon.id));
    assert.equal(getWeaponDefinition(weapon.id), weapon);
  }
});

test("new draws retain only three starter weapons and exclude the twenty-seven archived originals", () => {
  assert.equal(WEAPON_DRAW_CATALOG.length, 63);
  assert.deepEqual(WEAPON_DRAW_CATALOG, WEAPON_CATALOG.filter(weapon => weapon.drawable));
  assert.deepEqual(WEAPON_DRAW_CATALOG.filter(weapon => weapon.comicArt === null).map(({ id }) => id), ["club", "sword", "popgun"]);
  const retired = WEAPON_CATALOG.filter(weapon => !weapon.drawable);
  assert.equal(retired.length, 27);
  for (const weapon of retired) {
    assert.ok(isWeaponId(weapon.id), "retired ownership IDs remain accepted");
    assert.equal(getWeaponDefinition(weapon.id), weapon, "held retired weapons keep their exact definition");
    assert.equal(weapon.comicArt, null);
  }
});

test("legacy aliases resolve to the original common weapon without expanding accepted new IDs", () => {
  for (const [legacy, current] of [["marshmallow-hammer", "mace"], ["starlight-spoon", "club"], ["carrot-sword", "sword"]]) {
    assert.equal(getWeaponDefinition(legacy), getWeaponDefinition(current));
    assert.equal(getWeaponDefinition(legacy)!.tone, 0);
    assert.equal(isWeaponId(legacy), false);
  }
  for (const family of FAMILIES) assert.equal(getWeaponDefinition(family)!.tone, 0);
  for (const value of [null, undefined, 0, {}, [], "", "__proto__", "constructor", "unknown-weapon", "Club"]) {
    assert.equal(getWeaponDefinition(value), null);
    assert.equal(isWeaponId(value), false);
  }
});

test("discovery probabilities total exactly ten thousand and every interval boundary selects its intended pool", () => {
  assert.deepEqual(WEAPON_TONE_WEIGHTS, [7000, 2200, 600, 180, 20]);
  assert.equal(WEAPON_TONE_WEIGHTS.reduce((sum, weight) => sum + weight, 0), 10_000);
  const intervals = [[0, 6999], [7000, 9199], [9200, 9799], [9800, 9979], [9980, 9999]];
  for (const [tone, [first, last]] of intervals.entries()) {
    for (let family = 0; family < FAMILIES.length; family += 1) {
      assert.equal(rollWeapon(first, family).tone, tone);
      assert.equal(rollWeapon(last, family).tone, tone);
      assert.equal(rollWeapon(first, family).family, FAMILIES[family]);
      assert.equal(rollWeapon(last, family).family, FAMILIES[family]);
    }
  }
});

test("exhausting all three independent roll domains preserves tier weights, equal family chances and uniform variants", () => {
  const countById = new Map<string, number>();
  const countByFamily = new Map<string, number>();
  const countByTone = new Map<number, number>();
  for (let toneRoll = 0; toneRoll < 10_000; toneRoll += 1) {
    for (let familyRoll = 0; familyRoll < 6; familyRoll += 1) {
      const variants = getWeaponDrawVariants(toneRoll, familyRoll);
      // Six is divisible by every pool size (two comic weapons plus an optional starter).
      for (let variantStep = 0; variantStep < 6; variantStep += 1) {
        const weapon = rollWeapon(toneRoll, familyRoll, variantStep % variants.length);
        assert.ok(weapon.drawable);
        countById.set(weapon.id, (countById.get(weapon.id) ?? 0) + 1);
        countByFamily.set(weapon.family, (countByFamily.get(weapon.family) ?? 0) + 1);
        countByTone.set(weapon.tone, (countByTone.get(weapon.tone) ?? 0) + 1);
      }
    }
  }
  assert.equal(countById.size, 63);
  for (const weapon of WEAPON_DRAW_CATALOG) {
    const variantCount = WEAPON_DRAW_CATALOG.filter(other => other.tone === weapon.tone && other.family === weapon.family).length;
    assert.equal(countById.get(weapon.id), WEAPON_TONE_WEIGHTS[weapon.tone] * 6 / variantCount);
  }
  for (const weapon of WEAPON_CATALOG.filter(weapon => !weapon.drawable)) assert.equal(countById.has(weapon.id), false);
  for (const family of FAMILIES) assert.equal(countByFamily.get(family), 60_000);
  for (const [tone, weight] of WEAPON_TONE_WEIGHTS.entries()) assert.equal(countByTone.get(tone), weight * 36);
});

test("every eligible variant can be selected explicitly without changing its family or discovery tone", () => {
  const firstRollByTone = [0, 7000, 9200, 9800, 9980];
  const seen = new Set<string>();
  for (const [tone, toneRoll] of firstRollByTone.entries()) {
    for (const [familyRoll, family] of FAMILIES.entries()) {
      const variants = getWeaponDrawVariants(toneRoll, familyRoll);
      const expectedCount = tone === 0 && ["club", "sword", "popgun"].includes(family) ? 3 : 2;
      assert.equal(variants.length, expectedCount);
      for (const [variantRoll, expected] of variants.entries()) {
        const actual = rollWeapon(toneRoll, familyRoll, variantRoll);
        assert.equal(actual, expected);
        assert.equal(actual.tone, tone);
        assert.equal(actual.family, family);
        seen.add(actual.id);
      }
      assert.throws(() => rollWeapon(toneRoll, familyRoll, variants.length));
      assert.equal(rollWeapon(toneRoll, familyRoll), variants[0], "omitted variant index remains deterministic for old callers");
    }
  }
  assert.equal(seen.size, 63);
});

test("out-of-range, fractional and nonfinite random results cannot select a weapon", () => {
  for (const value of [-1, 10_000, 10_001, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => rollWeapon(value, 0));
    assert.throws(() => getWeaponDrawVariants(value, 0));
  }
  for (const value of [-1, 6, 7, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => rollWeapon(0, value));
    assert.throws(() => getWeaponDrawVariants(0, value));
  }
  for (const value of [-1, 3, 4, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => rollWeapon(0, 0, value));
  }
  assert.throws(() => rollWeapon(7000, 0, 2), "two-variant pools reject an index valid only for starter pools");
});

test("all ninety weapons stay below raid HP through +15 with monotonic damage and stable range", () => {
  assert.equal(MAX_ENHANCEMENT_LEVEL, 15);
  // The previously shipped balance update eased these rates; event skins must
  // preserve that production balance, rather than reintroducing the old table.
  assert.deepEqual(ENHANCEMENT_RATES, [100, 85, 70, 55, 40, 25, 7, 4.5, 3, 1.5, 1, 0.75, 0.5, 0.25, 0.1]);
  assert.equal(ENHANCEMENT_RATES.length, MAX_ENHANCEMENT_LEVEL);
  let largest = 0;
  for (const weapon of WEAPON_CATALOG) {
    assert.equal(weapon.range, weapon.category === "melee" ? 2.2 : 6);
    assert.ok(Number.isInteger(weapon.cooldownMs) && weapon.cooldownMs >= 670);
    let previous = 0;
    for (let level = 0; level <= MAX_ENHANCEMENT_LEVEL; level += 1) {
      const damage = weaponAttack(weapon.baseAttack, level);
      assert.ok(Number.isInteger(damage) && damage > 0 && damage < RAID_MAX_HP);
      assert.ok(damage >= previous, `${weapon.id} damage never falls when enhanced`);
      largest = Math.max(largest, damage);
      previous = damage;
    }
  }
  assert.equal(largest, 70);
});

test("each discovery pool preserves family DPS budgets despite two stages of integer rounding", () => {
  for (const weapon of WEAPON_CATALOG) {
    for (let level = 0; level <= MAX_ENHANCEMENT_LEVEL; level += 1) {
      const dps = weaponAttack(weapon.baseAttack, level) * 1000 / weapon.cooldownMs;
      const target = (weapon.category === "melee" ? 10 : 9) * WEAPON_TONE_MULTIPLIERS[weapon.tone] * (1 + 0.12 * level);
      assert.ok(Math.abs(dps / target - 1) < 0.10, `${weapon.id}+${level} keeps the intended category DPS within 10% rounding tolerance`);
    }
  }
  for (const family of FAMILIES) {
    const variants = WEAPON_CATALOG.filter((weapon) => weapon.family === family);
    assert.equal(new Set(variants.map(({ cooldownMs }) => cooldownMs)).size, 1);
    assert.equal(new Set(variants.map(({ range }) => range)).size, 1);
    for (let tone = 0; tone < 5; tone += 1) {
      const sameTone = variants.filter(weapon => weapon.tone === tone);
      assert.equal(new Set(sameTone.map(({ baseAttack }) => baseAttack)).size, 1, "comic variants do not alter the existing combat budget");
      if (tone > 0) assert.ok(sameTone[0].baseAttack > variants.find(weapon => weapon.tone === tone - 1)!.baseAttack);
    }
  }
});
