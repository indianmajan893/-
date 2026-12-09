import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const BASE = "https://www.jra.go.jp";
const YEAR = new Date().getFullYear();
const PAGES = [
  { path: "/keiba/", category: "weekly_racing" },
  { path: "/datafile/seiseki/", category: "results_index" },
  { path: `/datafile/seiseki/report/${YEAR}.html`, category: "result_pdfs" },
  { path: "/datafile/seiseki/laptime/", category: "horse_lap_pdfs" },
  { path: "/datafile/meikan/", category: "jockey_trainer_profiles" },
  { path: "/datafile/", category: "data_index" },
  { path: "/faq/pop02/1_6.html", category: "historical_results_guide" },
  { path: "/faq/pop02/1_1.html", category: "odds_guide" }
];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers: cors });
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (!token || !url || !anon || !service) return new Response(JSON.stringify({ error: "Missing authenticated session or server configuration" }), { status: 401, headers: cors });
  const authClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: userData, error: authError } = await authClient.auth.getUser();
  if (authError || !userData.user) return new Response(JSON.stringify({ error: "Valid user session required" }), { status: 401, headers: cors });

  const db = createClient(url, service);
  const { data: run, error: runError } = await db.from("source_sync_runs")
    .insert({ source_id: "jra_public", status: "running" }).select("id").single();
  if (runError) return new Response(JSON.stringify({ error: runError.message }), { status: 500, headers: cors });

  let pagesScanned = 0, linksDiscovered = 0;
  const failures: string[] = [];
  try {
    for (const page of PAGES) {
      const pageUrl = BASE + page.path;
      try {
        const response = await fetch(pageUrl, {
          headers: { "User-Agent": "KEIBA-EDGE public-data-indexer/1.0 (respectful low-frequency catalog sync)", "Accept": "text/html" }
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const html = await response.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        if (!doc) throw new Error("HTML parse failed");
        pagesScanned++;
        const anchors = [...doc.querySelectorAll("a[href]")];
        const rows = [];
        for (const a of anchors) {
          const raw = a.getAttribute("href") || "";
          if (!raw || raw.startsWith("#") || raw.startsWith("javascript:")) continue;
          let target: URL;
          try { target = new URL(raw, pageUrl); } catch { continue; }
          if (!["www.jra.go.jp", "jra.jp", "sp.jra.jp"].includes(target.hostname)) continue;
          if (!target.pathname.startsWith("/")) continue;
          const title = (a.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300);
          if (!title) continue;
          const pdf = target.pathname.toLowerCase().endsWith(".pdf");
          const category = target.pathname.includes("/laptime/") ? "horse_lap_pdf"
            : pdf && target.pathname.includes("/report/") ? "race_result_pdf"
            : target.pathname.includes("/meikan/") ? "profile"
            : target.pathname.includes("/odds") ? "odds"
            : target.pathname.includes("/result") || target.pathname.includes("/seiseki/") ? "results"
            : page.category;
          rows.push({
            source_id: "jra_public",
            canonical_url: target.toString(),
            title,
            document_type: pdf ? "pdf" : "html",
            category,
            metadata: { discovered_from: pageUrl, rel: a.getAttribute("rel"), link_text: title }
          });
        }
        if (rows.length) {
          const { error } = await db.from("source_catalog_entries").upsert(rows, { onConflict: "source_id,canonical_url", ignoreDuplicates: false });
          if (error) throw new Error(error.message);
          linksDiscovered += rows.length;
        }
      } catch (e) {
        failures.push(`${page.path}: ${String(e)}`);
      }
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
    const status = failures.length === PAGES.length ? "failed" : failures.length ? "partial" : "success";
    await db.from("source_sync_runs").update({
      finished_at: new Date().toISOString(), status,
      pages_scanned: pagesScanned, links_discovered: linksDiscovered,
      error_message: failures.length ? failures.join("\n").slice(0, 4000) : null
    }).eq("id", run.id);
    await db.from("source_registry").update({
      checked_at: new Date().toISOString(),
      notes: "JRA公式公開ページのリンクカタログを低頻度で同期。これはリンク一覧の収集であり、PDFやHTML本文の構造化取り込み・再利用許諾を意味しない。"
    }).eq("source_id", "jra_public");
    return new Response(JSON.stringify({ run_id: run.id, status, pages_scanned: pagesScanned, links_discovered: linksDiscovered, failures }), { headers: cors });
  } catch (e) {
    await db.from("source_sync_runs").update({ finished_at: new Date().toISOString(), status: "failed", error_message: String(e) }).eq("id", run.id);
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: cors });
  }
});