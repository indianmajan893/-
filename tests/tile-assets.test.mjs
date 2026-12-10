import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const expected = {
  honors: ["east","south","west","north","white","green","red"],
  manzu: ["0m","1m","2m","3m","4m","5m","6m","7m","8m","9m"],
  souzu: ["0s","1s","2s","3s","4s","5s","6s","7s","8s","9s"],
  pinzu: ["0p","1p","2p","3p","4p","5p","6p","7p","8p","9p"]
};

for (const [group, expectedIds] of Object.entries(expected)) {
  const svg = await readFile(new URL("../assets/tiles/" + group + ".svg", import.meta.url), "utf8");
  const symbols = [...svg.matchAll(/<symbol id="tile-([^"]+)" viewBox="0 0 33 47"><image width="33" height="47" href="data:image\/webp;base64,([^"]+)"\/><\/symbol>/g)];
  assert.deepEqual(symbols.map(x=>x[1]), expectedIds, group + " must contain every expected individual tile exactly once and in order");
  for (const [, id, encoded] of symbols) {
    const bytes = Buffer.from(encoded, "base64");
    assert.equal(bytes.toString("ascii",0,4), "RIFF", group + "/" + id + " must be a valid WebP RIFF payload");
    assert.equal(bytes.toString("ascii",8,12), "WEBP", group + "/" + id + " must have a WebP header");
    assert.ok(bytes.length > 50, group + "/" + id + " image payload is unexpectedly short");
  }
}
console.log("All 37 individual tile image assets passed.");
