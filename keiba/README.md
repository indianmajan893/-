# KEIBA EDGE

JRA全レース・全8券種の期待値分析アプリ。麻雀アプリ本体とは分離した `/keiba/` 配下のWebアプリです。

## 現在の構成
- Supabase project: `kpnkegrmeqxrxwafnaka`（東京リージョン）
- 読み取り専用の公開画面。ブラウザにはpublishable keyのみを配置。
- レース、出走馬、オッズ履歴、結果、ラップ、調教、データソース、モデル実行、確率、推奨買い目をDBで管理。
- データが未接続の状態では架空のレース・オッズ・買い目を表示しない。

## 分析方法
- [分析・検証方針](./ANALYSIS_METHODOLOGY.md) を採用。馬の能力推定、展開・ラップ、確率校正、市場オッズとの乖離、期待値、見送り判断を分離する。
- note/X等の公開回収率は参考資料として扱い、第三者監査や完全な再現性が確認できない数字を性能保証・モデルの根拠にしない。
- 時系列分割、未来情報リーク防止、発走前の予測固定、券種別回収率/最大ドローダウン/サンプル数の開示を必須とする。
- LLMは分析説明・データ品質確認に使い、確率計算と買い目生成は検証可能なコード/統計モデルで行う。

## 3着以内重視・当日傾向分析
- 勝率とは独立した3着以内確率を算出する方針。単に勝率を3倍する方式は採用しない。
- 当日確定レースを競馬場×芝/ダート×距離別に集計し、脚質・内外枠・父系の3着以内率を比較するビューを実装。
- JRA公式馬場情報の含水率・クッション値・馬場状態・測定時刻を日別ノートとして保持するテーブルを追加。
- 走法はコーナー通過順位や上がり順位から推定し、公式データと推定ラベルを分ける。少数サンプルは参考値として表示する。
- 画面に「当日の馬場・脚質・血統傾向」パネルを追加。現在は取り込み前なので、実数値がない場合は未取得と表示する。

## データ取得方針
JRA公開情報を先行し、提供元・取得時刻・公開時刻・利用条件を記録する。JRA公式の各馬ラップタイムPDFは対象レースが限られ、一般にレース翌日掲載。JRA-VAN Data Lab.は未契約のため使用しない。第三者サイトは利用条件を確認し、許諾なく大量転載・再配信しない。数値傾向は出典を保存したうえで独自集計する。

## 公開
既存GitHub Pagesサイトの `/keiba/` に配置。トップ階層の麻雀アプリファイルは変更しない。

## JRA公式無料データの先行取り込み（現状）
- Edge Function: `jra-public-catalog-sync`（Supabaseにデプロイ済み、JWT必須）
- JRA公式の開催トップ、レース成績インデックス、年度別成績PDF一覧、各馬ラップPDF一覧、騎手・調教師データ案内、FAQを低頻度で巡回し、公式URL・リンク名・資料種別を `source_catalog_entries` に記録する設計。
- 実行にはSupabase Authの有効なセッションが必要。画面から匿名ログインを試みるため、Anonymous Sign-Insが無効な場合はSupabase Auth設定で有効化が必要。
- 実データ取り込み用 Edge Function: `jra-results-html-import`（JRA公式レース結果HTMLと出馬表HTMLを取得）。
- 1開催日・1競馬場のレース結果を6レースずつ分割して登録。開催結果URLのCNAMEを検証し、JRA公式ドメイン以外にはアクセスしない。1日100回まで、実行間隔10秒の制限を設定。現在は1開催日12レースを1バッチで取り込む。
- 登録対象：レース日・競馬場・芝/ダート・距離・馬場・天候・出走馬・着順・走破時計・推定上り・コーナー通過順位・騎手・調教師・馬体重・ラップ区間。出馬表HTMLが利用可能な開催は、父・母父・母名・単勝オッズ・人気・馬具も取得。
- 2026年11月1日・11月15日・11月21日〜12月6日の複数開催日（東京・京都・福島・中山・阪神・中京）と、2025年12月6日の中山・阪神・中京を取り込み済み。合計264レース・3,628頭分の出走/競走結果データを登録。2026年12月5日・6日の72レースでは父・母父・単勝オッズ等もほぼ全頭分取得。2025年12月6日など古い結果ページでは血統・オッズが未取得の行がある。
- 現DB集計（2026年12月9日時点）：レース264、出走・競走結果3,628、馬プロフィール3,265、公式払戻組合せ3,156、レース全体ラップ1,899区間、各馬200mラップ216区間（2026年ジャパンカップ）、父・母父登録931頭、単勝オッズ登録930頭。推定上り3Fは障害競走を除外して保存。厩舎×騎手の全体ペア集計2,230組、そのうち5走以上は60組。公式結果から日付・競馬場・芝/ダート別の馬場状態と天候を集計し、当日馬場メモへ保存。クッション値・含水率の公式観測値は未取得。レース名の自動抽出ができなかった17レースは、画面上で競馬場・レース番号を代替表示する。2025年の一部古い結果ページには出馬表リンクがないため、着順・通過順位・ラップ等はあっても血統・単勝オッズが未取得の行がある。2026年の出馬表ページから父・母父等を補完。
- 年度別成績PDFは取得できても特殊フォントのためテキスト抽出が安定しないことを確認。現状は結果HTMLを正規化元とし、PDFを構造化データとして誤登録しない。
- 画面の60秒更新はDB表示更新であり、JRAからの自動データ取得ではない。新しい開催日の取り込みは、画面の「JRA公式データの取り込み状況」にJRA公式レース結果URLを貼り付けて実行する。
- `race_horse_results`、`top3_probability_estimates`、`daily_track_notes` と、脚質・枠・父系の当日3着以内率ビューを追加済み。`pedigree_condition_performance` で父・母父の芝/ダート・距離帯・馬場別成績を標本数付きで集計。`trainer_jockey_pair_stats` は観測成績を自動再集計する。実データから当日傾向を集計できる。
- JRA公式FAQでは、過去レース結果は1986年以降（2000年以前は不完全・表示仕様差あり）、成績PDFは2002年以降。各馬ラップは公式掲載対象レースのみ。
- JRA利用条件を確認し、アクセス頻度を抑えて公式URLを保持する。リンク収集成功をデータ本文の取り込み完了と表示しない。


