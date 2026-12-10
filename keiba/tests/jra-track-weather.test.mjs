import test from "node:test";
import assert from "node:assert/strict";
import {parseJraTrackPage,normalizeJraText,parseJraMeasurementDateTime,parseJraMeasurementRecords,parseJraTrackConditionTimestamp,combineJraDynamicMeasurements} from "../supabase/functions/jra-track-weather-import/jra-track-weather-parser.js";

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

test("JRA dynamic measurement labels preserve exact Japanese local measurement date and time",()=>{
  const sunday=parseJraMeasurementDateTime("12月6日（日曜）7時00分","2026-12-06");
  assert.equal(sunday.date,"2026-12-06");
  assert.equal(sunday.time,"07:00");
  assert.equal(sunday.timestamp,"2026-12-05T22:00:00.000Z");
  const saturday=parseJraMeasurementDateTime("12月5日（土曜）5時30分","2026-12-06");
  assert.equal(saturday.date,"2026-12-05");
  assert.equal(saturday.time,"05:30");
  assert.equal(saturday.timestamp,"2026-12-04T20:30:00.000Z");
});

test("JRA dynamic fragments create one timestamped cushion row and separate turf/dirt moisture rows",()=>{
  const parsed=parseJraMeasurementRecords({
    courseCode:"B",venue:"阪神",meetingDate:"2026-12-06",
    cushionSourceUrl:"https://www.jra.go.jp/keiba/baba/_data_cushion.html",
    moistureSourceUrl:"https://www.jra.go.jp/keiba/baba/_data_moist.html",
    cushionUnits:[{timeLabel:"12月6日（日曜）7時00分",value:"7.8"}],
    moistureUnits:[{
      timeLabel:"12月6日（日曜）5時30分",
      turf:{finishLine:"13.3",fourthCorner:"11.3",finishLineCondition:"wet",fourthCornerCondition:"wet"},
      dirt:{finishLine:"11.2",fourthCorner:"12.6",finishLineCondition:"soft",fourthCornerCondition:"soft"},
      note:"注記：測定時刻までの当日雨量は2.0ミリメートルでした"
    }]
  });
  assert.deepEqual(parsed.errors,[]);
  assert.equal(parsed.records.length,3);
  const cushion=parsed.records.find(x=>x.recordType==="cushion_measurement");
  assert.equal(cushion.courseCode,"B");
  assert.equal(cushion.surface,"turf");
  assert.equal(cushion.cushionValue,7.8);
  assert.equal(cushion.time,"07:00");
  const turf=parsed.records.find(x=>x.recordType==="moisture_measurement"&&x.surface==="turf");
  assert.equal(turf.moistureFinishLine,13.3);
  assert.equal(turf.moistureFourthCorner,11.3);
  assert.equal(turf.finishLineCondition,"wet");
  const dirt=parsed.records.find(x=>x.recordType==="moisture_measurement"&&x.surface==="dirt");
  assert.equal(dirt.moistureFinishLine,11.2);
  assert.equal(dirt.moistureFourthCorner,12.6);
  assert.match(dirt.note,/2.0ミリメートル/);
});

test("JRA measurement group selection refuses unknown course codes instead of guessing",()=>{
  const parsed=parseJraMeasurementRecords({courseCode:"",venue:"中山",meetingDate:"2026-12-06",cushionUnits:[]});
  assert.equal(parsed.records.length,0);
  assert.match(parsed.errors[0],/not guessed/);
});

test("JRA track condition status timestamp is kept separate from cushion/moisture timestamps",()=>{
  const parsed=parseJraTrackConditionTimestamp("馬場状態（12月4日（金曜）正午現在） 天候：晴 芝 良 ダート 重","2026-12-06");
  assert.equal(parsed.date,"2026-12-04");
  assert.equal(parsed.timestamp,"2026-12-04T03:00:00.000Z");
  assert.equal(parsed.exactTime,true);
  const unknown=parseJraTrackConditionTimestamp("馬場状態（12月4日（金曜）午前現在）","2026-12-06");
  assert.equal(unknown.date,"2026-12-04");
  assert.equal(unknown.timestamp,null);
  assert.equal(unknown.exactTime,false);
});

test("dynamic JRA cushion and moisture files are combined by exact course variant and measurement date",()=>{
  const rows=combineJraDynamicMeasurements([
    {parentId:"rcA",values:{time:"12月6日(日曜)7時00分",cushion:"10.1"}},
    {parentId:"rcA",values:{time:"12月5日(土曜)7時00分",cushion:"9.9"}},
    {parentId:"rcB",values:{time:"12月6日(日曜)7時00分",cushion:"7.8"}}
  ],[
    {parentId:"rcA",values:{time:"12月6日(日曜)6時00分",turf:"9.5 11.1",dirt:"3.1 3.6"}},
    {parentId:"rcB",values:{time:"12月6日(日曜)5時30分",turf:"13.3 11.3",dirt:"11.2 12.6"}}
  ],"2026-12-06");
  assert.equal(rows.length,3);
  const a=rows.find(x=>x.courseVariant==="A"&&x.date==="2026-12-06");
  const b=rows.find(x=>x.courseVariant==="B"&&x.date==="2026-12-06");
  assert.equal(a.cushionValue,10.1);
  assert.equal(a.turfMoisture.finishLine,9.5);
  assert.equal(a.turfMoisture.fourthCorner,11.1);
  assert.equal(a.dirtMoisture.finishLine,3.1);
  assert.equal(a.cushionMeasuredAt,"2026-12-05T22:00:00.000Z");
  assert.equal(a.moistureMeasuredAt,"2026-12-05T21:00:00.000Z");
  assert.equal(b.cushionValue,7.8);
  assert.equal(b.turfMoisture.finishLine,13.3);
});
