/* JRA weekend track-condition comparison. Missing measurements never qualify. */
(() => {
  "use strict";
  const TRACK_STABILITY_LIMITS = Object.freeze({
    cushionValue: 0.5,
    moisturePercentagePoints: 1.0
  });
  function numberOrNull(value) {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  function dailyTrackGoing(snapshot) {
    const value = String(snapshot?.going || "").trim();
    return value && value !== "複数" && value !== "未取得" ? value : null;
  }
  function buildTrackObservationSnapshots(rows, notes) {
    const map = new Map();
    const get = (date, venue, surface, courseVariant = "UNKNOWN") => {
      const variant = String(courseVariant || "UNKNOWN").trim().toUpperCase();
      const key = [date, venue, surface, variant].join("|");
      if (!map.has(key)) map.set(key, {
        race_date: date, venue_name: venue, surface, course_variant: variant,
        going: null, weather: null, weatherObservationKind: null, rainfallMm: null, sprinkling: null,
        cushionValue: null, cushionMeasuredAt: null,
        moistureFinishLine: null, moistureFourthCorner: null, moistureMeasuredAt: null,
        measurementNotes: [], sourceUrl: null, sourceIds: []
      });
      return map.get(key);
    };
    const weatherByBaseKey = new Map();
    const ordered = [...(rows || [])].sort((a, b) =>
      String(b.observed_at || "").localeCompare(String(a.observed_at || "")));
    for (const row of ordered) {
      const recordType = String(row.observation_kind || "");
      const isWeather = ["observed", "forecast", "weekly_weather"].includes(recordType);
      const isMeasured = ["cushion_measurement", "moisture_measurement"].includes(recordType);
      const sourceVariant = String(row.course_variant || row.raw_payload?.official_course_code || "").trim().toUpperCase();
      const variant = isWeather ? "ALL" : isMeasured && /^[ABC]$/.test(sourceVariant) ? sourceVariant : "UNKNOWN";
      const snapshot = get(row.race_date, row.venue_name, row.surface, variant);
      if (!snapshot.sourceUrl && row.source_url) snapshot.sourceUrl = row.source_url;
      if (row.going && !snapshot.going) snapshot.going = row.going;
      if (row.weather_condition && !snapshot.weather) snapshot.weather = row.weather_condition;
      if (isWeather && !snapshot.weatherObservationKind) snapshot.weatherObservationKind = recordType;
      if (row.rainfall_mm !== null && row.rainfall_mm !== undefined && snapshot.rainfallMm === null)
        snapshot.rainfallMm = numberOrNull(row.rainfall_mm);
      if (row.sprinkling_status !== null && row.sprinkling_status !== undefined && snapshot.sprinkling === null)
        snapshot.sprinkling = row.sprinkling_status;
      if (recordType === "cushion_measurement" && snapshot.cushionValue === null) {
        snapshot.cushionValue = numberOrNull(row.cushion_value);
        snapshot.cushionMeasuredAt = row.cushion_measured_at || row.observed_at || null;
      }
      if (recordType === "moisture_measurement" &&
          snapshot.moistureFinishLine === null && snapshot.moistureFourthCorner === null) {
        snapshot.moistureFinishLine = numberOrNull(row.surface === "turf" ?
          row.moisture_finish_line_turf : row.moisture_finish_line_dirt);
        snapshot.moistureFourthCorner = numberOrNull(row.surface === "turf" ?
          row.moisture_fourth_corner_turf : row.moisture_fourth_corner_dirt);
        snapshot.moistureMeasuredAt = row.moisture_measured_at || row.observed_at || null;
        if (row.raw_payload?.measurement_note) snapshot.measurementNotes.push(row.raw_payload.measurement_note);
      }
      if (row.source_id && !snapshot.sourceIds.includes(row.source_id)) snapshot.sourceIds.push(row.source_id);
      if (isWeather) {
        const baseKey = [row.race_date, row.venue_name, row.surface].join("|");
        if (!weatherByBaseKey.has(baseKey)) weatherByBaseKey.set(baseKey, snapshot);
      }
    }
    for (const note of notes || []) {
      const baseKey = [note.race_date, note.venue_name, note.surface].join("|");
      let snapshot = weatherByBaseKey.get(baseKey);
      if (!snapshot) snapshot = get(note.race_date, note.venue_name, note.surface, "ALL");
      const observation = note.observation || {};
      if (!snapshot.going && note.going && note.going !== "複数") snapshot.going = note.going;
      if (!snapshot.weather && note.weather) snapshot.weather = note.weather;
      if (snapshot.cushionValue === null)
        snapshot.cushionValue = numberOrNull(observation.cushion_value ?? observation.cushion_value_mean);
      if (snapshot.moistureFinishLine === null)
        snapshot.moistureFinishLine = numberOrNull(observation.moisture_finish_line ?? observation.moisture_finish);
      if (snapshot.moistureFourthCorner === null)
        snapshot.moistureFourthCorner = numberOrNull(observation.moisture_fourth_corner ??
          observation.moisture_4c_inside ?? observation.moisture_4c);
      if (!snapshot.sourceUrl && Array.isArray(observation.source_urls))
        snapshot.sourceUrl = observation.source_urls[0] || null;
    }
    const baseSnapshots = [...map.values()].filter(x => x.course_variant === "ALL");
    for (const base of baseSnapshots) {
      for (const snapshot of map.values()) {
        if (snapshot.race_date !== base.race_date || snapshot.venue_name !== base.venue_name ||
            snapshot.surface !== base.surface || snapshot === base) continue;
        if (!snapshot.going) snapshot.going = base.going;
        if (!snapshot.weather) snapshot.weather = base.weather;
        if (!snapshot.weatherObservationKind) snapshot.weatherObservationKind = base.weatherObservationKind;
        if (snapshot.rainfallMm === null) snapshot.rainfallMm = base.rainfallMm;
        if (snapshot.sprinkling === null) snapshot.sprinkling = base.sprinkling;
        if (!snapshot.sourceUrl) snapshot.sourceUrl = base.sourceUrl;
      }
    }
    return map;
  }
  function sameDailyTrackCondition(sunday, saturday) {
    const sundayGoing = dailyTrackGoing(sunday), saturdayGoing = dailyTrackGoing(saturday);
    if (!sunday.course_variant || !["A", "B", "C"].includes(sunday.course_variant) || sunday.course_variant !== saturday.course_variant) return false;
    if (sunday.weatherObservationKind !== "observed" || saturday.weatherObservationKind !== "observed") return false;
    if (!sundayGoing || !saturdayGoing || sundayGoing !== saturdayGoing) return false;
    const weather = [sunday.weather, saturday.weather].filter(Boolean).join(" ");
    if (/雨|雪/.test(weather)) return false;
    const rainNow = numberOrNull(sunday.rainfallMm), rainPrior = numberOrNull(saturday.rainfallMm);
    if (rainNow === null || rainPrior === null || rainNow > 0 || rainPrior > 0) return false;
    const surface = sunday.surface || saturday.surface;
    if (surface === "turf") {
      if (sunday.sprinkling === null || sunday.sprinkling === undefined ||
          saturday.sprinkling === null || saturday.sprinkling === undefined) return false;
      if (String(sunday.sprinkling) !== String(saturday.sprinkling)) return false;
      const cushionNow = numberOrNull(sunday.cushionValue), cushionPrior = numberOrNull(saturday.cushionValue);
      if (cushionNow === null || cushionPrior === null ||
          Math.abs(cushionNow - cushionPrior) > TRACK_STABILITY_LIMITS.cushionValue) return false;
    }
    const finishNow = numberOrNull(sunday.moistureFinishLine), finishPrior = numberOrNull(saturday.moistureFinishLine);
    const fourthNow = numberOrNull(sunday.moistureFourthCorner), fourthPrior = numberOrNull(saturday.moistureFourthCorner);
    if (finishNow === null || finishPrior === null || fourthNow === null || fourthPrior === null) return false;
    if (Math.abs(finishNow - finishPrior) > TRACK_STABILITY_LIMITS.moisturePercentagePoints) return false;
    if (Math.abs(fourthNow - fourthPrior) > TRACK_STABILITY_LIMITS.moisturePercentagePoints) return false;
    return true;
  }
  globalThis.JRATrackConsistency = {
    TRACK_STABILITY_LIMITS,
    buildTrackObservationSnapshots,
    sameDailyTrackCondition
  };
})();