## 現役馬台帳（初期スナップショット）
- `jra_horse_registry` と `jra_current_horse_form` を追加し、現役馬の登録状態と中央競馬の蓄積成績を分けて保持する基盤を作成。
- 2026年12月6日にJRA公式レースへ実際に出走した465頭を初期登録。全465頭を既存馬マスターへ連携し、父・母父も465頭分ひも付け済み。
- この465頭は「2026年12月6日時点でJRAに登録され出走したことを確認できる馬」の部分集合であり、休養中・未出走・当日不出走の現役登録馬を含む完全名簿ではない。2026年12月9日現在の登録継続も、JRAの最新登録・抹消一覧との照合が必要。
- JRAの登録馬名簿PDFは美浦・栗東別、2歳・3歳以上別に公開される。PDFの文字抽出は特殊フォントで崩れる場合があるため、文字化けしたPDF本文を馬名データとして取り込まない。登録・抹消一覧およびJRA競走馬プロフィールとの照合を優先する。
- 現段階では「現役馬を完全網羅」とは表示しない。登録名簿の取得・照合が終わるまで、画面上も暫定件数として表示する。


## 回収率検証の現状（2026-12-09）
- `race_payouts` にJRA公式の8券種払戻を組合せ単位で保存する正規化テーブルを追加。
- 既存インポーターの払戻抽出不具合を修正（`jra-html-parser-1.5.0`）。旧データの修復用に `jra-payout-repair` Edge Function と画面操作を追加。1バッチ40レース、1回最大12バッチ。公式ページを再取得するため、264レースの払戻は組合せ単位で保存済み。
- 時系列バックテストの台帳 `backtest_runs` / `backtest_predictions` と `run_jra_backtest_v1` を追加。対象レース日より前の中央競馬成績だけを特徴量に使い、同日結果は使わない。
- 初回参考検証：2026-11-21〜2026-12-06、72レース、930頭。馬の過去成績のみを使う暫定スコアのBrier scoreは0.071147、同じデータの単勝確定オッズを正規化した市場基準は0.063136。暫定モデルは市場基準より悪く、馬券ロジックとして不採用。
- 930頭中774頭（83.2%）は、このDB内に予測日より前の出走履歴がない。現状の過去走データが薄すぎることが、モデル不振の主要な要因の一つ。
- 現時点で `race_payouts` は未修復のため、実払戻に基づく回収率は未算出。回収率をプラスとする実績は存在せず、買い目はまだ推奨しない。
- 現在の `odds_win` は取得時刻付きの発走前オッズスナップショットではない。確定オッズの代理値として評価した参考検証であり、実運用を証明する数字ではない。
- 回収率が正になるまで閾値を過剰最適化するのではなく、時系列ホールドアウト、確率校正、券種別損益、最大ドローダウンを確認し、未検証の戦略は不採用とする。


