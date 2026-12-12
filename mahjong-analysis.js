const WIND_VALUE = { east: 1, south: 2, west: 3, north: 4 };

// 理牌順：萬子→筒子→索子→字牌。赤五は通常の五の直後。
export function sortTilesForDisplay(tiles) {
  const codeOf = value => typeof value === "string" ? value : value.tile;
  return [...tiles].sort((a, b) => {
    const ac = codeOf(a), bc = codeOf(b);
    return tileIndex(ac) - tileIndex(bc) ||
      Number(ac[0] === "0") - Number(bc[0] === "0");
  });
}

export function tileIndex(code) {
  const rank = Number(code[0]);
  const suit = code[1];
  const offset = suit === "m" ? 0 : suit === "p" ? 9 : suit === "s" ? 18 : 27;
  return offset + (rank === 0 ? 4 : rank - 1);
}

export function indexCode(index) {
  return index < 27
    ? `${index % 9 + 1}${["m", "p", "s"][Math.floor(index / 9)]}`
    : `${index - 26}z`;
}

export function doraSuccessor(indicator, players = 4) {
  let rank = Number(indicator[0]);
  const suit = indicator[1];
  if (rank === 0) rank = 5;
  if (suit === "z") {
    if (rank <= 4) return `${rank === 4 ? 1 : rank + 1}z`;
    return `${rank === 7 ? 5 : rank + 1}z`;
  }
  if (players === 3 && suit === "m" && (rank === 1 || rank === 9)) {
    return rank === 1 ? "9m" : "1m";
  }
  return `${rank === 9 ? 1 : rank + 1}${suit}`;
}

