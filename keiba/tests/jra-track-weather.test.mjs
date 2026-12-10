import test from "node:test";
import assert from "node:assert/strict";
import {parseJraTrackPage,normalizeJraText} from "../supabase/functions/jra-track-weather-import/jra-track-weather-parser.js";

const fixture={
  url:"https://www.jra.go.jp/keiba/baba/index.html",
  title:"馬場情報（中山競馬場）",
  bodyText:"第5回中山競馬第2日（2026年12月6日（日曜）） 馬場状態（12月4日（金曜）正午現在） 天候：晴 芝 良 ダート 良 芝のクッション値 クッション値：9.6 含水率 ゴール前と4コーナーの含水率 週間情報 表はスクロールすることができます 11月27日（金曜）から12月6日（日曜） 12月6日（日曜）8時現在",
  tables:[
    [
      ["","27日（金曜）","28日（土曜）","29日（日曜）","30日（月曜）","1日（火曜）","2日（水曜）","3日（木曜）","4日（金曜）","5日（土曜）","6日（日曜）"],
      ["天候","晴","曇","雨","晴","晴","晴","晴","晴","晴","晴"],
      ["雨量（ミリメートル）","0.0","0.0","3.0","0.0","0.0","0.0","0.0","0.0","0.0","0.0"],
      ["芝コースの散水","なし","あり","あり","あり","あり","あり","あり","あり","あり","なし"]
    ],
    [
      ["ゴール前と4コーナーの含水率","",""],
      ["","ゴール前","4コーナー"],
      ["芝","13.0","14.0"],
      ["ダート","12.1","12.2"]
    ]
  ],
  selects:[
    {nearbyHeading:"芝のクッション値",selectedText:"8時20分",options:["8時20分","金曜正午"]},
    {nearbyHeading:"含水率",selectedText:"7時30分",options:["7時30分","金曜午前"]}
  ],
  svgTexts:[],
  scriptSnippets:[]
};

test("meeting date, venue, going and JRA measurements are parsed from their labeled fields",()=>{
  const parsed=parseJraTrackPage(fixture);
  assert.equal(parsed.venue,"中山");
  assert.equal(parsed.meetingDate,"2026-12-06");
  assert.equal(parsed.weather,"晴");
  assert.equal(parsed.turfGoing,"良");
  assert.equal(parsed.dirtGoing,"良");
  assert.equal(parsed.cushionValue,9.6);
  assert.equal(parsed.cushionTime,"08:20");
  assert.deepEqual(parsed.moisture.turf,{finishLine:13,fourthCorner:14});
  assert.deepEqual(parsed.moisture.dirt,{finishLine:12.1,fourthCorner:12.2});
  assert.equal(parsed.moistureTime,"07:30");
});

test("weekly weather correctly rolls the month boundary and distinguishes observed from forecast",()=>{
  const parsed=parseJraTrackPage(fixture);
  assert.equal(parsed.weeklyRange.start,"2026-11-27");
  assert.equal(parsed.weeklyRange.end,"2026-12-06");
  assert.equal(parsed.weeklyCutoff.date,"2026-12-06");
  assert.equal(parsed.weeklyRows.length,10);
  assert.equal(parsed.weeklyRows[0].date,"2026-11-27");
  assert.equal(parsed.weeklyRows[2].date,"2026-11-29");
  assert.equal(parsed.weeklyRows[2].rainfallMm,3);
  assert.equal(parsed.weeklyRows[2].observationKind,"observed");
  assert.equal(parsed.weeklyRows[9].date,"2026-12-06");
  assert.equal(parsed.weeklyRows[9].sprinkling,"なし");
  assert.equal(parsed.weeklyRows[9].observationKind,"observed");
});

test("a cushion chart without a labelled reading is not guessed from reference scale ticks",()=>{
  const noReading={...fixture,bodyText:fixture.bodyText.replace("クッション値：9.6","12 10 8 7")};
  assert.equal(parseJraTrackPage(noReading).cushionValue,null);
});

test("JRA text normalization preserves distinct Japanese field labels",()=>{
  assert.equal(normalizeJraText("  ゴール前　	 4コーナー \n 13.0 "), "ゴール前 4コーナー 13.0");
});
