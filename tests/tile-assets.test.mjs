import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const expected = {
  honors: ["east","south","west","north","white","green","red"],
  manzu: ["0m","1m","2m","3m","4m","5m","6m","7m","8m","9m"],
  souzu: ["0s","1s","2s","3s","4s","5s","6s","7s","8s","9s"],
  pinzu: ["0p","1p","2p","3p","4p","5p","6p","7p","8p","9p"]
};

let total = 0;
for (const [group, expectedIds] of Object.entries(expected)) {
  const svg = await readFile(new URL("../assets/tiles/" + group + ".svg", import.meta.url), "utf8");
  const symbols = [...svg.matchAll(/<symbol id="tile-([^"]+)" viewBox="0 0 33 47">([\s\S]*?)<\/symbol>/g)];
  assert.deepEqual(symbols.map(x => x[1]), expectedIds,
    group + " must contain every expected individual tile exactly once and in order");
  assert.ok(svg.includes("<linearGradient"), group + " must render its own scalable tile material");
  assert.ok(!/<image\b|data:image\//i.test(svg), group + " must not embed or paste raster artwork");
  for (const [, id, artwork] of symbols) {
    assert.match(artwork, /<rect\b/, group + "/" + id + " must draw a physical tile body");
    assert.doesNotMatch(artwork, /<image\b|data:image\//i,
      group + "/" + id + " must use native vector artwork");
    total++;
  }
}
assert.equal(total, 37, "all 37 tile faces must be present");

const manzu = await readFile(new URL("../assets/tiles/manzu.svg", import.meta.url), "utf8");
const pinzu = await readFile(new URL("../assets/tiles/pinzu.svg", import.meta.url), "utf8");
const souzu = await readFile(new URL("../assets/tiles/souzu.svg", import.meta.url), "utf8");
const honors = await readFile(new URL("../assets/tiles/honors.svg", import.meta.url), "utf8");
assert.match(manzu, />萬<|萬<\/text>/, "manzu must be rendered from Japanese glyphs");
assert.match(pinzu, /<circle\b/, "pinzu must be rendered from vector circles");
assert.match(souzu, /<path\b[\s\S]*<rect\b/, "souzu must be rendered from vector bamboo motifs");
for (const glyph of ["東","南","西","北","發","中"]) {
  assert.ok(honors.includes(glyph), "honors must retain " + glyph);
}
console.log("All 37 native vector mahjong tile faces passed.");