export function doraIndicatorFromTile(tile, players = 4) {
  const rank = tile[0] === "0" ? 5 : Number(tile[0]);
  const suit = tile[1];
  if (suit === "z") {
    if (rank <= 4) return \`${rank === 1 ? 4 : rank - 1}}z\`;
    return \`${rank === 5 ? 7 : rank - 1}}z\`;
  }
  if (players === 3 && suit === "m" && (rank === 1 || rank === 9)) {
    return rank === 1 ? "9m" : "1m";
  }
  return \`${rank === 1 ? 9 : rank - 1}}${suit}}\`;
}

export function countIndicatorDora(tiles, indicators, players = 4) {
  const targets = indicators.map(indicator => tileIndex(doraSuccessor(indicator, players)));
  return tiles.reduce((count, tile) =>
    count + targets.filter(target => target === tileIndex(tile)).length, 0);
}

export function countAkaDora(tiles) {
  return tiles.reduce((count, tile) => count + (tile[0] === "0" ? 1 : 0), 0);
}

export function shantenOf(tiles, openCount = 0) {
  const counts = Array(34).fill(0);
  for (const tile of tiles) counts[tileIndex(tile)]++;
  let best = 8;
  const memo = new Set();

  function dfs(i, melds, taatsu, pair) {
    while (i < 34 && counts[i] === 0) i++;
    if (i >= 34) {
      const usableTaatsu = Math.min(taatsu, Math.max(0, 4 - openCount - melds));
      best = Math.min(best, 8 - 2 * (openCount + melds) - usableTaatsu - pair);
      return;
    }
    const key = counts.join("") + "|" + i + "|" + melds + "|" + taatsu + "|" + pair;
    if (memo.has(key)) return;
    memo.add(key);

    counts[i]--; dfs(i, melds, taatsu, pair); counts[i]++;
    if (counts[i] >= 3) {
      counts[i] -= 3; dfs(i, melds + 1, taatsu, pair); counts[i] += 3;
    }
    if (i < 27 && i % 9 <= 6 && counts[i + 1] && counts[i + 2]) {
      counts[i]--; counts[i + 1]--; counts[i + 2]--;
      dfs(i, melds + 1, taatsu, pair);
      counts[i]++; counts[i + 1]++; counts[i + 2]++;
    }
    if (counts[i] >= 2) {
      counts[i] -= 2; dfs(i, melds, taatsu, pair === 0 ? 1 : pair); counts[i] += 2;
      if (taatsu < 4) {
        counts[i] -= 2; dfs(i, melds, taatsu + 1, pair); counts[i] += 2;
      }
    }
    if (taatsu < 4 && i < 27) {
      if (i % 9 <= 7 && counts[i + 1]) {
        counts[i]--; counts[i + 1]--; dfs(i, melds, taatsu + 1, pair); counts[i]++; counts[i + 1]++;
      }
      if (i % 9 <= 6 && counts[i + 2]) {
        counts[i]--; counts[i + 2]--; dfs(i, melds, taatsu + 1, pair); counts[i]++; counts[i + 2]++;
      }
    }
  }

  dfs(0, 0, 0, 0);
  if (openCount === 0) {
    const pairs = counts.reduce((n, c) => n + (c >= 2 ? 1 : 0), 0);
    const distinct = counts.reduce((n, c) => n + (c > 0 ? 1 : 0), 0);
    best = Math.min(best, 6 - pairs + Math.max(0, 7 - distinct));
    const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
    const unique = orphans.filter(i => counts[i] > 0).length;
    const hasPair = orphans.some(i => counts[i] >= 2);
    best = Math.min(best, 13 - unique - (hasPair ? 1 : 0));
  }
  return best;
}

const clamp = value => Math.max(0, Math.min(100, value));

export function analyzeYakuTargets(tiles, melds = [], roundWind = "east", seatWind = "east") {
  const all = [...tiles, ...melds.flatMap(m => m.tiles || [])];
  const counts = Array(34).fill(0);
  all.forEach(tile => counts[tileIndex(tile)]++);
  const total = all.length || 1;
  const suitCounts = {
    m: counts.slice(0, 9).reduce((a, b) => a + b, 0),
    p: counts.slice(9, 18).reduce((a, b) => a + b, 0),
    s: counts.slice(18, 27).reduce((a, b) => a + b, 0)
  };
  const honorCount = counts.slice(27).reduce((a, b) => a + b, 0);
  const sortedSuits = Object.entries(suitCounts).sort((a, b) => b[1] - a[1]);
  const dominantSuit = sortedSuits[0][0];
  const dominantCount = sortedSuits[0][1];
  const otherSuitCount = total - dominantCount - honorCount;
  const terminalHonorCount = counts.reduce((sum, count, index) => {
    const terminal = index < 27 ? index % 9 === 0 || index % 9 === 8 : true;
    return sum + (terminal ? count : 0);
  }, 0);
  const simpleCount = total - terminalHonorCount;
  const pairCount = counts.filter(n => n >= 2).length;
  const tripletCount = counts.filter(n => n >= 3).length;
  const hasOpenSequence = melds.some(m => m.type === "run");
  const closed = melds.every(m => m.type === "ankan");
  const noMelds = melds.length === 0;
  const openTripletMelds = melds.filter(m => ["triplet", "daiminkan", "shouminkan"].includes(m.type)).length;
  const concealedTripletCount = Math.max(0, tripletCount - openTripletMelds);
  const kanCount = melds.filter(m => ["ankan", "daiminkan", "shouminkan"].includes(m.type)).length;
  const fixedTiles = melds.flatMap(m => m.tiles || []);
  const fixedOutsideTiles = fixedTiles.some(t => t[1] === "z" || Number(t[0]) === 1 || Number(t[0]) === 9);
  const fixedSuits = [...new Set(fixedTiles.filter(t => t[1] !== "z").map(t => t[1]))];
  const flushMeldCompatible = fixedSuits.length <= 1 && (!fixedSuits.length || fixedSuits[0] === dominantSuit);
  const chinitsuMeldCompatible = fixedTiles.every(t => t[1] === dominantSuit);
  const chantaMeldCompatible = melds.every(m => m.type !== "run" ||
    (m.tiles || []).some(t => t[1] === "z" || Number(t[0]) === 1 || Number(t[0]) === 9));
  let adjacentLinks = 0;
  let gapLinks = 0;
  for (const base of [0, 9, 18]) {
    for (let r = 0; r < 8; r++) if (counts[base + r] && counts[base + r + 1]) adjacentLinks++;
    for (let r = 0; r < 7; r++) if (counts[base + r] && counts[base + r + 2]) gapLinks++;
  }
  const sequencePotential = adjacentLinks + gapLinks * 0.55;
  const valueWindRanks = [...new Set([WIND_VALUE[roundWind], WIND_VALUE[seatWind]])].map(n => 26 + n);
  const dragonIndexes = [31, 32, 33];
  const valueHonorIndexes = [...new Set([...valueWindRanks, ...dragonIndexes])];
  const targets = [];
  const add = (name, desc, han, fu, potential, extra = {}) => {
    const score = clamp(potential);
    if (score >= 42) targets.push({ name, desc, han, fu, potential: score, ...extra });
  };

  // Tanyao is viable only when the number of terminal/honor tiles is small enough to shed.
  if (!fixedOutsideTiles && terminalHonorCount <= 3 && simpleCount >= 8) {
    add("断么九", `么九牌・字牌が${terminalHonorCount}枚。2〜8の数牌を中心に残す`, 1, 30, 88 - terminalHonorCount * 13);
  }

  // Flush routes are evaluated from suit concentration, not merely the existence of one suit.
  if (flushMeldCompatible && dominantCount >= 6 && dominantCount + honorCount >= 9 && otherSuitCount <= 4) {
    add("混一色", `${dominantSuit === "m" ? "萬子" : dominantSuit === "p" ? "筒子" : "索子"}${dominantCount}枚＋字牌${honorCount}枚に集中。別色は${otherSuitCount}枚`, closed ? 3 : 2,
      30, 44 + (dominantCount + honorCount - 9) * 7 - otherSuitCount * 5);
  }
  if (chinitsuMeldCompatible && dominantCount >= 8 && honorCount === 0 && otherSuitCount <= 5) {
    add("清一色", `同一色が${dominantCount}枚。別色${otherSuitCount}枚を整理する一色手ルート`, closed ? 6 : 5,
      30, 43 + (dominantCount - 8) * 8 - otherSuitCount * 5);
  }

  // Chiitoitsu and Toitoi are intentionally separated: pairs alone do not make a Toitoi route.
  if (noMelds && tripletCount === 0 && pairCount >= 4) {
    add("七対子", `対子${pairCount}組。刻子手ではなく7種類の対子を完成させるルート`, 2, 25,
      43 + (pairCount - 4) * 13);
  }
  if (!hasOpenSequence && tripletCount >= 1 && pairCount >= 3) {
    const toitoiFit = 35 + tripletCount * 18 + (pairCount - 2) * 7 - sequencePotential * 6;
    add("対々和", `刻子${tripletCount}組・対子候補${pairCount}組。順子系のつながりを崩して刻子4組＋雀頭を目指す`, 2, 40,
      toitoiFit);
  }

  for (const index of valueHonorIndexes) {
    if (counts[index] >= 2) {
      const name = index >= 31 ? ({ 31: "白", 32: "發", 33: "中" })[index] : ({ 27: "東", 28: "南", 29: "西", 30: "北" })[index];
      add(name + "（役牌）", `${name}が${counts[index]}枚。刻子にすれば1翻`, 1, 30, 62 + Math.min(1, counts[index] - 2) * 15);
    }
  }

  if (concealedTripletCount >= 3) {
    add("三暗刻", `暗刻相当が${concealedTripletCount}組。鳴いていない刻子を維持する`, 2, 50, 55 + concealedTripletCount * 10);
  }
  if (concealedTripletCount >= 4 && melds.every(m => m.type === "ankan")) {
    add("四暗刻", "4組すべてを暗刻にし、雀頭で和了する形", 13, 0, 92, { limit: "yakuman" });
  }

  // Sequence-oriented targets.
  const runsByStart = [];
  for (let suit = 0; suit < 3; suit++) {
    const base = suit * 9;
    for (let start = 0; start <= 6; start++) {
      const copies = Math.min(counts[base + start], counts[base + start + 1], counts[base + start + 2]);
      if (copies > 0) runsByStart.push({ suit, start, copies });
    }
  }
  if (closed) add("門前リーチ", "門前を維持してテンパイ後にリーチを宣言するルート", 1, 30, 54);

  if (closed && tripletCount === 0 && sequencePotential >= 4) {
    const valuePair = valueHonorIndexes.some(index => counts[index] >= 2);
    if (!valuePair) add("平和", "門前で順子中心。役牌以外の雀頭と両面待ちを作る方向", 1, 30,
      44 + Math.min(5, sequencePotential) * 8);
  }
  const repeatedRuns = runsByStart.filter(run => {
    const base = run.suit * 9 + run.start;
    return counts[base] >= 2 && counts[base + 1] >= 2 && counts[base + 2] >= 2;
  }).length;
  if (closed && repeatedRuns >= 2) add("二盃口", "同じ順子2組の対を2組作れる牌構成", 3, 30, 78);
  else if (closed && repeatedRuns === 1) add("一盃口", "同じ順子を2組作れる牌構成", 1, 30, 68);

  let bestSanshoku = 0;
  for (let start = 0; start <= 6; start++) {
    const complete = [0, 1, 2].filter(suit => {
      const base = suit * 9 + start;
      return counts[base] && counts[base + 1] && counts[base + 2];
    }).length;
    if (complete > bestSanshoku) bestSanshoku = complete;
  }
  if (bestSanshoku >= 2) add("三色同順", `同じ数字並びの順子が${bestSanshoku}色に見える`, 2, 30, 45 + bestSanshoku * 15);

  let bestIttsu = 0;
  for (let suit = 0; suit < 3; suit++) {
    const base = suit * 9;
    const bands = [
      counts[base] && counts[base + 1] && counts[base + 2],
      counts[base + 3] && counts[base + 4] && counts[base + 5],
      counts[base + 6] && counts[base + 7] && counts[base + 8]
    ].filter(Boolean).length;
    bestIttsu = Math.max(bestIttsu, bands);
  }
  if (bestIttsu >= 2) add("一気通貫", `同一色で123・456・789のうち${bestIttsu}ブロックが揃っている`, closed ? 2 : 1, 30, 42 + bestIttsu * 17);

  // Outside-hand routes require substantial terminal/honor density and sequence capacity.
  if (chantaMeldCompatible && terminalHonorCount >= 6 && sequencePotential >= 2 && terminalHonorCount < total) {
    const hasHonors = honorCount > 0;
    add(hasHonors ? "混全帯么九" : "純全帯么九",
      `么九牌・字牌が${terminalHonorCount}枚。各面子に么九牌を含む形へ寄せる`,
      hasHonors ? (closed ? 2 : 1) : (closed ? 3 : 2), 30,
      38 + terminalHonorCount * 4 + Math.min(3, sequencePotential) * 3);
  }
  if (!hasOpenSequence && terminalHonorCount === total && pairCount >= 2 && sequencePotential < 4) {
    add("混老頭", `么九牌・字牌が${terminalHonorCount}枚で対子が${pairCount}組。刻子系との複合を目指す`, 2, 40,
      45 + (terminalHonorCount - 10) * 6 + pairCount * 3, { extraHan: tripletCount >= 1 ? 2 : 0 });
  }

  // Honor, terminal and kans yaku are judged from the actual locked tile groups.
  const windIndexes = [27, 28, 29, 30];
  const windTriplets = windIndexes.filter(i => counts[i] >= 3).length;
  const windPairs = windIndexes.filter(i => counts[i] >= 2).length;
  const dragonPairs = dragonIndexes.filter(i => counts[i] >= 2).length;
  const dragonTriplets = dragonIndexes.filter(i => counts[i] >= 3).length;
  const dragonKindsPresent = dragonIndexes.filter(i => counts[i] > 0).length;
  if (dragonTriplets === 3) add("大三元", "白・發・中の3種類すべてが刻子", 13, 0, 100, { limit: "yakuman" });
  else if (dragonKindsPresent === 3 && dragonTriplets >= 1 && dragonPairs >= 2) {
    add("小三元", `三元牌3種類を保有し、刻子${dragonTriplets}組・対子候補${dragonPairs}組`, 2, 40, 67, { extraHan: 2 });
  }
  if (windTriplets === 4) add("大四喜", "東・南・西・北の4種類すべてが刻子", 13, 0, 100, { limit: "double-yakuman" });
  else if (windTriplets === 3 && windPairs === 4) {
    add("小四喜", "風牌3種類が刻子、残る1種類が雀頭候補", 13, 0, 92, { limit: "double-yakuman" });
  }
  if (suitCounts.m + suitCounts.p + suitCounts.s === 0) {
    add("字一色", "手牌が字牌のみで構成", 13, 0, 100, { limit: "yakuman" });
  }
  if (honorCount === 0 && terminalHonorCount === total) {
    add("清老頭", "数牌の1・9だけで構成", 13, 0, 100, { limit: "yakuman" });
  }
  if (kanCount >= 4) add("四槓子", "槓が4組", 13, 0, 100, { limit: "yakuman" });
  else if (kanCount === 3) add("三槓子", "槓が3組", 2, 50, 88);

  let bestSanshokuDoukou = 0;
  for (let rank = 0; rank < 9; rank++) {
    const count = [0, 1, 2].filter(suit => counts[suit * 9 + rank] >= 3).length;
    bestSanshokuDoukou = Math.max(bestSanshokuDoukou, count);
  }
  if (bestSanshokuDoukou >= 2) add("三色同刻", `同じ数字の刻子が${bestSanshokuDoukou}色にある`, 2, 40, 48 + bestSanshokuDoukou * 18);

  // Kokushi and other special hands.
  const orphanIndexes = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  const orphanUnique = orphanIndexes.filter(i => counts[i] > 0).length;
  const orphanTotal = orphanIndexes.reduce((sum, i) => sum + counts[i], 0);
  const orphanPair = orphanIndexes.some(i => counts[i] >= 2);
  if (noMelds && orphanTotal === total && orphanUnique >= 9) {
    add("国士無双", `么九牌・字牌13種類のうち${orphanUnique}種類を保有`, 13, 0,
      35 + orphanUnique * 5 + (orphanPair ? 8 : 0), { limit: "yakuman" });
  }
  const greenIndexes = [19, 20, 21, 23, 25, 32];
  const greenCount = greenIndexes.reduce((sum, i) => sum + counts[i], 0);
  if (greenCount === total && total >= 10) add("緑一色", "緑一色に使える牌だけで構成", 13, 0, 100, { limit: "yakuman" });

  return targets.sort((a, b) => b.potential * (0.5 + Math.min(6, b.han + (b.extraHan || 0)) * 0.08) -
    a.potential * (0.5 + Math.min(6, a.han + (a.extraHan || 0)) * 0.08));
}

export function compareDiscardCandidates(a, b, strategy = "balanced") {
  // When every other metric ties, keep aka-dora and discard the ordinary five first.
  const redPenalty = candidate => candidate.discard[0] === "0" ? 1 : 0;
  const tie = redPenalty(a) - redPenalty(b) ||
    (a.discard < b.discard ? -1 : a.discard > b.discard ? 1 : 0);
  if (strategy === "tenpai") {
    return a.sh - b.sh || b.outs - a.outs || b.goalValue - a.goalValue || tie;
  }
  if (strategy === "value") {
    return b.goalValue - a.goalValue || b.estimatedValue - a.estimatedValue ||
      a.sh - b.sh || b.outs - a.outs || tie;
  }
  const rank = c => -c.sh * 100 + Math.log1p(c.outs) * 18 + c.goalValue * 0.6;
  return rank(b) - rank(a) || a.sh - b.sh || b.outs - a.outs || tie;
}

export function rankDiscardCandidates(candidates, strategy = "balanced") {
  return [...candidates].sort((a, b) => compareDiscardCandidates(a, b, strategy));
}