## Horse identity correction (2026-12-09)
- Found and corrected an age-to-birth-year off-by-one bug in the initial JRA HTML importer. For a JRA race year, the horse birth year is `race_year - age`, not `race_year - age + 1`.
- Re-keyed all 3,059 horse profiles and updated all foreign-key references in entries, race results, lap data, route/pedigree features, registry rows, training records, and backtest predictions.
- Verified all 3,059 current horse IDs now match the corrected birth year; no mismatches remain.
- Updated the live importer to parser `jra-html-parser-1.5.0` so new data continues using the corrected identity.
- JRA's latest registry page is dated 2026-11-30. The official 2026-11-01 headcount lists 8,879 registrations, of which 526 are 1-year-olds; the 2-year-old-and-older population was 8,353 at that count date. The current 465-runner snapshot is only a partial subset and must not be represented as complete.


### 追加の初期検証（単勝オッズ代理値）
- 2026-12-05の36レースでは、暫定EV閾値+15%の単勝候補265件、的中4件、確定オッズ×100円を払戻とみなす代理ROIは59.8%。
- 2026-12-06の36レースでは、同条件270件、的中9件、代理ROIは200.1%。
- 2日合算では535件、的中13件、代理ROI 130.6%。ただし、日別の振れが大きく、12月6日の結果に強く依存している。
- これはJRA公式払戻テーブルを用いた実回収率ではなく、時刻不明の確定オッズを使った代理計算。モデルBrierも市場基準より悪いため、プラス回収率の達成とは認定しない。
- 血統・過去走の調整係数を市場確率に加える実験では、調整なし（市場基準Brier 0.063136）が最良。調整係数を強めるほど悪化したため、現行の過去走スコアは採用しない。


## Official payout and frame-number import (2026-12-09)
- JRA result pages place the actual payout block in body text rather than a normal HTML table. The parser now locates the real 「払戻金」 block (not the navigation link) and extracts all eight bet types.
- Successfully normalized 2,866 payout combinations across all 240 imported races: win 240, place 716, bracket quinella 227, quinella 241, wide 720, exacta 241, trio 240, trifecta 241. Counts vary because place/frame bets are not offered for some small fields and dead heats can create multiple payouts.
- Repaired frame numbers from the official JRA racecard frame-color image alt text for 931 entries across 72 racecards. The HTML importer now stores `gate_number` for new imports.
- The payout repair ran in asynchronous 40-race batches and all 240 source pages reached `payouts_parsed` with no remaining pending or failed pages.

## Full-sample backtest (run 6; 2026-12-09)
- Walk-forward range: 2025-12-06 through 2026-12-06; 240 races / 3,302 runners.
- Win odds coverage: 930 runner rows; 71 races have complete field odds, 1 race is partial, and 168 races have no odds.
- A +15% win-EV threshold generated 535 tickets (¥53,500 stake), with ¥39,460 official payout: actual ROI 73.76% (13 hits). This is negative, not an accepted strategy.
- On the 71 complete-odds races, model Brier is 0.071013 versus normalized market Brier 0.062756. The form-only probability model is worse than the market baseline.
- Only 243 of 3,302 runners (7.4%) have any earlier start in the current database. This is a major data coverage weakness.
- Eight-bet-type fixed top-rank test: model ranking had 457 tickets / 39 history-eligible races / 57.3% ROI; market ranking had 336 tickets / 28 matched full-odds-and-history races / 92.7% ROI. On the same 28 races, model ranking returned 64.6% versus market 92.7%.
- Model ranking did show positive ROI in some isolated types (bracket quinella 156.8%, exacta 150.7%, quinella 126.8% on the matched 28-race sample), but place, wide, trio, trifecta and win were not profitable. These small samples do not establish an edge.
- An exploratory alpha-10 blend returned 166.1% for exacta+quinella on 56 tickets across two dates, but it uses final odds without a verified pre-race timestamp. This is look-ahead information and is explicitly rejected for operational use.
- No live betting recommendations are enabled. The current model is marked REJECTED until broader historical coverage, pre-race odds snapshots, and independent chronological validation are available.

