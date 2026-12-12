import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sprite = await readFile(new URL("../assets/mahjong-tiles.svg", import.meta.url), "utf8");
const sourceDir = "../assets/riichi-tiles/Regular/";
const numbered = ["m","p","s"].flatMap(s => Array.from({length:9},(_,i)=>`${i+1}${s}`));
const honors = ["1z","2z","3z","4z","5z","6z","7z"];
const redFives = ["0m","0p","0s"];
const expected = [...numbered,...honors,...redFives];
const symbols = [...sprite.matchAll(/<symbol id="tile-([^"]+)" viewBox="0 0 300 400">([\s\S]*?)<\/symbol>/g)];
assert.deepEqual(symbols.map(x=>x[1]).sort(),expected.slice().sort(),"all 37 full riichi tile symbols must exist");
assert.equal(symbols.length,37,"there must be exactly 37 complete tile designs");
const honorFiles = {"1z":"Ton","2z":"Nan","3z":"Shaa","4z":"Pei","5z":"Haku","6z":"Hatsu","7z":"Chun"};
const sourceFile = code => {
 if(code.endsWith("z")) return honorFiles[code]+".svg";
 const suit=({m:"Man",p:"Pin",s:"Sou"})[code.at(-1)];
 const rank=code[0]==="0"?5:code[0];
 return suit+rank+(code[0]==="0"?"-Dora":"")+".svg";
};
for(const match of symbols){
 const id=match[1], body=match[2];
 const code=id.replace("tile-","");
 assert.match(body,/<image[^>]+Front\.svg/,code+" must use the original physical tile body");
 assert.ok(body.includes(sourceFile(code)),code+" must use its original matching face artwork");
 assert.equal((body.match(/<image\b/g)||[]).length,2,code+" must be one full tile body and one marking, without a nested second tile");
}
for(const file of ["Front.svg",...numbered.map(sourceFile),...honors.map(sourceFile),...redFives.map(sourceFile)]){
 const contents=await readFile(new URL(sourceDir+file,import.meta.url),"utf8");
 assert.ok(contents.includes('viewBox="0 0 300 400"'),file+" must retain the original 300×400 proportions");
}
const license=await readFile(new URL("../assets/riichi-tiles/LICENSE.md",import.meta.url),"utf8");
assert.match(license,/public domain|CC0/i,"the source license must remain documented");
console.log("All 37 complete original riichi tile designs passed.");
