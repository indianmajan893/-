import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const expected = {
  honors: ["east","south","west","north","white","green","red"],
  manzu: ["0m","1m","2m","3m","4m","5m","6m","7m","8m","9m"],
  souzu: ["0s","1s","2s","3s","4s","5s","6s","7s","8s","9s"],
  pinzu: ["0p","1p","2p","3p","4p","5p","6p","7p","8p","9p"]
};

let total=0;
for (const [group, expectedIds] of Object.entries(expected)) {
  const svg = await readFile(new URL("../assets/tiles/" + group + ".svg", import.meta.url), "utf8");
  const symbols = [...svg.matchAll(/<symbol id="tile-([^"]+)" viewBox="0 0 33 47">([\\s\\S]*?)<\\/symbol>/g)];
  assert.deepEqual(symbols.map(x=>x[1]), expectedIds, group + " must contain every expected individual tile exactly once and in order");
  for (const [, id, artwork] of symbols) {
    assert.ok(artwork.includes("<rect"), group + "/" + id + " must have a vector tile body");
    assert.ok(artwork.includes("<text") || artwork.includes("<circle") || artwork.includes("<g"), group + "/" + id + " must have vector face artwork");
    assert.ok(!artwork.includes("<image"), group + "/" + id + " must not rely on a low-resolution embedded bitmap");
    total++;
  }
}
assert.equal(total,37,"all 37 tile faces must have scalable vector artwork");
console.log("All 37 high-definition vector tile assets passed.");