## Remaining coverage blockers
- The current horse registry still has only 465 confirmed starters from 2026-12-06. JRA's latest full registry list is dated 2026-11-30; the official 2026-11-01 age-2+ registration population was 8,353. Full registry PDF ingestion and registration/deletion reconciliation remain incomplete.
- The 240 imported races are still a small sample relative to JRA history. The annual PDF parser remains unsuitable because the JRA custom PDF font mapping produced garbled text; official HTML results remain the reliable imported path.
- No verified pre-race odds snapshots are stored yet. Existing odds are final/untimestamped and must not be used as proof of a real pre-race EV.

## 過去レースの自動発見・取り込み（2026-12-09追加）
- jra-history-discover はJRA公式の月次過去レース索引から開催日・競馬場・レース結果CNAMEを発見し、jra_history_day_queue に保存する。第三者の既成データセットは取り込まず、JRA公式HTMLを直接参照する。
- jra-history-backfill は発見済み開催日を1日ずつ取り込み、既存の jra-results-html-import を通じて12レース単位で公式結果・払戻・出走表を正規化する。
- 2002年1月〜2026年11月の299か月を探索キューに登録。2016年以降を優先し、その後2002〜2015年を処理する。直近データを先に厚くし、古いデータも基礎分布・長期傾向のために取り込む。
- 初期発見済みは2026年11月25開催日、10月24開催日、計49開催日。うち13開催日・156レース分は既存データとの照合または新規取り込み済み、36開催日は取り込み待ち。月次索引は2か月処理済み、297か月待ち。
- GitHub Actions jra-public-data-backfill.yml を追加。2時間ごとに月次索引を1か月発見し、30分ごとに開催日1日分（最大12レース）を取り込む。JRA公式側への過剰アクセスを避けるため、1日100回のインポート上限と10秒間隔を維持。
- 画面のデータセンターに「過去開催日・取込待ち」「過去月・索引待ち」「過去開催日・取込済み」を表示。キューの状態は読み取り専用で公開する。
- 2026年11月1日東京と11月15日福島の各12レースを追加取り込み。現在264レース、3,628出走レコード、3,156払戻組合せ。過去データの全期間取り込みは継続中であり、完了とは表示しない。

## 本命精度・年齢成長・季節・血統モデル v0.2（2026-12-09）
- 予測前に定義した特徴量として、730日半減期の過去成績、直近3走、年齢別成長差、同競馬場/距離・同季節の個体成績、父の季節傾向、父産駒の4歳以降成熟差、母父の季節傾向を追加。各特徴量は予測日より前の情報だけを参照する。
- 3着以内確率は勝率の単純な3倍ではなく、Plackett–Luce順位モデルから算出し、各レースの全馬合計が3になることを検証。
- 240レース/3,302頭の既存期間で事後検証した結果、v0.2は不採用。完全オッズ71レースで本命勝率9.86%（市場本命28.17%）、本命3着内率39.44%（市場64.79%）。勝率Brier 0.070551（市場0.062756）、3着内Brier 0.172040（市場0.144542）。
- v0.1の同一71レース本命勝率12.68%よりも悪化。単勝EV候補の確定オッズ代理ROIも74.27%でマイナス。最終オッズの時刻は検証できないため、これを発走前オッズの実績とは扱わない。
- この結果を見て回収率がプラスになるように閾値を後付け調整することは禁止。モデルは不採用のままにし、歴史データと発走前オッズの収集を進めた後、独立した時系列期間で再検証する。

## 2026-12-10: 当日傾向・開催日選択・自動更新の改善
- レース日と当日傾向日の選択肢は、SupabaseのJRAレース登録日に限定。開催登録のない日付は選べません。これはDBに登録済みのJRA開催日一覧であり、未取得の将来開催日まで網羅した公式カレンダーという意味ではありません。
- 当日傾向は競馬場×芝/ダート×距離の基準率と比較。3レース・15頭以上の標本条件を満たす条件だけを「熱い／寒い」と表示し、詳細表は開閉式に変更。寒い条件は当日の全出走馬での比較であり、実績馬だけの失敗率とは区別します。
- 日曜日は、同じ競馬場・同じ芝ダートで土曜と日曜のJRA公式馬場状態がそれぞれ単一かつ一致し、両日に存在する公式クッション値・含水率も一致するときだけ土曜分を統合。馬場状態が「複数」「未取得」、比較メモがない、測定値が異なる場合は統合しません。
- 条件合致馬は、各馬の発走時刻より前に確定した同競馬場・同芝ダート・同距離の結果だけで判定。父・母父はJRA公式照合済み、枠・脚質は実データがある場合のみ使用し、未取得値を推測しません。
- JRA結果の取り込み後に `refresh_daily_track_note` を実行し、公式のレース別馬場状態・天候・結果レース数・出走行数・出典URLを日別メモへ反映。クッション値・含水率は既存の公式観測値を保持し、未取得値は補完しません。
- JRA過去結果の月次発見とは別に、現在月の今日・昨日の結果CNAMEを1時間ごとに再確認。取り込みキューはJSTの今日・昨日を優先し、日付順を保って土曜分を日曜分より先に処理。既存の完了・途中状態を月次再発見でリセットしないよう修正しました。
- 複勝率は依然として校正済み確率ではありません。実験的な順位スコアを複勝率として表示しません。
## 2026-12-10: 公式CNAMEベースの過去レース検証
- `run_jra_backtest_v3` を追加。本人の過去走はJRA公式プロフィールCNAMEで個体確認できた馬だけを結び、対象レース日より前の結果だけを使用。同日結果・後日の結果は特徴量に含めません。矛盾する重複行は除外します。父・母父もJRA公式血統照合済みの場合だけ利用します。
- 730日半減期、直近3走、同芝ダート、同競馬場・距離、季節、年齢成長、父の季節・成熟、母父の季節傾向を既定仕様どおり計算。Plackett–Luce方式で全馬の3着内確率合計が各レース約3になることを検証しますが、合計3は確率校正の証明ではありません。
- 馬ごとのLATERAL全履歴検索を、集合単位の集計と公式CNAME・血統索引に変更。完全開催日1日（36レース）の再計算がSQL実行時間内に完了します。
- 開催日単位の公式全カード確認を追加。JRA公式開催日キューの競馬場ごとの予定レース数と、DBにある確定結果のレース数・連番1〜Nが一致した日だけを採用。競馬場欠落・一部Rのみの開催日は、行が一部登録済みでもバックテスト対象外です。SQL関数と実行APIの両方で拒否します。
- 以前の探索用集計から、部分開催だった2025-04-05、2025-08-03、2025-09-06、2025-11-01、2026-11-01を無効化。現在の完全開催日ベースは12開催日・336レース・4,608頭（2025-08-02〜2026-12-06）です。
- 完全開催日v0.3の本命1位馬3着内率は24.07%、ランダム1頭選択の基準は22.88%（+1.20ポイント）、上位3頭の3着内枠率は22.72%。ただしJRA公式CNAMEで個体確認できたのは674/4,608頭（14.63%）、対象日より前の本人過去走が使えたのは179/4,608頭（3.88%）だけです。大半は中立基準値であり、この小さな差を精度優位とは判断できません。
- 2026-12-06の最終オッズが全馬分ある36レースでは、本命3着内率はモデル19.44%・市場1番人気66.67%、上位3頭の枠率はモデル23.15%・市場50.93%、3着内Brierはモデル0.17602・市場0.14424でした。オッズは最終オッズで、発走前時点のオッズではありません。
- v0.3は引き続き不採用。買い目・賭金・推奨は生成しません。同じ検証期間に合わせて重みを後付け調整し、同じ期間を独立検証と称することは禁止。JRA公式プロフィール・全競走履歴を完了させ、次のモデルを固定した後、未使用の時系列期間と時刻付き発走前オッズで再検証します。
- 実行ボタンは完全開催日1日分ずつ評価し、プロフィール回収待ちの間は保留。公式プロフィールの追加取込後は、その取込時刻より古いバックテスト開催日を順次再評価します。
- ライブ当日位置傾向はv0.3.27として分離し、対象レースより前に確定した同日レース結果だけを使用。後続レースの情報が先の評価へ漏れないようにしました。
- 公開画面は完全開催日の開催日別実績、公式個体照合率、本人履歴カバレッジ、ランダム基準、市場比較を表示し、買い目推奨を生成しません。
## 2026-12-10: JRA過去結果取り込みの処理効率改善
- `jra-history-backfill` を、競馬場・開催日ごとに1回のJRA公式結果インポート呼び出しで最大6レース処理する方式に変更。以前の3レース×2回の呼び出しと追加待機をなくしました。内部のJRAページ取得は3レース単位の並列処理を維持し、10秒のJRA呼び出し間隔制限と日次上限も維持。
- 2025-04-05の中山開催で残っていた6レースを実データで再取得し、バックフィル63秒、JRA HTML取込58秒で6レース・91頭分が成功。キューは6/12から12/12へ進み、当該競馬場分はimportedになりました。
- バックフィルの定期実行を1時間3回から4回（最大96回/日）へ変更。バックフィル日次120回、JRA HTML取込日次200回の上限より低く、10秒・15秒の間隔制限も維持。
- 直近確認時点で、発見済み489競馬場日・5,861レースが残り、取り込み完了12競馬場日・144レース、一部取り込み6競馬場日・36レース。全競馬場・全Rの取得が終わるまで、その日付をバックテスト対象にしない完全開催日ゲートは維持します。


## 2026-12-10 JRA中央競馬分析の再構築
- 船橋開催で整理した分析・検証思想を、JRA中央競馬向けに再定義。地方競馬の成績・係数を中央競馬へ直接流用しない。
- レース詳細に「中央競馬・総合分析根拠」パネルを追加。JRA個体照合済みの過去走だけを対象レース日より前に限定し、本人の近走・730日半減期の頭数補正評価・同芝/ダート・同場・同場±200mの観測成績を表示する。
- パネルは説明可能な観測値のみを表示し、3着以内確率や能力指数を捏造しない。既存v0.1/v0.2モデルは市場基準を下回ったため引き続き不採用。
- 実装・検証の詳細と今後の採用ゲートは [分析・検証方針](./ANALYSIS_METHODOLOGY.md) を参照。

\n\n## 2026-12-10: Daily-bias-first product direction\n- The primary user task is not automated race prediction or betting recommendations. The app summarizes verified data from the current Saturday/Sunday meeting as early and accurately as possible, then surfaces only horses matching observed positive conditions. The user makes the final race assessment.\n- Every runner remains available in the racecard/horse-form view even when no horse meets a qualifying condition. Zero-match races show no recommended horse; the UI must not manufacture a fallback pick.\n- Initial condition groups are bloodline (sire/damsire; verified only), running style, gate band, and historical corner-position pattern. The independent groups are counted once each; matching both sire and damsire does not double-count bloodline.\n- A condition is eligible only when it is positive versus the same-course/surface/distance meeting baseline and has at least 3 races and 15 runners. Negative, under-sampled, unknown, and unverified conditions never add recommendation points.\n- Initial display ranks: 4/4 ★, 3/4 ◎, 2/4 〇, 1/4 ▲; 0/4 is omitted. These are condition-match ranks, not win/top-three probabilities.\n- Position matching uses the horse's up to five latest verified comparable starts at the same venue/surface and within 200m, requiring at least two usable corner-position records. It is a historical tendency match, not a claim about today's guaranteed running line.\n- Saturday data is carried into Sunday only when going and surface-relevant official readings are present on both days and match exactly for the venue/surface (turf: cushion plus moisture; dirt: moisture). Missing measurements do not count as a match.\n- Existing predictive/EV modules remain unapproved and are not the primary product surface. Do not represent uncalibrated model scores as probabilities or recommendations.\n
 
## Horse-history retrieval policy
- Routine race analysis and profile ingestion use only the latest five verified prior starts per active horse.
- A user-requested full-history operation is queued for that one officially identity-verified horse. The importer prioritizes this explicit full-history request and fetches every parsable race row from the JRA official profile.
- The race detail can display all career rows already stored. It reports whether JRA's listed start count matches the stored complete career, and never marks partial results as complete.
- A horse with five or fewer total starts may be marked complete when the JRA profile's expected start count matches every parsed row. Horses with more than five starts remain partial until an explicit full-history request completes.
- Full-history retrieval is not initiated for every runner in a field.


## JRA clock and opposition evidence
- Routine race detail uses five recent verified starts. Each start is compared with JRA official finish times from the exact same venue, surface, distance, going and recorded course variant.
- S/A+/A/A-/B+/B/B-/C is a relative same-condition clock percentile only. The comparison pool must include at least five races and fifty runners; otherwise the clock rank remains withheld.
- A combined last-five clock rank is shown only when at least three of the five starts have an eligible comparison pool. Best single-run clock rank and last-five median rank remain separate.
- Historical opposition strength uses opponents' verified time history strictly before the historical race start. It is displayed only when at least five opponents are time-rated and coverage is at least sixty percent of the field; otherwise it is marked as insufficient evidence.
- These are descriptive evidence fields, not win/place probabilities or class-adjusted ability scores. Missing values are not inferred.
