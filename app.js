/*
 * kintore-checker
 *
 * 本体（index.html）とデモ（demo.html）で同じこのファイルを読み込む。
 * 違いは window.KC_CONFIG.demo だけで、デモは次の3点が変わる。
 *   1. 保存先を分ける（同じオリジンなので本体の記録を壊さないため）
 *   2. デバッグモード固定（当日以外・任意のメニューを完了できる）
 *   3. 画像未登録のときは埋め込みのサンプル素材を表示する
 */
(function () {
  "use strict";

  var CFG = window.KC_CONFIG || {};
  var DEMO = !!CFG.demo;

  var DOW = ["日", "月", "火", "水", "木", "金", "土"];
  var TILES_PER_SET = 6;
  var SET_CHOICES = [6, 12, 24];
  var PER_MOVE_CHOICES = [1, 2, 3];
  var INTERVAL_CHOICES = [1, 2, 3];
  var INTERVAL_LABEL = { 1: "毎日", 2: "隔日", 3: "3日に1回" };
  var DAY_MS = 86400000;
  // 日付の区切りは午前6時。0時を過ぎてから終えたセットも、前の日の分にする
  var DAY_START_HOUR = 6;
  var SUFFIX = DEMO ? ".demo" : "";
  var LS_SETTINGS = "wt.settings.v3" + SUFFIX;
  var LS_LOG = "wt.log.v3" + SUFFIX;
  var LS_PASS = "wt.pass.v1" + SUFFIX;
  var LS_PLAN = "wt.plan.v1" + SUFFIX;
  var DB_NAME = DEMO ? "workout-tracker-demo" : "workout-tracker";

  // やり方の動画。ザ・きんにくTV の解説動画が種目に対応するものは直接、
  // 対応する回が確かめられないものは、チャンネル名を添えた検索に飛ばす。
  // 検索なら動画が入れ替わっても行き先が切れない。
  function howTo(q) {
    return "https://www.youtube.com/results?search_query=" +
      encodeURIComponent("なかやまきんに君 " + q + " やり方");
  }
  var YT = "https://www.youtube.com/watch?v=";

  var ABS = {
    id: "abs", name: "ニートゥチェスト", reps: 30, note: "腹。どの回でも最後に",
    step: "床に座って手を後ろにつき、脚を浮かせたまま膝を胸へ引き寄せて、また伸ばす。",
    count: "引き寄せて伸ばすまでが1回。",
    how: YT + "OPeDVbIDcgg"
  };

  var SHORT = { chest: "胸", legs: "脚", back: "背", joint: "関" };

  // 締めの体幹。胸・脚・背の各日の最後に1種目ずつ足す。設定のセット数に関係なく1セット。
  // デッドバグとサイドプランクは控え。体幹の日を作るときに使う。
  // sec がある種目は秒で数え、タイマーを出す。
  var CORE = {
    plank: { id: "plank", name: "プランク", sec: 60, note: "肘とつま先で支え、頭からかかとまでまっすぐ",
      step: "肘とつま先で体を一直線に保ち、そのまま60秒キープ。腰を落とさない・反らさない。",
      count: "回数ではなく秒数。タイマーで60秒はかる。",
      how: howTo("プランク 体幹") },
    glutebridge: { id: "glutebridge", name: "グルートブリッジ", reps: 30, note: "あお向けで膝を立て、お尻を締めて持ち上げる",
      step: "あお向けで膝を立て、お尻を締めて腰を持ち上げ、肩から膝が一直線になったら上で1秒止める。勢いでバウンドさせない。",
      count: "上で1秒止めて、ゆっくり下ろすまでが1回。",
      how: howTo("グルートブリッジ お尻") },
    birddog: { id: "birddog", name: "バードドッグ", reps: 40, note: "左右20回ずつ。四つんばいで、対角の手と脚をまっすぐ伸ばす",
      step: "四つんばいで対角の手と脚を伸ばし、体がぶれないよう保ってから戻す。",
      count: "伸ばして戻すまでが1回。左右交互に各20回（合わせて40回）。",
      how: howTo("バードドッグ 体幹") },
    deadbug: { id: "deadbug", name: "デッドバグ", reps: 40, note: "左右20回ずつ。あお向けで、対角の手と脚をゆっくり下ろす",
      step: "あお向けで両腕を天井へ伸ばし、膝を90度に曲げて脚を上げる。対角の手と脚をゆっくり床すれすれまで下ろして戻す。",
      count: "下ろして戻すまでが1回。左右交互に各20回（合わせて40回）。",
      how: howTo("デッドバグ 体幹") },
    sideplank: { id: "sideplank", name: "サイドプランク", sec: 40, note: "左右40秒ずつ。肘と足の側面で支え、体を一直線に",
      step: "横向きになり、肘と足の側面で支えて頭からかかとまで一直線にし、そのままキープ。",
      count: "回数ではなく秒数。片側40秒ずつ、タイマーではかる。",
      how: howTo("サイドプランク 体幹") }
  };
  // この日から締めの体幹を足す。前の日は3種目のまま完了を判定する
  var CORE_FROM = "2026-11-18";

  var SESSIONS = [
    {
      id: "chest", label: "胸の日", core: CORE.plank,
      moves: [
        { id: "pushup", name: "腕立て伏せ", reps: 25, note: "きつければ膝をついて",
          step: "手を肩幅より少し広くつき、頭からかかとをまっすぐにしたまま、胸が床すれすれまで下ろして押し上げる。",
          count: "下ろして押し上げるまでが1回。",
          how: YT + "k4fsFKCp5iU" },
        { id: "kickback", name: "キックバック", reps: 60, note: "左右30回ずつ。ペットボトルを持つ",
          step: "片手と片膝を台について上体を前に倒し、ペットボトルを持った腕の肘を体の横で固定して、肘から先を後ろへ伸ばす。",
          count: "伸ばして戻すまでが1回。片方30回やってから反対側。",
          how: howTo("キックバック 二の腕") },
        ABS
      ]
    },
    {
      id: "legs", label: "脚の日", core: CORE.glutebridge,
      moves: [
        { id: "squat", name: "スクワット", reps: 30, note: "椅子に座って立つ動作から",
          step: "足を肩幅に開き、椅子に座るようにお尻を後ろへ引いて、太ももが床と平行近くまで下ろしてから立ち上がる。",
          count: "しゃがんで立つまでが1回。",
          how: YT + "SFnfYPktYBU" },
        { id: "calf", name: "カーフレイズ", reps: 50, note: "かかとの上げ下げ",
          step: "壁などに軽く手を添えて立ち、かかとをできるだけ高く上げてから、ゆっくり下ろす。",
          count: "上げて下ろすまでが1回。",
          how: howTo("カーフレイズ ふくらはぎ") },
        ABS
      ]
    },
    {
      id: "back", label: "背中の日", core: CORE.birddog,
      moves: [
        { id: "row", name: "ベントオーバーローイング", reps: 30, note: "両手にペットボトルを持つ",
          step: "足を腰幅に開いて膝を軽く曲げ、背すじを伸ばしたまま、お尻を後ろへ引いて上体を前に倒す。腕を下に垂らしたところから、肩甲骨を寄せて両肘を後ろへ引き、ボトルをおへその横まで引き上げる。背中は丸めない。",
          count: "引き上げて下ろすまでが1回。両手同時に30回。",
          how: howTo("ベントオーバーローイング 背中") },
        { id: "backext", name: "バックエクステンション", reps: 30, note: "うつ伏せから上体を反らす",
          step: "うつ伏せになり、上体をゆっくり反らして持ち上げてから下ろす。反らしすぎない。",
          count: "上げて下ろすまでが1回。",
          how: howTo("バックエクステンション 背中") },
        ABS
      ]
    }
  ];

  // 人工関節でもできるメニュー。胸 → 脚 → 背中 の並びには入れず、ボタンで選んだ日だけ使う。
  // 人工股関節で避けたい、深く曲げる・脚が内側へ入る・内股にひねる動きを入れない。腹のニートゥチェストも外す。
  function rehabHow(q) {
    return "https://www.youtube.com/results?search_query=" + encodeURIComponent(q + " 人工股関節 リハビリ");
  }
  var JOINT = {
    id: "joint", label: "関節ケア",
    moves: [
      { id: "chairstand", name: "椅子から立ち座り", reps: 10, note: "高めの椅子で、膝がお尻より下がらない高さ。膝は肩幅に開いたまま。手で支えてOK",
        step: "椅子に浅めに座り、足を肩幅に開いたまま立ち上がって、ゆっくり座る。",
        count: "立って座るまでが1回。",
        how: rehabHow("椅子 立ち座り") },
      { id: "wallpush", name: "壁腕立て伏せ", reps: 15, note: "壁に手をつき、体はまっすぐ",
        step: "壁から一歩離れて肩の高さに手をつき、肘を曲げて胸を壁に近づけてから押し戻す。",
        count: "近づけて押し戻すまでが1回。",
        how: rehabHow("壁 腕立て") },
      { id: "sideleg", name: "脚の横上げ", reps: 20, note: "左右10回ずつ。椅子の背につかまり、つま先は正面のまま。下ろすとき反対の脚より内側へ入れない",
        step: "椅子の背につかまってまっすぐ立ち、片脚を真横へ上げてから、ゆっくり下ろす。",
        count: "上げて下ろすまでが1回。片方10回やってから反対側。",
        how: rehabHow("立位 脚 横上げ") },
      { id: "bridge", name: "ヒップリフト", reps: 10, note: "あお向けで膝を立て、膝を肩幅に開いたままお尻を持ち上げる",
        step: "あお向けで膝を立てて肩幅に開き、お尻を持ち上げて上で1秒止めてから、ゆっくり下ろす。",
        count: "下ろすまでが1回。",
        how: rehabHow("ブリッジ") }
    ]
  };
  // スクワット100回。これも並びの外で、1セット終えると表示中の絵が全部開く
  var SQUAT100 = {
    id: "squat100", label: "スクワット100", oneSet: true, openAll: true,
    moves: [
      { id: "squat100", name: "スクワット", reps: 100, note: "1セットで、いま表示している絵が全部開きます。途中で休んでもOK",
        step: "ふつうのスクワットと同じ形で、100回を1セットとして続ける。",
        count: "しゃがんで立つまでが1回。100回で1セット。",
        how: YT + "SFnfYPktYBU" }
    ]
  };
  var EXTRAS = [JOINT, SQUAT100];
  var ALL_SESSIONS = SESSIONS.concat(EXTRAS);
  function isExtra(id) {
    for (var i = 0; i < EXTRAS.length; i++) if (EXTRAS[i].id === id) return true;
    return false;
  }
  // 1種目あたりのセット数。設定で増やしても、1セットで終わるメニューは1のまま
  function perMoveOf(sess) { return sess && sess.oneSet ? 1 : settings.perMove; }
  // 締めの体幹は常に1セット
  function perSetOf(sess, m) { return m.isCore ? 1 : perMoveOf(sess); }

  // その日のメニューの種目。締めの体幹は CORE_FROM 以降の日だけ最後に足す
  function movesOf(sess, k) {
    if (!sess.core || k < CORE_FROM) return sess.moves;
    var c = {};
    for (var f in sess.core) c[f] = sess.core[f];
    c.isCore = true;
    return sess.moves.concat([c]);
  }
  function targetSetsOf(sess, k) {
    var n = 0;
    movesOf(sess, k).forEach(function (m) { n += perSetOf(sess, m); });
    return n;
  }

  /* ---------- 画面（本体とデモで完全に共通） ---------- */

  var SHELL =
    '<div class="topbar">' +
      '<h1>kintore-checker</h1>' +
      '<span class="debug-flag" id="debugFlag" hidden>DEBUG</span>' +
      '<span class="spacer"></span>' +
      '<button class="icon-btn" id="openSettings" aria-label="設定">⚙</button>' +
    '</div>' +

    '<section class="card">' +
      '<div class="prog">' +
        '<div class="prog-n" id="progN">0<small>/ 6 セット</small></div>' +
        '<div class="prog-sub" id="progSub">1セットで6マス削れます</div>' +
        '<button class="eye" id="hideBtn">隠す</button>' +
      '</div>' +
      '<div class="stage" id="stage"></div>' +
      '<div class="packbar" id="packBar" hidden>' +
        '<label for="packSel">パック</label><select id="packSel"></select>' +
      '</div>' +
      '<div class="medianav" id="mediaNav" hidden>' +
        '<button id="prevMedia" aria-label="前へ">‹</button>' +
        '<span class="pos" id="mediaPos"></span>' +
        '<button id="nextMedia" aria-label="次へ">›</button>' +
      '</div>' +
    '</section>' +

    '<section class="card">' +
      '<div class="sess-head">' +
        '<div class="sess-title" id="sessTitle">—</div>' +
        '<div class="sess-date" id="sessDate"></div>' +
      '</div>' +
      '<div class="tabs" id="sessTabs" hidden></div>' +
      '<div id="moves"></div>' +
    '</section>' +

    '<section class="card" id="planCard">' +
      '<div class="plan-head">' +
        '<div><div class="plan-day" id="planDay">—</div><div class="plan-date" id="planDate"></div></div>' +
        '<span class="phase-pill" id="planPhase"></span>' +
      '</div>' +
      '<div class="plan-bar"><i id="planFill"></i></div>' +
      '<p class="note" id="planDesc" style="margin:0"></p>' +
      '<div class="plan-tasks" id="planTasks"></div>' +
      '<details class="plan-guide"><summary>毎日の基本リズム</summary>' +
        '<div class="plan-rows">' +
          '<b>9:30</b><span>起床。カーテンを開けて朝の光を浴び、水分をとる<small>朝食は食べられる日だけで大丈夫</small></span>' +
          '<b>10:00</b><span>仕事開始</span>' +
          '<b>12:00</b><span>昼食・休憩（〜13:00）</span>' +
          '<b>午後</b><span>眠気が強い日は昼寝20〜30分まで<small>夕方以降の昼寝は避ける</small></span>' +
          '<b>19:00</b><span>仕事終了の目安</span>' +
          '<b>仕事後</b><span>散歩または筋トレ。そのあと補食</span>' +
          '<b>19:30</b><span>夕食（〜20:30）</span>' +
          '<b>20:30</b><span>自由時間。ゲームもOK</span>' +
          '<b>22:30</b><span>必要なら軽い補食</span>' +
          '<b>0:30</b><span>ゲーム終了・入浴・歯みがき（〜1:00）</span>' +
          '<b>1:00</b><span>就寝（〜1:30）</span>' +
        '</div>' +
        '<p>睡眠は7.5〜8.5時間が目安です。毎日だいたい同じ時刻に起きることを大切にします。' +
        '午前中の眠気が強いときは、9:15起床を試してみてください。眠い日はゲームを切り上げて早めに寝ましょう。</p>' +
      '</details>' +
      '<details class="plan-guide"><summary>食事の目安</summary>' +
        '<ul>' +
          '<li>昼食：ご飯200〜250g＋肉か魚150gくらい＋野菜・汁物。親子丼、牛丼、生姜焼き定食、鮭定食など</li>' +
          '<li>午後の補食：おにぎり、バナナ＋お腹に合うヨーグルト、パン＋チーズ、カステラなど</li>' +
          '<li>夕食：ご飯200〜250g＋肉か魚150〜200g＋野菜・副菜・汁物</li>' +
          '<li>夜の補食：余裕がある日だけ。小さなおにぎり、パン＋チーズ、バナナ、プリンなど</li>' +
        '</ul>' +
        '<p>朝食は無理に食べなくて大丈夫です。ご飯は炊いたあとの重さ。乳製品でお腹をこわすときは使いません。' +
        'タンパク質は1日65〜80gが目安で、豚・牛・鶏もも・鮭・サバ・卵なども使います。' +
        '体重は週2〜3回、同じ条件で測り、まずは減らさないことを優先します。</p>' +
      '</details>' +
      '<details class="plan-guide"><summary>フェーズごとの進め方</summary>' +
        '<p><b class="ph1t">フェーズ1 生活リズム（1〜28日目）</b><br>' +
        '睡眠と食事を最優先にします。平日は散歩20〜30分、つらい日は5〜10分でOK。' +
        '土曜は無理のない短い外出、日曜は休養と近所でランチくらい。</p>' +
        '<p><b class="ph2t">フェーズ2 基礎体力（29〜56日目）</b><br>' +
        '火・水・金に散歩20〜30分。土曜は12〜17時を目安に外出、日曜はランチと1時間ほどの買い物。</p>' +
        '<p><b class="ph3t">フェーズ3 2日連続の外出（57〜91日目）</b><br>' +
        '平日はフェーズ2と同じです。週末の外出を少しずつ延ばし、最後は土曜11〜18時・日曜11〜17時を目安にします。</p>' +
        '<p>外出の時間は、移動・食事・休憩を含めた目安です。翌日まで疲れが残ったら、次は短くします。' +
        '筋トレは上のメニューを、いつもの日程で続けます。</p>' +
      '</details>' +
      '<details class="plan-guide"><summary>体調がよくないときは</summary>' +
        '<p>疲れが翌日まで強く残る日は、予定を短くするか休んでください。カレンダーどおりに進めなくて大丈夫です。</p>' +
        '<p>次のような状態が続くときは、運動より先に内科・消化器内科・睡眠外来で相談してください。計画が終わるまで待たなくて大丈夫です。</p>' +
        '<ul>' +
          '<li>7.5〜8.5時間眠っても、仕事中に眠ってしまうほど眠い</li>' +
          '<li>半日の外出だけで、ひどく消耗する</li>' +
          '<li>体重が減る、食べているのに増えない</li>' +
          '<li>くり返す下痢、血便、強い腹痛、夜中に下痢で起きる</li>' +
          '<li>動悸、息切れ、失神、急な体重減少</li>' +
          '<li>大きないびきや呼吸が止まる、朝起きても疲れが取れない</li>' +
        '</ul>' +
      '</details>' +
    '</section>' +

    '<section class="card">' +
      '<div class="cal-head">' +
        '<div class="cal-title" id="calTitle">—</div>' +
        '<div class="nav">' +
          '<button id="prevMonth" aria-label="前の月">‹</button>' +
          '<button id="thisMonth" aria-label="今月">·</button>' +
          '<button id="nextMonth" aria-label="次の月">›</button>' +
        '</div>' +
      '</div>' +
      '<div class="grid7" id="dowRow"></div>' +
      '<div class="grid7" id="calGrid"></div>' +
      '<div class="legend">' +
        '<span><i class="swatch" style="background:var(--panel-2)"></i>予定日</span>' +
        '<span><i class="swatch" style="background:#2f5a4c"></i>途中</span>' +
        '<span><i class="swatch" style="background:var(--accent)"></i>全セット完了</span>' +
        '<span>胸・脚・背 はその日のメニュー</span>' +
      '</div>' +
      '<div class="legend">' +
        '<span><i class="swatch" style="background:var(--ph1)"></i>フェーズ1</span>' +
        '<span><i class="swatch" style="background:var(--ph2)"></i>フェーズ2</span>' +
        '<span><i class="swatch" style="background:var(--ph3)"></i>フェーズ3</span>' +
        '<span>下線は体力づくりの期間・点はチェックした日</span>' +
      '</div>' +
    '</section>' +

    '<div class="sheet-bg" id="sheetBg">' +
      '<div class="sheet" role="dialog" aria-label="設定">' +
        '<div class="sheet-head">' +
          '<h2>設定</h2>' +
          '<button class="closex" id="closeSheet" aria-label="閉じる">✕</button>' +
        '</div>' +
        '<div class="field" id="debugField">' +
          '<div class="toggle">' +
            '<div class="lab">デバッグモード<small>任意の日・任意のメニューのセットを自由に増減できます。通常は切っておいてください。</small></div>' +
            '<button class="switch" id="debugSwitch" aria-label="デバッグモード"></button>' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label>シーズン</label>' +
          '<div id="seasonNow"></div>' +
          '<button class="btn primary" id="startSeason" style="margin-top:9px">新しいシーズンを開始</button>' +
          '<p class="note">押した日から新しいシーズンが始まります。' +
          '画像・動画はシーズンごとに分かれ、前のシーズンの分は下に残ります。</p>' +
          '<div class="seasonlist" id="seasonList"></div>' +
        '</div>' +
        '<div class="field">' +
          '<label>スケジュール</label>' +
          '<div class="seg" id="modeSeg"></div>' +
          '<div id="weeklyBox" style="margin-top:9px">' +
            '<div class="dow-picker" id="dowPicker"></div>' +
            '<p class="note" style="margin-top:8px">選んだ曜日に、胸 → 脚 → 背中 の順でメニューが割り当てられます。</p>' +
          '</div>' +
          '<div id="intervalBox" style="margin-top:9px">' +
            '<div class="seg" id="intervalSeg"></div>' +
            '<p class="note" id="anchorNote" style="margin-top:8px"></p>' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label>体力づくりの開始日</label>' +
          '<input type="date" class="dateinput" id="planStartInput">' +
          '<p class="note" style="margin-top:8px">この日から91日間を、3つのフェーズに分けて組み直します。チェックは日付ごとに残ります。</p>' +
        '</div>' +
        '<div class="field">' +
          '<label>1種目あたりのセット数</label>' +
          '<div class="seg" id="perMoveSeg"></div>' +
          '<p class="note" id="perMoveNote" style="margin-top:8px"></p>' +
        '</div>' +
        '<div class="field">' +
          '<label>1枚あたりのセット数</label>' +
          '<div class="seg" id="setSeg"></div>' +
          '<p class="note" id="setNote" style="margin-top:8px"></p>' +
        '</div>' +
        '<div class="field">' +
          '<label>画像・動画</label>' +
          '<div class="imglist" id="imgList"></div>' +
          '<button class="btn primary" id="addImage" style="margin-top:9px">追加する</button>' +
          '<input type="file" id="fileInput" accept="image/*,video/*" multiple>' +
          '<p class="note">この端末の中だけに保存され、どこにも送信されません。' +
          'ブラウザのデータを消すと一緒に消えるので、元のファイルは端末に残しておいてください。</p>' +
        '</div>' +
        '<div class="field">' +
          '<label>伏せたまま取り込む</label>' +
          '<div class="pass"><input type="text" id="passInput" ' +
          'autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="合言葉">' +
          '<button class="act" id="passSave">保存</button></div>' +
          '<div class="note" id="passState" style="margin-top:7px"></div>' +
          '<div class="packlist" id="packList" style="margin-top:13px"></div>' +
          '<button class="btn" id="addSealed" style="margin-top:9px">ファイルから取り込む</button>' +
          '<input type="file" id="sealedInput" multiple>' +
          '<p class="note">中身を出さずに取り込みます。取り込むまで何が入っているかは分かりません。' +
          'パックはリポジトリに置いたもの、ファイルは手元の .kcz です。</p>' +
        '</div>' +
        '<p class="note ver" id="verNote"></p>' +
      '</div>' +
    '</div>' +

    '<div class="viewer" id="viewer">' +
      '<div class="viewer-in" id="viewerIn"></div>' +
      '<button class="btn quiet" id="closeViewer">閉じる</button>' +
    '</div>';

  document.getElementById("app").innerHTML = SHELL;

  var settings = loadSettings();
  var log = loadLog();
  var planChecks = loadPlanChecks();
  migrateSeasons();
  var allImages = [];
  var images = [];
  var urls = {};
  var db = null;
  var dbReady = null;
  var lastTiles = -1;
  var selDate = null;
  var selSession = null;
  var planSel = null;
  var viewYear, viewMonth;

  var sampleTpl = document.getElementById("sampleArt");

  // どの版が動いているか。古いものが残っているときの切り分けに要る。
  var VERSION = (function () {
    try {
      var el = document.currentScript;
      if (!el) {
        var all = document.querySelectorAll('script[src*="app.js"]');
        el = all[all.length - 1];
      }
      var m = el && /[?&]v=([^&]+)/.exec(el.getAttribute("src") || "");
      return m ? m[1] : "?";
    } catch (e) { return "?"; }
  })();

  /* ---------- storage ---------- */

  function loadSettings() {
    var d = {
      mode: "interval",
      days: [1, 3, 5],
      interval: 2,
      anchor: key(today()),
      moved: {},
      extra: {},
      boost: {},
      skipped: {},
      shifted: {},
      sets: 6,
      perMove: 1,
      currentId: null,
      sampleSets: 0,
      debug: false,
      seasons: [],
      pack: null,
      rot: 0,
      hide: false,
      planStart: "2026-10-02"
    };
    try {
      var s = JSON.parse(localStorage.getItem(LS_SETTINGS) || "{}");
      if (s.mode === "interval" || s.mode === "weekly") d.mode = s.mode;
      if (Array.isArray(s.days) && s.days.length) d.days = s.days;
      if (INTERVAL_CHOICES.indexOf(s.interval) >= 0) d.interval = s.interval;
      if (typeof s.anchor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.anchor)) d.anchor = s.anchor;
      if (s.moved && typeof s.moved === "object") d.moved = s.moved;
      if (s.extra && typeof s.extra === "object") d.extra = s.extra;
      if (s.boost && typeof s.boost === "object") d.boost = s.boost;
      if (s.skipped && typeof s.skipped === "object") d.skipped = s.skipped;
      if (s.shifted && typeof s.shifted === "object") d.shifted = s.shifted;
      if (SET_CHOICES.indexOf(s.sets) >= 0) d.sets = s.sets;
      if (PER_MOVE_CHOICES.indexOf(s.perMove) >= 0) d.perMove = s.perMove;
      if (typeof s.currentId === "string") d.currentId = s.currentId;
      if (typeof s.sampleSets === "number") d.sampleSets = s.sampleSets;
      if (Array.isArray(s.seasons) && s.seasons.length) d.seasons = s.seasons;
      if (typeof s.pack === "string") d.pack = s.pack;
      if (typeof s.rot === "number") d.rot = ((s.rot % 3) + 3) % 3;
      d.hide = !!s.hide;
      if (typeof s.planStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.planStart)) d.planStart = s.planStart;
      d.debug = !!s.debug;
    } catch (e) {}
    if (DEMO) d.debug = true;
    return d;
  }
  function saveSettings() {
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); } catch (e) {}
  }
  function loadLog() {
    try { return JSON.parse(localStorage.getItem(LS_LOG) || "{}"); } catch (e) { return {}; }
  }
  // 伏せたファイルを開くための合言葉。素材そのものは復号してから保存するので、
  // 忘れても取り込み済みのものは読める。困るのは次の取り込みだけ。
  function loadPass() {
    try { return localStorage.getItem(LS_PASS) || ""; } catch (e) { return ""; }
  }
  function savePass(v) {
    try {
      if (v) localStorage.setItem(LS_PASS, v);
      else localStorage.removeItem(LS_PASS);
    } catch (e) {}
  }

  function loadPlanChecks() {
    try { return JSON.parse(localStorage.getItem(LS_PLAN) || "{}") || {}; } catch (e) { return {}; }
  }
  function savePlanChecks() {
    try { localStorage.setItem(LS_PLAN, JSON.stringify(planChecks)); } catch (e) {}
  }

  function saveLog() {
    try { localStorage.setItem(LS_LOG, JSON.stringify(log)); } catch (e) {}
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains("images")) d.createObjectStore("images", { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function tx(mode, fn) {
    return new Promise(function (resolve, reject) {
      var t = db.transaction("images", mode);
      var out = fn(t.objectStore("images"));
      t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
      t.onerror = function () { reject(t.error); };
    });
  }

  /* ---------- 伏せたファイルを開く ----------
   *
   * PC 側の kcz.py が書き出した形式。
   *   "KCZ2" | 塩16 | かたまりの大きさ4 | ( iv12 | 長さ4 | 暗号文 ) のくりかえし
   * 最初のかたまりの中身が MIME で、2つ目から本体。MIME を暗号の内側に置くので、
   * 開くまでは画像か動画かも分からない。
   *
   * かたまりごとに読んで復号し、そのつど Blob へ移す。
   * まるごと読むと素材の大きさぶんメモリを抱えるので、端末によっては落ちる。
   */

  var KCZ_MAGIC = [75, 67, 90, 50];
  var KCZ_ITER = 300000;
  var keyCache = {};          // 塩ごとの鍵。1回の取り込みでは塩が共通なので効く

  function hex(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += ("0" + bytes[i].toString(16)).slice(-2);
    return s;
  }

  function deriveKey(pass, salt) {
    var k = pass + "|" + hex(salt);   // 合言葉を変えたら作り直す
    if (keyCache[k]) return keyCache[k];
    keyCache[k] = crypto.subtle
      .importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: salt, iterations: KCZ_ITER, hash: "SHA-256" },
          base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      });
    return keyCache[k];
  }

  function isSealed(file) {
    return /\.kcz$/i.test(file.name || "");
  }



  function openSealed(file, pass) {
    if (!window.crypto || !crypto.subtle) {
      return Promise.reject(new Error("この環境では開けません（HTTPS で開いてください）"));
    }
    return file.slice(0, 24).arrayBuffer().then(function (buf) {
      var head = new Uint8Array(buf);
      if (head.length < 24) throw new Error("ファイルが壊れています");
      for (var i = 0; i < 4; i++) {
        if (head[i] !== KCZ_MAGIC[i]) throw new Error("この形式のファイルではありません");
      }
      return deriveKey(pass, head.slice(4, 20));
    }).then(function (key) {
      var pos = 24, parts = [], mime = null;

      function step() {
        if (pos >= file.size) {
          if (mime === null) throw new Error("ファイルが壊れています");
          return new Blob(parts, { type: mime });
        }
        var at = pos;
        return file.slice(at, at + 16).arrayBuffer().then(function (hb) {
          var h = new Uint8Array(hb);
          if (h.length < 16) throw new Error("ファイルが壊れています");
          var iv = h.slice(0, 12);
          var len = new DataView(h.buffer, h.byteOffset + 12, 4).getUint32(0, false);
          pos = at + 16 + len;
          return file.slice(at + 16, at + 16 + len).arrayBuffer().then(function (cb) {
            return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, cb);
          });
        }).then(function (pb) {
          var plain = new Uint8Array(pb);
          if (mime === null) {
            mime = new TextDecoder().decode(plain.slice(1, 1 + plain[0]));
          } else {
            parts.push(new Blob([plain]));   // JS のメモリから逃がす
          }
          return step();
        }, function (e) {
          // 鍵が違えば復号そのものが失敗する。壊れたまま入ることはない
          if (e && e.name === "OperationError") throw new Error("合言葉が違うようです");
          throw e;
        });
      }
      return step();
    });
  }

  /* ---------- 画像パック ----------
   *
   * リポジトリの media/index.json に、パックと中身の一覧が入っている。
   * 中身は .kcz なので、置いてある場所が公開でも合言葉なしには開けない。
   */

  var packs = [];
  var packsLoaded = false;

  function loadPacks() {
    // 一覧は差し替わるので、毎回取りに行く
    return fetch("./media/index.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : { packs: [] }; })
      .then(function (d) { packs = (d && d.packs) || []; })
      .catch(function () { packs = []; })
      .then(function () { packsLoaded = true; });
  }

  function packById(id) {
    for (var i = 0; i < packs.length; i++) if (packs[i].id === id) return packs[i];
    return null;
  }

  // すでに取り込んだものは src で見分ける。二重に入らない。
  function importedSrc() {
    var have = {};
    allImages.forEach(function (im) { if (im.src) have[im.src] = 1; });
    return have;
  }

  function packRest(p) {
    var have = importedSrc();
    return p.files.filter(function (f) { return !have[p.id + "/" + f]; });
  }

  function importPack(p) {
    var pass = loadPass();
    if (!pass) return Promise.reject(new Error("先に合言葉を保存してください。"));
    var todo = packRest(p);
    if (!todo.length) return Promise.resolve([]);

    var recs = [];
    // 1件ずつ順に。まとめて走らせると鍵の導出が重なって無駄が出る
    return todo.reduce(function (chain, f) {
      return chain.then(function () {
        return fetch("./media/" + p.id + "/" + f).then(function (r) {
          if (!r.ok) throw new Error("取得できませんでした（" + r.status + "）");
          return r.blob();
        }).then(function (b) {
          return openSealed(b, pass);
        }).then(function (blob) {
          return storeMedia(blob, p.name + " " + (recs.length + 1), p.id, p.id + "/" + f);
        }).then(function (rec) { recs.push(rec); });
      });
    }, Promise.resolve()).then(function () { return recs; });
  }

  /* ---------- dates ---------- */

  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function key(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() {
    var t = new Date();
    t.setHours(t.getHours() - DAY_START_HOUR);
    return new Date(t.getFullYear(), t.getMonth(), t.getDate());
  }
  function fromKey(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }

  /* ---------- seasons ---------- */

  // 記録は日付で持っているので、シーズンは期間として重ねる。
  // 最後の要素が実施中で、end は締めたときに入る。
  function migrateSeasons() {
    if (settings.seasons.length) return;
    var ks = Object.keys(log).sort();
    settings.seasons = [{
      n: 1,
      start: ks.length ? ks[0] : key(today()),
      end: null,
      sets: settings.sets
    }];
    saveSettings();
  }

  function curSeason() { return settings.seasons[settings.seasons.length - 1]; }

  function seasonSets(s) {
    var to = s.end || key(today());
    var n = 0;
    for (var k in log) {
      if (!Object.prototype.hasOwnProperty.call(log, k)) continue;
      if (k >= s.start && k <= to) n += daySets(k);
    }
    return n;
  }

  function seasonTerm(s) {
    var a = fromKey(s.start);
    var t = (a.getMonth() + 1) + "/" + a.getDate();
    if (!s.end) return t + " 〜";
    var b = fromKey(s.end);
    return t + " 〜 " + (b.getMonth() + 1) + "/" + b.getDate();
  }

  function imagesOfSeason(n) {
    return allImages.filter(function (im) { return (im.season || 1) === n; });
  }

  function fullImagesOfSeason(s) {
    var lim = s.sets || settings.sets;
    return imagesOfSeason(s.n).filter(function (im) { return (im.sets || 0) >= lim; });
  }

  // 表示と開封の対象。シーズンと、選んでいるパックで絞る
  function syncImages() {
    var all = imagesOfSeason(curSeason().n);
    var sel = settings.pack;
    images = !sel ? all : all.filter(function (im) {
      return sel === "_manual" ? !im.pack : im.pack === sel;
    });
  }

  function startSeason() {
    var cur = curSeason();
    var tk = key(today());
    if (cur.start === tk) {
      alert("シーズン" + cur.n + "は今日始まったばかりです。");
      return;
    }
    var msg = "今日からシーズン" + (cur.n + 1) + "を始めます。\n\n" +
      "いまの画像・動画はシーズン" + cur.n + "の記録として残り、" +
      "新しいシーズンの画像はあらためて追加します。";
    // シーズンは日付で区切るので、今日の分は新しい側に入る
    if (daySets(tk) > 0) msg += "\n\n今日すでに記録した分は、シーズン" + (cur.n + 1) + "の記録になります。";
    if (!confirm(msg)) return;

    cur.end = key(addDays(today(), -1));
    cur.sets = settings.sets;
    settings.seasons.push({ n: cur.n + 1, start: tk, end: null, sets: settings.sets });
    settings.anchor = tk;       // 隔日の起点を開始日にそろえる
    settings.currentId = null;
    settings.sampleSets = 0;
    saveSettings();

    syncImages();
    lastTiles = -1;
    delete document.getElementById("stage").dataset.im;
    renderSettings();
    renderAll();
  }

  /* ---------- sessions ---------- */

  function plannedDays() { return settings.days.slice().sort(function (a, b) { return a - b; }); }

  function sessionById(id) {
    for (var i = 0; i < ALL_SESSIONS.length; i++) if (ALL_SESSIONS[i].id === id) return ALL_SESSIONS[i];
    return SESSIONS[0];
  }

  function dayDiff(fromDateKey, date) {
    return Math.round((date - fromKey(fromDateKey)) / DAY_MS);
  }

  function addDays(date, n) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
  }

  // その日のメニュー。トレーニング日でなければ null
  function sessionFor(date) {
    var k = key(date);
    if (k < curSeason().start) return null;   // シーズンが始まる前は予定日にしない
    if (settings.extra[k]) return sessionById(settings.extra[k]);
    if (settings.moved[k]) return sessionById(settings.moved[k]);
    if (settings.skipped[k]) return null;
    var idx = baseIndex(date);
    return idx === null ? null : SESSIONS[rotate(idx)];
  }

  // 繰り上げなどを抜きにした、並びの上での位置。予定日でなければ null
  function baseIndex(date) {
    if (settings.mode === "interval") {
      var n = dayDiff(settings.anchor, date);
      var iv = settings.interval;
      if (((n % iv) + iv) % iv !== 0) return null;
      return Math.floor(n / iv);
    }
    var idx = plannedDays().indexOf(date.getDay());
    return idx < 0 ? null : idx;
  }

  function sessIndex(id) {
    for (var i = 0; i < SESSIONS.length; i++) if (SESSIONS[i].id === id) return i;
    return 0;
  }

  function mod3(n) { return ((n % 3) + 3) % 3; }

  // 胸 → 脚 → 背中 の並びを、settings.rot だけずらす。
  // 今日のメニューを選び直すと、以降もその順で続く。
  function rotate(i) {
    var n = SESSIONS.length;
    return (((i + settings.rot) % n) + n) % n;
  }

  // date のメニューが sess になるように、並び全体をずらす
  function pickSession(date, sessId) {
    var cur = sessionFor(date);
    if (!cur || cur.id === sessId) return;
    var k = key(date);

    if (isExtra(sessId)) {
      // 並びの外のメニュー。その日にやるはずだったメニューは次の予定日へ回す
      if (!settings.extra[k]) nextFrom(date, sessIndex(cur.id));
      settings.extra[k] = sessId;
      saveSettings();
      return;
    }
    if (settings.extra[k]) {
      delete settings.extra[k];
      cur = sessionFor(date);
    }
    var to = sessIndex(sessId);

    if (settings.moved[k]) {
      // 曜日で決めるときの繰り上げは、その日だけの指定で並びの外にいる。
      // 回転では動かないので指定を書き換え、次の予定日が続きになるよう並びを合わせる。
      settings.moved[k] = sessId;
      nextFrom(date, to + 1);
    } else {
      settings.rot = mod3(settings.rot + to - sessIndex(cur.id));
    }
    saveSettings();
  }

  // date の次の予定日のメニューが SESSIONS[idx] になるよう、並びを合わせる
  function nextFrom(date, idx) {
    for (var i = 1; i <= 14; i++) {
      var d = addDays(date, i), dk = key(d);
      if (settings.moved[dk] || settings.skipped[dk] || settings.extra[dk]) continue;
      var b = baseIndex(d);
      if (b === null) continue;
      settings.rot = mod3(idx - b);
      return;
    }
  }

  // 前日が未実施のトレーニング日で、今日が休養日なら繰り上げられる
  function shiftable() {
    var t = today();
    if (sessionFor(t)) return null;
    var y = addDays(t, -1);
    var ys = sessionFor(y);
    if (!ys) return null;
    if (daySets(key(y)) > 0) return null;
    return { yesterday: y, session: ys };
  }

  function shiftedToday() { return !!settings.shifted[key(today())]; }

  function doShift() {
    var c = shiftable();
    if (!c) return;
    var tk = key(today());
    if (settings.mode === "interval") {
      settings.anchor = key(addDays(fromKey(settings.anchor), 1));
    } else {
      settings.moved[tk] = c.session.id;
      settings.skipped[key(c.yesterday)] = true;
    }
    settings.shifted[tk] = settings.mode === "interval" ? "interval" : key(c.yesterday);
    saveSettings();
    renderAll();
  }

  function undoShift() {
    var tk = key(today());
    var mark = settings.shifted[tk];
    if (!mark) return;
    if (mark === "interval") {
      settings.anchor = key(addDays(fromKey(settings.anchor), -1));
    } else {
      delete settings.moved[tk];
      delete settings.skipped[mark];
    }
    delete settings.shifted[tk];
    saveSettings();
    renderAll();
  }

  /* ---------- sets ---------- */

  function setsOn(k, moveId) { return (log[k] && log[k][moveId]) || 0; }

  // 記録された種目からその日のメニューを割り出す。腹は共通なので手がかりにしない。
  function doneSession(k) {
    var o = log[k];
    if (!o) return null;
    for (var i = 0; i < ALL_SESSIONS.length; i++) {
      var mv = ALL_SESSIONS[i].moves;
      for (var j = 0; j < mv.length; j++) {
        if (mv[j].id !== ABS.id && o[mv[j].id]) return ALL_SESSIONS[i];
      }
    }
    return null;
  }

  function daySets(k) {
    var o = log[k], n = 0;
    if (!o) return 0;
    for (var m in o) if (Object.prototype.hasOwnProperty.call(o, m)) n += o[m];
    return n;
  }

  function dayTargetSets(date) {
    var s = sessionFor(date);
    return s ? targetSetsOf(s, key(date)) : 0;
  }

  function totalSets() {
    var n = 0;
    for (var k in log) if (Object.prototype.hasOwnProperty.call(log, k)) n += daySets(k);
    return n;
  }

  function addSet(k, moveId, delta) {
    if (!log[k]) log[k] = {};
    var v = (log[k][moveId] || 0) + delta;
    if (v <= 0) delete log[k][moveId]; else log[k][moveId] = v;
    if (!Object.keys(log[k]).length) delete log[k];
    saveLog();
  }

  function setsOf(im) { return Math.max(0, Math.min(settings.sets, im.sets || 0)); }
  function isFull(im) { return setsOf(im) >= settings.sets; }

  // いま表示している素材の位置。開封状況に関係なく前後へ動かせる
  function currentIndex() {
    if (!images.length) return -1;
    for (var i = 0; i < images.length; i++) {
      if (images[i].id === settings.currentId) return i;
    }
    for (var j = 0; j < images.length; j++) {
      if (!isFull(images[j])) return j;
    }
    return 0;
  }

  // 開封状況は素材ごとに持つ。表示中のものだけを見る
  function progress() {
    var i = currentIndex();
    var sets = i < 0 ? Math.max(0, Math.min(settings.sets, settings.sampleSets || 0)) : setsOf(images[i]);
    return {
      idx: i, sets: sets,
      tiles: sets * TILES_PER_SET,
      total: settings.sets * TILES_PER_SET
    };
  }

  // Blob から一時URLを作る。同じ素材では使い回す
  function urlFor(im) {
    if (!urls[im.id]) urls[im.id] = URL.createObjectURL(im.blob);
    return urls[im.id];
  }

  function artHtml(m) {
    if (!m.rec) return sampleTpl.innerHTML;
    if (m.rec.type === "video") {
      return '<video class="art" muted loop playsinline autoplay preload="auto">' +
        '<source src="' + urlFor(m.rec) + '" type="' + (m.rec.mime || "video/mp4") + '"></video>';
    }
    return '<img class="art" src="' + urlFor(m.rec) + '" alt="">';
  }

  // 素材を2枚重ねる。下はぼかした層で、上の鮮明な層を開いたマスぶんだけ見せる。
  // 下の層は動画ならそのまま動くので、モヤも一緒に動く。
  function mediaHtml(m) {
    return '<div class="haze">' + artHtml(m) + "</div>" +
      '<div class="tint"></div>' +
      '<div class="sharp">' + artHtml(m) + "</div>";
  }

  // 表示対象。登録素材が無いデモではサンプルを返す
  function mediaFor(idx) {
    if (idx >= 0 && images.length) return { id: images[idx].id, rec: images[idx] };
    if (sampleTpl) return { id: "sample", rec: null };
    return null;
  }

  // セットの増減を、いま表示している素材の開封状況に反映する。
  // 表示中が開ききっていれば次の未開封へ、0なら手前の開封済みへ自動で移る。
  // allKey を渡すと、1セットで表示中の素材を全部開く。開いた量を allKey の日に覚えておき、
  // 取り消したときはその量だけ閉じ直す。
  function applySetDelta(delta, allKey) {
    var b = allKey ? settings.boost[allKey] : null;
    if (!images.length) {
      var add = delta;
      if (allKey && delta > 0) {
        add = settings.sets - (settings.sampleSets || 0);
        settings.boost[allKey] = { id: "sample", n: add };
      } else if (b && delta < 0) {
        add = -b.n;
        delete settings.boost[allKey];
      }
      settings.sampleSets = Math.max(0, Math.min(settings.sets, (settings.sampleSets || 0) + add));
      saveSettings();
      return Promise.resolve();
    }
    var i = currentIndex();
    var j;
    if (b && delta < 0) {
      for (j = 0; j < images.length; j++) if (images[j].id === b.id) i = j;
      delete settings.boost[allKey];
      if (images[i].id !== b.id) { saveSettings(); return Promise.resolve(); }
      images[i].sets = Math.max(0, setsOf(images[i]) - b.n);
    } else if (delta > 0) {
      if (isFull(images[i])) {
        for (j = 0; j < images.length; j++) if (!isFull(images[j])) { i = j; break; }
      }
      if (isFull(images[i])) return Promise.resolve();
      if (allKey) {
        settings.boost[allKey] = { id: images[i].id, n: settings.sets - setsOf(images[i]) };
        images[i].sets = settings.sets;
      } else {
        images[i].sets = setsOf(images[i]) + 1;
      }
    } else {
      if (setsOf(images[i]) <= 0) {
        for (j = i - 1; j >= 0; j--) if (setsOf(images[j]) > 0) { i = j; break; }
      }
      if (setsOf(images[i]) <= 0) return Promise.resolve();
      images[i].sets = setsOf(images[i]) - 1;
    }
    settings.currentId = images[i].id;
    saveSettings();
    return tx("readwrite", function (s) { return s.put(images[i]); });
  }

  // 旧版は総セット数から開封状況を計算していた。素材ごとの保持へ一度だけ移す。
  function migrateSets() {
    var needs = false;
    allImages.forEach(function (im) { if (typeof im.sets !== "number") needs = true; });
    if (!needs) return Promise.resolve();
    var remaining = totalSets();
    var jobs = allImages.map(function (im) {
      if (typeof im.sets !== "number") {
        im.sets = Math.min(remaining, settings.sets);
        remaining -= im.sets;
      }
      return tx("readwrite", function (s) { return s.put(im); });
    });
    return Promise.all(jobs);
  }

  // シーズンを持たない素材は、最初のシーズンのものとして扱う。
  function migrateImageSeason() {
    var jobs = [];
    allImages.forEach(function (im) {
      if (typeof im.season === "number") return;
      im.season = 1;
      jobs.push(tx("readwrite", function (s) { return s.put(im); }));
    });
    return Promise.all(jobs);
  }

  /* ---------- 覆いと、なぞって削る演出 ----------
   *
   * 覆いはぼかした素材そのもの。上に鮮明な素材を重ね、開いた区画ぶんだけ
   * CSS のマスクで見せる。隙間が出ても見えるのはぼかした側なので、
   * 開けすぎになることがない。素材が動画なら、モヤも一緒に動く。
   * ピンクの光は別のキャンバスに描く。
   */

  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var TILE_MS = 330;   // 1区画を削りきるまで。順に1区画ずつ進む
  var PINK = "255,92,166";

  var scratchRAF = 0;
  var syncTimer = 0;

  // ぼかしはステージの大きさに合わせる。固定値だと、大きい画面で効きが弱い。
  // ぼかすと縁が薄くなるので、その幅ぶん引き伸ばして縁を画面の外へ出す。
  function hazeStyle(stage) {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    var el = stage.querySelector(".haze");
    if (!el) return;
    var r = Math.max(12, Math.round(Math.max(w, h) / 22));
    var pad = r * 2;
    var s = Math.max((w + pad * 2) / w, (h + pad * 2) / h);
    el.style.filter = "blur(" + r + "px) saturate(0.85)";
    el.style.transform = "scale(" + s.toFixed(3) + ")";
  }

  // 同じ動画を2本再生するので時刻が少しずつずれる。たまに合わせておく。
  function syncHaze(stage) {
    if (syncTimer) { clearInterval(syncTimer); syncTimer = 0; }
    var a = stage.querySelector(".haze video");
    var b = stage.querySelector(".sharp video");
    if (!a || !b) return;
    syncTimer = setInterval(function () {
      if (!document.body.contains(b) || b.paused || !b.duration) return;
      if (Math.abs(a.currentTime - b.currentTime) > 0.25) a.currentTime = b.currentTime;
    }, 2000);
  }


  // 区画の並び。素材ごとに固定なので、開き直しても同じ順で開く
  function order(id, total) {
    var seed = 0;
    for (var i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0;
    seed = (seed + total) >>> 0;
    var arr = [];
    for (var j = 0; j < total; j++) arr.push(j);
    for (var k = total - 1; k > 0; k--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      var m = seed % (k + 1);
      var t = arr[k]; arr[k] = arr[m]; arr[m] = t;
    }
    return arr;
  }

  // 区画がなるべく正方形に近くなる割り方を選ぶ。
  // 縦長の素材で 6x6 に固定すると、マスが短冊のように縦長になってしまう。
  function gridOf(total, w, h) {
    if (!w || !h) return total === 36 ? 6 : total === 72 ? 8 : 12;
    var best = 1, score = Infinity;
    for (var c = 1; c <= total; c++) {
      if (total % c) continue;
      var r = total / c;
      var d = Math.abs(Math.log((w / c) / (h / r)));
      if (d < score) { score = d; best = c; }
    }
    return best;
  }

  // 区画の矩形。c0〜c1 をまとめて1つにできる
  function spanRect(c0, c1, r, cols, rows, w, h, k) {
    var x0 = Math.round(c0 * w / cols), x1 = Math.round((c1 + 1) * w / cols);
    var y0 = Math.round(r * h / rows), y1 = Math.round((r + 1) * h / rows);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, k: k };
  }

  function tileRect(i, cols, rows, w, h) {
    return spanRect(i % cols, i % cols, Math.floor(i / cols), cols, rows, w, h, -1);
  }

  function stageCanvas(stage, cls) {
    var cv = stage.querySelector("canvas." + cls);
    if (!cv) {
      cv = document.createElement("canvas");
      cv.className = cls;
      stage.appendChild(cv);
    }
    var w = stage.clientWidth, h = stage.clientHeight;
    var bw = Math.round(w * DPR), bh = Math.round(h * DPR);
    // 幅だけを見ていると、動画のように後から高さが決まる素材で作り直されず、
    // 古い高さの絵が縦に引き伸ばされる
    if (cv.width !== bw || cv.height !== bh) {
      cv.width = bw;
      cv.height = bh;
    }
    return cv;
  }

  // 削っている途中の区画の、筆先がどこにいるか。
  // 光は削っている当の区画の中を通る。外へはみ出すと、どこを削っているか分からなくなる。
  function brushAt(t, k) {
    // 端で止めると光が隣のマスへ半分はみ出すので、少し内側を通す。
    // 削る線は筆が太く端が丸いので、内側を通してもマスは端まで削れる。
    var inset = Math.min(t.w * 0.26, t.h * 0.30);
    var kk = Math.max(0, Math.min(1, k));
    return {
      x: t.x + inset + (t.w - inset * 2) * kk,
      y: t.y + t.h / 2 + Math.sin(kk * 6.2) * t.h * 0.16
    };
  }

  // 開いた区画を、行ごとにひとつづきの帯へまとめる。
  // 区画数が多い設定でも、マスクの層数が増えすぎない。
  function openRects(revealed, partial, ord, cols, rows, w, h) {
    var open = {}, i;
    for (i = 0; i < revealed; i++) open[ord[i]] = 1;
    var cur = partial ? ord[partial.index] : -1;
    var out = [];
    for (var r = 0; r < rows; r++) {
      var run = -1;
      for (var c = 0; c <= cols; c++) {
        var idx = r * cols + c;
        if (c < cols && open[idx]) { if (run < 0) run = c; continue; }
        if (run >= 0) { out.push(spanRect(run, c - 1, r, cols, rows, w, h, -1)); run = -1; }
        if (c < cols && idx === cur) out.push(spanRect(c, c, r, cols, rows, w, h, partial.k));
      }
    }
    return out;
  }

  // 鮮明な層を、渡した矩形のぶんだけ見せる。
  // k が 0以上の矩形は削っている最中で、左から右へ境目をぼかしながら開く。
  function setMask(el, rects) {
    if (!rects) {
      el.style.webkitMaskImage = el.style.maskImage = "none";
      return;
    }
    var img = [], pos = [], size = [];
    for (var i = 0; i < rects.length; i++) {
      var t = rects[i];
      if (t.k < 0) {
        img.push("linear-gradient(rgba(0,0,0,1),rgba(0,0,0,1))");
      } else {
        var edge = Math.round(t.w * Math.max(0, Math.min(1, t.k)));
        var soft = Math.max(6, Math.round(Math.min(18, t.w * 0.35)));
        img.push("linear-gradient(to right, rgba(0,0,0,1) " + edge + "px, rgba(0,0,0,0) " +
          (edge + soft) + "px)");
      }
      pos.push(t.x + "px " + t.y + "px");
      size.push(t.w + "px " + t.h + "px");
    }
    var mi = img.join(","), mp = pos.join(","), ms = size.join(",");
    el.style.webkitMaskImage = mi;
    el.style.webkitMaskPosition = mp;
    el.style.webkitMaskSize = ms;
    el.style.maskImage = mi;
    el.style.maskPosition = mp;
    el.style.maskSize = ms;
  }

  // revealed: 開ききった区画の数 / partial: 削っている最中の {index, k}
  function applyCover(stage, mediaId, revealed, partial) {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    var sharp = stage.querySelector(".sharp");
    var haze = stage.querySelector(".haze");
    if (!sharp || !haze) return;

    hazeStyle(stage);

    var total = settings.sets * TILES_PER_SET;
    var cols = gridOf(total, w, h), rows = total / cols;
    var ord = order(mediaId, total);

    if (revealed >= total && !partial) {
      // 開ききったら覆いは要らない。動画なら復号も1本に戻る
      setMask(sharp, null);
      sharp.style.visibility = "visible";
      haze.style.visibility = "hidden";
      return;
    }
    haze.style.visibility = "visible";

    var rects = openRects(Math.min(revealed, total), partial, ord, cols, rows, w, h);
    if (!rects.length) { sharp.style.visibility = "hidden"; return; }
    sharp.style.visibility = "visible";
    setMask(sharp, rects);
  }

  // 削る演出を止める。止め忘れると、残ったコマが次の素材の上に描き続ける
  function stopScratch() {
    if (scratchRAF) { cancelAnimationFrame(scratchRAF); scratchRAF = 0; }
  }

  // from/to は開いた区画の数。1区画ずつ順に削る
  function scratchTo(stage, mediaId, from, to) {
    stopScratch();
    var w = stage.clientWidth, h = stage.clientHeight;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || settings.hide || !w || !h) { applyCover(stage, mediaId, to, null); clearFx(stage); return; }

    var total = settings.sets * TILES_PER_SET;
    var cols = gridOf(total, w, h), rows = total / cols;
    var ord = order(mediaId, total);
    var count = to - from;
    var span = count * TILE_MS;

    var fxcv = stageCanvas(stage, "fxlayer");
    var fx = fxcv.getContext("2d");
    fx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fx.clearRect(0, 0, w, h);
    var t0 = performance.now();

    function frame(now) {
      // 途中で素材が切り替わったら、この素材の続きは描かない
      if (stage.dataset.im !== mediaId) { scratchRAF = 0; return; }
      // rAF が渡す時刻は直前の performance.now() より前になることがある。
      // そのまま計算すると経過時間が負になり、区画番号が -1 に落ちる。
      var el = Math.max(0, Math.min(span, now - t0));
      var done = Math.max(0, Math.min(count, Math.floor(el / TILE_MS)));
      var k = Math.min(1, (el - done * TILE_MS) / TILE_MS);
      var idx = from + done;
      var partial = (done < count) ? { index: idx, k: k } : null;
      applyCover(stage, mediaId, from + done, partial);

      // 尾を引かせてから筆先を光らせる
      fx.globalCompositeOperation = "destination-out";
      fx.fillStyle = "rgba(0,0,0,0.16)";
      fx.fillRect(0, 0, w, h);
      fx.globalCompositeOperation = "source-over";
      if (partial && idx < total) {
        var t = tileRect(ord[idx], cols, rows, w, h);
        var q = brushAt(t, k);
        glow(fx, q.x, q.y, t.h * 0.62, 0.85);
        glow(fx, q.x, q.y, t.h * 0.24, 1);
      }

      if (el < span) scratchRAF = requestAnimationFrame(frame);
      else { scratchRAF = 0; applyCover(stage, mediaId, to, null); fadeOutFx(stage); }
    }
    scratchRAF = requestAnimationFrame(frame);
  }

  function clearFx(stage) {
    var cv = stage.querySelector("canvas.fxlayer");
    if (!cv) return;
    var x = cv.getContext("2d");
    x.setTransform(DPR, 0, 0, DPR, 0, 0);
    x.globalCompositeOperation = "source-over";
    x.clearRect(0, 0, stage.clientWidth, stage.clientHeight);
  }

  function fadeOutFx(stage) {
    var cv = stage.querySelector("canvas.fxlayer");
    if (!cv) return;
    var x = cv.getContext("2d");
    var w = stage.clientWidth, h = stage.clientHeight;
    var left = 26;
    function step() {
      x.setTransform(DPR, 0, 0, DPR, 0, 0);
      x.globalCompositeOperation = "destination-out";
      x.fillStyle = "rgba(0,0,0,0.18)";
      x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = "source-over";
      if (--left > 0) requestAnimationFrame(step);
      else x.clearRect(0, 0, w, h);
    }
    requestAnimationFrame(step);
  }

  function glow(ctx, x, y, r, a) {
    if (!isFinite(x) || !isFinite(y) || !isFinite(r) || r <= 0) return;
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,225,240," + a + ")");
    g.addColorStop(0.35, "rgba(" + PINK + "," + (a * 0.8).toFixed(3) + ")");
    g.addColorStop(1, "rgba(" + PINK + ",0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }

  // 素材の実寸が決まったとき・ステージの大きさが変わったときに覆いを組み直す
  function repaintCover() {
    var stage = document.getElementById("stage");
    if (!stage || !stage.dataset.im) return;
    applyCover(stage, stage.dataset.im, progress().tiles, null);
  }

  function watchStage(stage) {
    if (!window.ResizeObserver || stage.dataset.watched) return;
    stage.dataset.watched = "1";
    var last = "";
    new ResizeObserver(function () {
      var k = stage.clientWidth + "x" + stage.clientHeight;
      if (k === last) return;
      last = k;
      repaintCover();
    }).observe(stage);
  }

  window.addEventListener("resize", repaintCover);
  window.addEventListener("orientationchange", repaintCover);

  /* ---------- render: reveal ---------- */

  function renderMediaNav() {
    var nav = document.getElementById("mediaNav");
    if (images.length < 1) { nav.hidden = true; return; }
    nav.hidden = false;
    var i = currentIndex();
    var im = images[i];
    var st = isFull(im) ? "開封済み" : setsOf(im) > 0 ? "途中" : "未開封";
    document.getElementById("mediaPos").innerHTML =
      "<b>" + (i + 1) + "</b> / " + images.length + "　" + st;
    document.getElementById("prevMedia").disabled = i <= 0;
    document.getElementById("nextMedia").disabled = i >= images.length - 1;
  }

  // 選べるまとまりが2つ以上あるときだけ出す
  function renderPackBar() {
    var bar = document.getElementById("packBar");
    var sel = document.getElementById("packSel");
    if (!bar || !sel) return;

    var all = imagesOfSeason(curSeason().n);
    var ids = [], seen = {}, manual = false;
    all.forEach(function (im) {
      if (!im.pack) { manual = true; return; }
      if (!seen[im.pack]) { seen[im.pack] = 1; ids.push(im.pack); }
    });
    if (ids.length + (manual ? 1 : 0) < 2) { bar.hidden = true; return; }
    bar.hidden = false;

    var opts = ['<option value="">すべて（' + all.length + "）</option>"];
    ids.forEach(function (id) {
      var p = packById(id);
      var n = all.filter(function (im) { return im.pack === id; }).length;
      opts.push('<option value="' + id + '">' +
        escapeHtml(p ? p.name : id) + "（" + n + "）</option>");
    });
    if (manual) {
      var mn = all.filter(function (im) { return !im.pack; }).length;
      opts.push('<option value="_manual">手で追加したもの（' + mn + "）</option>");
    }
    sel.innerHTML = opts.join("");
    sel.value = settings.pack || "";
  }

  // 隠している間も開封は裏で進む。動画は止めておく
  function applyHide() {
    var stage = document.getElementById("stage");
    stage.classList.toggle("masked", !!settings.hide);
    document.getElementById("hideBtn").textContent = settings.hide ? "表示する" : "隠す";
    var vs = stage.querySelectorAll("video");
    for (var i = 0; i < vs.length; i++) {
      if (settings.hide) vs[i].pause();
      else vs[i].play().catch(function () {});
    }
  }

  function playStageVideos() {
    if (settings.hide) return;
    var vs = document.getElementById("stage").querySelectorAll("video");
    for (var i = 0; i < vs.length; i++) {
      if (vs[i].paused) vs[i].play().catch(function () {});
    }
  }

  function renderReveal() {
    renderPackBar();
    applyHide();
    var stage = document.getElementById("stage");
    var p = progress();

    document.getElementById("progN").innerHTML =
      p.sets + '<small>/ ' + settings.sets + " セット</small>";

    renderMediaNav();

    var m = mediaFor(p.idx);
    if (!m) {
      stage.innerHTML = '<div class="empty">画像がまだありません。<br>右上の設定から追加してください。</div>';
      document.getElementById("progSub").textContent = "1セットで" + TILES_PER_SET + "マス削れます";
      delete stage.dataset.im;
      lastTiles = -1;
      return;
    }

    // 素材が変わったら組み直す
    if (stage.dataset.im !== m.id) {
      stage.innerHTML = mediaHtml(m);
      stage.dataset.im = m.id;
      lastTiles = -1;
      // ぼかす側と鮮明な側の2枚があるので、どちらも動かす
      var vs = stage.querySelectorAll("video");
      for (var vi = 0; vi < vs.length; vi++) {
        if (!settings.hide) vs[vi].play().catch(function () {});
        // 動画は読み込み前の高さが 150px。実寸が分かった時点で覆いを組み直す
        vs[vi].addEventListener("loadedmetadata", repaintCover);
        vs[vi].addEventListener("loadeddata", repaintCover);
        // 自動再生を止められたとき、再生ボタンで動くのは押した1本だけ。もう1本も合わせて動かす
        vs[vi].addEventListener("play", playStageVideos);
      }
      var ims = stage.querySelectorAll("img.art");
      for (var ii = 0; ii < ims.length; ii++) {
        if (!ims[ii].complete) ims[ii].addEventListener("load", repaintCover);
      }
      watchStage(stage);
      syncHaze(stage);
    }

    // 進んだときだけ、区画を削る演出を走らせる
    if (lastTiles >= 0 && p.tiles > lastTiles) scratchTo(stage, m.id, lastTiles, p.tiles);
    else { stopScratch(); applyCover(stage, m.id, p.tiles, null); clearFx(stage); }
    lastTiles = p.tiles;

    var rest = 0;
    images.forEach(function (im) { if (!isFull(im)) rest += 1; });
    var banner = stage.querySelector(".done-banner");
    if (p.sets >= settings.sets) {
      if (!banner) {
        banner = document.createElement("div");
        banner.className = "done-banner";
        stage.appendChild(banner);
        // 絵にかぶるので、読める間だけ出して消す
        var shown = banner;
        setTimeout(function () { shown.classList.add("gone"); }, 3500);
      }
      banner.textContent = (!m.rec || rest === 0)
        ? "開ききりました。設定から追加できます"
        : "開ききりました。次のセットは未開封の1枚へ";
    } else if (banner) {
      banner.remove();
    }

    document.getElementById("progSub").textContent =
      p.sets >= settings.sets
        ? (m.rec ? "未開封が " + rest + " 枚" : "開ききりました")
        : "あと " + (settings.sets - p.sets) + " セットで完成";
  }

  /* ---------- session ---------- */

  function activeDate() {
    if (settings.debug && selDate) return fromKey(selDate);
    return today();
  }
  function activeSession(date) {
    if (settings.debug) return selSession ? sessionById(selSession) : (sessionFor(date) || SESSIONS[0]);
    return sessionFor(date);
  }

  /* ---------- タイマー ----------
   *
   * 秒で数える種目に付ける。押すと3秒の準備のあとに数え始める。
   * 終わってもセット完了は付けない。記録は今までどおり手で押す。
   * 残りは時刻から計算するので、画面が止まっていた間もずれない。
   * 枠は一度だけ作り、数字・バー・ボタンの文字だけを書き換える。
   * ボタンごと作り直すと、押している途中で消えてタップを取りこぼすため。
   */

  var READY_MS = 3000;
  var timer = null;   // { id, total, phase: "idle"|"ready"|"run"|"paused"|"done", at, left, shown }
  var timerTick = 0;
  var audio = null;
  var TIMER_HTML =
    '<div class="timer">' +
      '<div class="timer-cap"></div>' +
      '<div class="timer-n"></div>' +
      '<div class="timer-bar"><i></i></div>' +
      '<div class="ctl">' +
        '<button class="wide" data-t="toggle"></button>' +
        '<button class="step" data-t="reset"></button>' +
      '</div>' +
    '</div>';

  // 音はタップの中で鳴らせるようにしておかないと、iPhone では最後まで鳴らない
  function unlockAudio() {
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
    } catch (e) { audio = null; }
  }
  function beep(freq, ms, delay) {
    if (!audio) return;
    try {
      var t = audio.currentTime + (delay || 0) / 1000;
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      o.connect(g);
      g.connect(audio.destination);
      o.start(t);
      o.stop(t + ms / 1000 + 0.05);
    } catch (e) {}
  }

  function timerReady(now) {
    timer.phase = "ready";
    timer.at = now + READY_MS;
    timer.shown = 0;
  }
  function timerOpen(m) {
    unlockAudio();
    timer = { id: m.id, total: m.sec * 1000, left: m.sec * 1000 };
    timerReady(Date.now());
    timerRun();
  }
  function timerRun() {
    if (!timerTick) timerTick = setInterval(timerStep, 100);
    timerStep();
  }
  function timerStep() {
    var now = Date.now();
    if (timer && timer.phase === "ready") {
      var r = Math.ceil((timer.at - now) / 1000);
      if (r <= 0) {
        timer.phase = "run";
        timer.at = now + timer.left;
        beep(1320, 260);
      } else if (r !== timer.shown) {
        timer.shown = r;
        beep(880, 120);
      }
    }
    if (timer && timer.phase === "run") {
      timer.left = Math.max(0, timer.at - now);
      if (timer.left <= 0) {
        timer.phase = "done";
        beep(1320, 450, 0);
        beep(1320, 450, 550);
        beep(1760, 800, 1100);
        try { if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]); } catch (e) {}
      }
    }
    if (!timer || (timer.phase !== "ready" && timer.phase !== "run")) {
      clearInterval(timerTick);
      timerTick = 0;
    }
    paintTimer();
  }

  function paintTimer() {
    var el = document.querySelector("#moves .timer");
    if (!el || !timer) return;
    var ph = timer.phase;
    var cap = { idle: "スタートで3秒後に始まります", ready: "準備", run: "残り",
      paused: "一時停止中", done: "おわり。セット完了は下のボタンで" }[ph];
    var n = ph === "ready" ? Math.max(1, Math.ceil((timer.at - Date.now()) / 1000))
      : ph === "done" ? 0 : Math.ceil(timer.left / 1000);
    el.className = "timer " + ph;
    el.querySelector(".timer-cap").textContent = cap;
    el.querySelector(".timer-n").textContent = n;
    el.querySelector(".timer-bar i").style.width = ((timer.total - timer.left) / timer.total * 100).toFixed(1) + "%";
    el.querySelector('[data-t="toggle"]').textContent =
      { idle: "スタート", ready: "一時停止", run: "一時停止", paused: "再開", done: "もう一度" }[ph];
    el.querySelector('[data-t="reset"]').textContent = ph === "idle" || ph === "done" ? "閉じる" : "リセット";
  }

  function onTimerButton(act, m) {
    var now = Date.now();
    if (act === "open") {
      if (!timer || timer.id !== m.id) { timerOpen(m); renderSession(); }
      return;
    }
    if (!timer) return;
    if (act === "toggle") {
      unlockAudio();
      if (timer.phase === "ready" || timer.phase === "run") {
        if (timer.phase === "run") timer.left = Math.max(0, timer.at - now);
        timer.phase = "paused";
      } else {
        if (timer.phase === "done") timer.left = timer.total;
        timerReady(now);
      }
      timerRun();
      return;
    }
    if (act === "reset") {
      if (timer.phase === "idle" || timer.phase === "done") {
        timer = null;
        renderSession();
        return;
      }
      timer.phase = "idle";
      timer.left = timer.total;
      timerRun();
    }
  }

  function renderSession() {
    var date = activeDate();
    var k = key(date);
    var sess = activeSession(date);
    var tabs = document.getElementById("sessTabs");
    var moves = document.getElementById("moves");

    document.getElementById("sessDate").textContent =
      (date.getMonth() + 1) + "月" + date.getDate() + "日（" + DOW[date.getDay()] + "）";

    // 休養日はメニューを選べない。ずらすボタンのほうを使う
    if (settings.debug || sess) {
      tabs.hidden = false;
      tabs.innerHTML = ALL_SESSIONS.map(function (s) {
        return '<button data-sess="' + s.id + '" class="' +
          (sess && s.id === sess.id ? "on" : "") + '">' + s.label + "</button>";
      }).join("");
    } else {
      tabs.hidden = true;
    }

    if (!sess) {
      document.getElementById("sessTitle").textContent = "休養日";
      var sh = shiftable();
      var html = '<p class="rest">今日は予定日ではありません。<b>筋肉は休んでいる間に育ちます。</b></p>';
      if (sh) {
        html += '<p class="rest" style="margin-top:10px">' +
          "前日の" + sh.session.label + "が未実施です。今日にずらせます。</p>" +
          '<div class="ctl" style="margin-top:9px">' +
          '<button class="wide plus" id="shiftBtn">今日にずらす</button></div>';
      } else if (!settings.debug) {
        html += '<p class="rest" style="margin-top:10px">' +
          "予定日以外に行った分を記録したい場合は、設定のデバッグモードから入力できます。</p>";
      }
      moves.innerHTML = html;
      var sb = document.getElementById("shiftBtn");
      if (sb) sb.addEventListener("click", doShift);
      return;
    }

    document.getElementById("sessTitle").textContent =
      sess.label + "（" + targetSetsOf(sess, k) + "セット）" +
      (key(date) === key(today()) && shiftedToday() ? " ・繰り上げ" : "");

    moves.innerHTML = movesOf(sess, k).map(function (m) {
      var n = setsOn(k, m.id);
      var per = perSetOf(sess, m);
      var ctl;
      if (settings.debug) {
        ctl = '<button class="step" data-d="-1"' + (n <= 0 ? " disabled" : "") + ">−1</button>" +
          '<button class="wide plus" data-d="1">セット追加</button>';
      } else if (per === 1) {
        ctl = n > 0
          ? '<button class="wide undo" data-d="-1">完了 ✓　取り消す</button>'
          : '<button class="wide plus" data-d="1">セット完了</button>';
      } else {
        // 2セット以上のときは、1つ戻すボタンを別に出す
        ctl = (n > 0 ? '<button class="step" data-d="-1">−1</button>' : "") +
          (n >= per
            ? '<button class="wide undo" data-d="0" disabled>完了 ✓</button>'
            : '<button class="wide plus" data-d="1">セット完了（' + n + " / " + per + "）</button>");
      }
      return '<div class="move' + (m.isCore ? " core" : "") + '" data-move="' + m.id + '">' +
        (m.isCore ? '<div class="core-label">締めの体幹</div>' : "") +
        '<div class="move-top"><div>' +
        '<div class="move-name">' +
        (m.how ? '<a class="how" href="' + m.how + '" target="_blank" rel="noopener">' + m.name + "</a>" : m.name) +
        (m.sec ? ' <span class="unit sec">秒キープ</span>' : ' <span class="unit">回数</span>') + "</div>" +
        '<div class="move-note">' + m.note + "</div>" +
        (m.step ? '<div class="move-how"><b>手順</b>' + m.step + "</div>" : "") +
        (m.count ? '<div class="move-how"><b>数え方</b>' + m.count + "</div>" : "") +
        (settings.debug && n > 0
          ? '<div class="move-sets">' + n + " セット記録済み</div>"
          : (!settings.debug && per > 1 && n > 0
            ? '<div class="move-sets">' + n + " / " + per + " セット</div>" : "")) +
        "</div>" +
        '<div class="move-n">' + (m.sec ? m.sec + "<small>秒</small>" : m.reps + "<small>回</small>") + "</div></div>" +
        '<div class="ctl">' +
        (m.sec ? '<button class="step tbtn" data-t="open">タイマー</button>' : "") +
        ctl + "</div>" +
        (timer && timer.id === m.id ? TIMER_HTML : "") + "</div>";
    }).join("");
    paintTimer();

    if (sess.id === JOINT.id) {
      moves.innerHTML += '<p class="rest" style="margin-top:14px">' +
        "痛みが出たらその種目はやめておきます。股関節を深く曲げる・脚を組む・内股にひねる姿勢は避け、主治医や理学療法士から言われている制限を優先してください。</p>";
    }

    if (key(date) === key(today()) && shiftedToday() && daySets(k) === 0) {
      moves.innerHTML += '<p class="rest" style="margin-top:14px">' +
        '<button id="undoShiftBtn" style="color:var(--muted);text-decoration:underline;font-size:0.78rem">' +
        "繰り上げを取り消す</button></p>";
      document.getElementById("undoShiftBtn").addEventListener("click", undoShift);
    }
  }

  /* ---------- 体力づくりプラン ----------
   *
   * 開始日から91日を3つのフェーズに分け、日ごとに睡眠・食事・休養・散歩・外出を割り当てる。
   * 筋トレは上のメニューで記録するので、ここには出さない。
   */

  var PLAN_DAYS = 91;
  var PHASES = [
    { name: "生活リズム", desc: "睡眠・2食＋補食・散歩を整える時期です。" },
    { name: "基礎体力", desc: "散歩と筋トレを続けて、体を動かすことに慣れる時期です。" },
    { name: "2日連続の外出", desc: "週末の外出を、体調に合わせて少しずつ延ばす時期です。" }
  ];

  function planDayIndex(date) { return dayDiff(settings.planStart, date); }
  function planPhase(date) {
    var n = planDayIndex(date);
    return n < 0 || n >= PLAN_DAYS ? -1 : n < 28 ? 0 : n < 56 ? 1 : 2;
  }

  function planTasks(date) {
    var n = planDayIndex(date), p = planPhase(date), w = date.getDay();
    if (p < 0) return [];
    var list = [
      { id: "sleep", title: "睡眠を優先する", detail: "1:00〜1:30に寝て、9:30に起きる。7.5〜8.5時間が目安。眠い日は早めに寝てOK。" },
      { id: "food", title: "昼・夕の2食＋補食", detail: "朝食は無理しない。午後か夜に補食を1〜2回。" },
      { id: "rest", title: "体調に合わせて休む", detail: "昼寝は20〜30分まで。強い眠気や疲れはがまんしない。" }
    ];
    var weekend = w === 0 || w === 6;
    if (p === 0) {
      if (!weekend) {
        list.push({ id: "walk", title: "散歩 20〜30分", detail: "話せるくらいの速さで。つらい日は5〜10分でOK。" });
      } else {
        list.push({ id: "outing", title: w === 6 ? "無理のない短い外出" : "休養＋近所でランチ",
          detail: "最初は生活リズムが優先。疲れが強い日は休みましょう。" });
      }
      return list;
    }
    if (w === 2 || w === 3 || w === 5) {
      list.push({ id: "walk", title: "散歩 20〜30分", detail: "息が上がりすぎない速さで。体調に合わせて短くしてOK。" });
    } else if (weekend) {
      var title;
      if (p === 1) {
        title = w === 6 ? "外出の目安：12〜17時" : "ランチ＋軽い買い物 1時間くらい";
      } else {
        var wk = Math.min(3, Math.floor((n - 56) / 7));
        title = "外出の目安：" + (w === 6
          ? ["12〜17時", "12〜17時", "11〜17時", "11〜18時"][wk]
          : ["ランチくらい", "ランチ＋買い物1〜2時間", "12〜16時", "11〜17時"][wk]);
      }
      list.push({ id: "outing", title: title, detail: "移動・食事・休憩を含めた目安。翌日まで疲れが残ったら、次は短く。" });
    }
    return list;
  }

  function planChecked(k) {
    var r = planChecks[k];
    if (!r) return false;
    for (var id in r) if (r[id] === true) return true;
    return false;
  }

  function renderPlan() {
    var t = today();
    var date = planSel ? fromKey(planSel) : t;
    var k = key(date);
    var n = planDayIndex(date);
    var p = planPhase(date);
    var isToday = k === key(t);

    document.getElementById("planDate").textContent =
      (isToday ? "今日 · " : "") + (date.getMonth() + 1) + "月" + date.getDate() + "日（" + DOW[date.getDay()] + "）";
    var pill = document.getElementById("planPhase");
    pill.className = "phase-pill" + (p >= 0 ? " p" + (p + 1) : "");
    pill.textContent = p >= 0 ? "フェーズ" + (p + 1) + " " + PHASES[p].name : "期間外";

    var fill = document.getElementById("planFill");
    if (p >= 0) {
      document.getElementById("planDay").textContent = "体力づくり " + (n + 1) + "日目 / " + PLAN_DAYS + "日";
      document.getElementById("planDesc").textContent = PHASES[p].desc;
    } else {
      document.getElementById("planDay").textContent = n < 0
        ? "体力づくりの開始まで " + (-n) + "日" : "91日間の予定が終わりました";
      document.getElementById("planDesc").textContent = n < 0
        ? "開始日までは、無理のないペースで。開始日は設定で変えられます。"
        : "体調と生活の変化をふり返って、これからのペースを決めましょう。";
    }
    fill.style.width = Math.max(0, Math.min(100, Math.round((n + 1) / PLAN_DAYS * 100))) + "%";
    fill.style.background = "var(--ph" + (p >= 0 ? p + 1 : 1) + ")";

    var rec = planChecks[k] || {};
    document.getElementById("planTasks").innerHTML = planTasks(date).map(function (task) {
      var on = rec[task.id] === true;
      return '<label class="ptask' + (on ? " done" : "") + '">' +
        '<input type="checkbox" data-pt="' + task.id + '"' + (on ? " checked" : "") + ">" +
        "<span><b>" + task.title + "</b><small>" + task.detail + "</small></span></label>";
    }).join("");
  }

  /* ---------- calendar ---------- */

  function renderDow() {
    document.getElementById("dowRow").innerHTML = DOW.map(function (d, i) {
      return '<div class="dow' + (i === 0 ? " sun" : i === 6 ? " sat" : "") + '">' + d + "</div>";
    }).join("");
  }

  function renderCalendar() {
    var first = new Date(viewYear, viewMonth, 1);
    var last = new Date(viewYear, viewMonth + 1, 0);
    var tdyKey = key(today());

    document.getElementById("calTitle").textContent = viewYear + "年 " + (viewMonth + 1) + "月";

    var cells = [];
    for (var p = 0; p < first.getDay(); p++) cells.push('<button class="day pad" disabled></button>');

    for (var d = 1; d <= last.getDate(); d++) {
      var date = new Date(viewYear, viewMonth, d);
      var k = key(date);
      var planned = !!sessionFor(date);
      var got = daySets(k);
      var tgt = dayTargetSets(date) || 1;
      var cls = "day in";
      if (planned) cls += " planned";
      if (got > 0 && got < tgt) cls += " part";
      if (got >= tgt && got > 0) cls += " full";
      if (k === tdyKey) cls += " today";
      if (k === (settings.debug ? selDate : planSel)) cls += " sel";
      var ph = planPhase(date);
      if (ph >= 0) cls += " ph" + (ph + 1);
      if (planChecked(k)) cls += " pc";
      // やった日は実際のメニュー、これからの予定日は予定のメニューを出す。
      // 済んだ日より前の予定は出さない。メニューを選び直すと並び全体がずれ、
      // やらなかった過去の日の表示だけが後から変わってしまうため。
      var did = doneSession(k);
      var mark = did ? SHORT[did.id]
        : (planned && k >= tdyKey ? SHORT[sessionFor(date).id] : "");
      cells.push(
        '<button class="' + cls + '" data-k="' + k + '">' +
        d + (mark ? '<i class="mk' + (did ? "" : " plan") + '">' + mark + "</i>" : "") +
        "</button>"
      );
    }
    document.getElementById("calGrid").innerHTML = cells.join("");
  }

  /* ---------- settings ---------- */

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // 画面下のパック選びとは切り離し、このシーズンのものを全部、パックごとに並べる
  function renderImageList() {
    var list = document.getElementById("imgList");
    var all = imagesOfSeason(curSeason().n);
    if (!all.length) {
      list.innerHTML = '<p class="note" style="margin:0">' +
        (DEMO ? "未登録です。いまはサンプル素材を表示しています。"
              : "シーズン" + curSeason().n + "の画像はまだありません。") + "</p>";
      return;
    }
    var cur = images[currentIndex()];
    var groups = [], byGroup = {};
    all.forEach(function (im) {
      var g = im.pack || "_manual";
      if (!byGroup[g]) { byGroup[g] = []; groups.push(g); }
      byGroup[g].push(im);
    });

    list.innerHTML = groups.map(function (g) {
      var p = g === "_manual" ? null : packById(g);
      var title = g === "_manual" ? "手で追加したもの" : (p ? p.name : g);
      return (groups.length > 1
        ? '<div class="imggroup">' + escapeHtml(title) + "（" + byGroup[g].length + "）</div>"
        : "") + byGroup[g].map(imageRow).join("");
    }).join("");

    function imageRow(im) {
      var on = !!cur && im.id === cur.id;
      var n = setsOf(im);
      var st = (isFull(im) ? "開封済み" : n > 0 ? "途中 " + n + " / " + settings.sets : "未開封") +
        (on ? "・表示中" : "");
      return '<div class="imgrow' + (on ? " active" : "") + '">' +
        (im.type === "video"
          ? '<div class="thumb" style="filter:none;display:grid;place-items:center;font-size:0.62rem;color:var(--muted)">動画</div>'
          : '<img class="thumb" src="' + urlFor(im) + '" alt="">') +
        '<div class="meta"><b>' + escapeHtml(im.name) + "</b><span>" + st + "</span></div>" +
        '<button class="act" data-use="' + im.id + '">表示</button>' +
        '<button class="act del" data-del="' + im.id + '">削除</button></div>';
    }
  }

  function seasonMeta(s, now) {
    var f = fullImagesOfSeason(s).length;
    return '<div class="meta"><b>シーズン' + s.n + (now ? "（実施中）" : "") + "</b><span>" +
      seasonTerm(s) + "　" + seasonSets(s) + " セット　" +
      f + " / " + imagesOfSeason(s.n).length + " 枚開封</span></div>";
  }

  function renderSeasons() {
    var cur = curSeason();
    document.getElementById("seasonNow").innerHTML =
      '<div class="season now">' + seasonMeta(cur, true) + "</div>";

    var past = settings.seasons.slice(0, -1).reverse();
    document.getElementById("seasonList").innerHTML = past.map(function (s) {
      var f = fullImagesOfSeason(s);
      return '<div class="season">' + seasonMeta(s, false) +
        (f.length ? '<button class="act" data-open="' + s.n + '">開封済みを見る</button>' : "") +
        "</div>" +
        '<div class="seasonimgs" id="si' + s.n + '" hidden>' +
        f.map(function (im) {
          return '<button class="sthumb" data-view="' + im.id + '">' +
            (im.type === "video"
              ? "<span>動画</span>"
              : '<img src="' + urlFor(im) + '" alt="">') + "</button>";
        }).join("") + "</div>";
    }).join("");
  }

  // 開封し切った素材は、ぼかさずそのまま見られる
  function openViewer(id) {
    var im = null;
    for (var i = 0; i < allImages.length; i++) if (allImages[i].id === id) im = allImages[i];
    if (!im) return;
    document.getElementById("viewerIn").innerHTML = im.type === "video"
      ? '<video src="' + urlFor(im) + '" controls autoplay loop playsinline></video>'
      : '<img src="' + urlFor(im) + '" alt="">';
    document.getElementById("viewer").classList.add("open");
  }

  function closeViewer() {
    document.getElementById("viewer").classList.remove("open");
    document.getElementById("viewerIn").innerHTML = "";
  }

  function renderPassState() {
    var el = document.getElementById("passState");
    if (!el) return;
    if (!window.crypto || !crypto.subtle) {
      el.textContent = "この環境では使えません。HTTPS で開いてください。";
      return;
    }
    el.textContent = loadPass()
      ? "保存済みです。PC 側の .env と同じであることを確かめてください。"
      : "PC 側の .env に入れたものと同じ合言葉を保存してください。";

    // 打っている最中に書き換えない
    var inp = document.getElementById("passInput");
    if (inp && document.activeElement !== inp) inp.value = loadPass();
  }

  function renderPacks() {
    var box = document.getElementById("packList");
    if (!box) return;
    if (!packsLoaded) {
      box.innerHTML = '<p class="note" style="margin:0">パックを調べています…</p>';
      return;
    }
    if (!packs.length) {
      box.innerHTML = '<p class="note" style="margin:0">パックはまだありません。</p>';
      return;
    }
    var have = importedSrc();
    box.innerHTML = packs.map(function (p) {
      var got = 0;
      p.files.forEach(function (f) { if (have[p.id + "/" + f]) got++; });
      var rest = p.files.length - got;
      return '<div class="season">' +
        '<div class="meta"><b>' + escapeHtml(p.name) + "</b><span>" +
        p.files.length + " 件　" +
        (rest ? "未取り込み " + rest + " 件" : "取り込み済み") + "</span></div>" +
        (rest ? '<button class="act" data-pack="' + p.id + '">取り込む</button>' : "") +
        "</div>";
    }).join("");
  }

  function renderSettings() {
    document.getElementById("planStartInput").value = settings.planStart;
    document.getElementById("verNote").textContent = "版 " + VERSION;
    renderSeasons();
    renderPacks();
    renderPassState();

    var dbgField = document.getElementById("debugField");
    if (DEMO) {
      dbgField.hidden = true;
    } else {
      document.getElementById("debugSwitch").classList.toggle("on", settings.debug);
    }

    var weekly = settings.mode === "weekly";

    document.getElementById("modeSeg").innerHTML =
      '<button data-mode="weekly" class="' + (weekly ? "on" : "") + '">曜日で決める</button>' +
      '<button data-mode="interval" class="' + (weekly ? "" : "on") + '">日数で決める</button>';

    document.getElementById("weeklyBox").hidden = !weekly;
    document.getElementById("intervalBox").hidden = weekly;

    document.getElementById("dowPicker").innerHTML = DOW.map(function (d, i) {
      return '<button data-dow="' + i + '" class="' + (settings.days.indexOf(i) >= 0 ? "on" : "") + '">' + d + "</button>";
    }).join("");

    document.getElementById("intervalSeg").innerHTML = INTERVAL_CHOICES.map(function (n) {
      return '<button data-interval="' + n + '" class="' + (settings.interval === n ? "on" : "") + '">' +
        INTERVAL_LABEL[n] + "</button>";
    }).join("");

    var a = fromKey(settings.anchor);
    document.getElementById("anchorNote").textContent =
      "曜日に関係なく " + INTERVAL_LABEL[settings.interval] + " のペースで、胸 → 脚 → 背中 を順に回します。" +
      "起点は " + (a.getMonth() + 1) + "月" + a.getDate() + "日です。繰り上げるたびに起点がずれます。";

    document.getElementById("setSeg").innerHTML = SET_CHOICES.map(function (n) {
      return '<button data-sets="' + n + '" class="' + (settings.sets === n ? "on" : "") + '">' + n + "</button>";
    }).join("");

    document.getElementById("perMoveSeg").innerHTML = PER_MOVE_CHOICES.map(function (n) {
      return '<button data-per="' + n + '" class="' + (settings.perMove === n ? "on" : "") + '">' +
        n + "</button>";
    }).join("");

    var perSession = 3 * settings.perMove;
    document.getElementById("perMoveNote").textContent =
      "1回のトレーニングは 種目3つ × " + settings.perMove + " セットで、合計 " +
      perSession + " セットです。" +
      (settings.perMove === 1 ? "きつくなってきたら増やしてください。" : "");

    var sessions = Math.ceil(settings.sets / perSession);
    document.getElementById("setNote").textContent =
      "1セットで " + TILES_PER_SET + " マス、合計 " + (settings.sets * TILES_PER_SET) +
      " マス。1回のトレーニングで " + perSession + " セットなので、約 " + sessions + " 回" +
      (weekly ? "" : "（約 " + sessions * settings.interval + " 日）") + "で1枚が完成します。";

    renderImageList();
  }

  function renderAll() {
    var flag = document.getElementById("debugFlag");
    flag.hidden = !(DEMO || settings.debug);
    flag.textContent = DEMO ? "DEMO" : "DEBUG";
    renderReveal();
    renderSession();
    renderPlan();
    renderCalendar();
  }

  /* ---------- events ---------- */

  document.getElementById("moves").addEventListener("click", function (e) {
    var tb = e.target.closest("[data-t]");
    if (tb) {
      var tw = tb.closest("[data-move]");
      var ts = activeSession(activeDate());
      if (!tw || !ts) return;
      movesOf(ts, key(activeDate())).forEach(function (m) {
        if (m.id === tw.dataset.move) onTimerButton(tb.dataset.t, m);
      });
      return;
    }
    var b = e.target.closest("[data-d]");
    if (!b || b.disabled) return;
    var wrap = b.closest("[data-move]");
    if (!wrap) return;

    var date = activeDate();
    var k = key(date);
    var sess = activeSession(date);
    if (!sess) return;

    var moveId = wrap.dataset.move;
    var d = Number(b.dataset.d);
    var mv = null;
    movesOf(sess, k).forEach(function (m) { if (m.id === moveId) mv = m; });
    if (!mv) return;
    if (d > 0 && !settings.debug && setsOn(k, moveId) >= perSetOf(sess, mv)) return;
    addSet(k, moveId, d);
    var before = progress();
    function done() {
      renderAll();
      if (d <= 0) return;
      var after = progress();
      if (after.idx !== before.idx) scrollToTiles(0, after.tiles);
      else if (after.tiles > before.tiles) scrollToTiles(before.tiles, after.tiles);
    }
    applySetDelta(d, sess.openAll ? k : null).then(done, done);
  });

  // 開いたばかりの区画が画面に入るところまで戻す。隠しているときは動かさない
  function scrollToTiles(from, to) {
    if (settings.hide) return;
    var stage = document.getElementById("stage");
    if (!stage || !stage.dataset.im) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    var r = stage.getBoundingClientRect();
    var top = r.top, bottom = r.bottom;
    var total = settings.sets * TILES_PER_SET;
    if (w && h && to > from) {
      var cols = gridOf(total, w, h), rows = total / cols;
      var ord = order(stage.dataset.im, total);
      top = Infinity; bottom = -Infinity;
      for (var i = from; i < Math.min(to, total); i++) {
        var t = tileRect(ord[i], cols, rows, w, h);
        top = Math.min(top, r.top + t.y);
        bottom = Math.max(bottom, r.top + t.y + t.h);
      }
    }
    var vh = window.innerHeight;
    // 散らばった区画がまとめて入るなら真ん中に、入らなければ上端をそろえる
    var y = bottom - top > vh - 40
      ? window.scrollY + top - 20
      : window.scrollY + (top + bottom) / 2 - vh / 2;
    window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }

  // 低電力モードなどでは、触った直後でないと再生が許されない。どこかに触れたら動かす
  document.addEventListener("touchend", playStageVideos, true);
  document.addEventListener("click", playStageVideos, true);

  document.getElementById("hideBtn").addEventListener("click", function () {
    settings.hide = !settings.hide;
    saveSettings();
    applyHide();
    repaintCover();
  });

  document.getElementById("prevMedia").addEventListener("click", function () {
    var i = currentIndex();
    if (i <= 0) return;
    settings.currentId = images[i - 1].id;
    saveSettings();
    renderAll();
    renderImageList();
  });

  document.getElementById("nextMedia").addEventListener("click", function () {
    var i = currentIndex();
    if (i < 0 || i >= images.length - 1) return;
    settings.currentId = images[i + 1].id;
    saveSettings();
    renderAll();
    renderImageList();
  });

  document.getElementById("sessTabs").addEventListener("click", function (e) {
    var b = e.target.closest("[data-sess]");
    if (!b) return;
    if (settings.debug) {
      // デバッグ中は、予定を変えずに記録先だけ切り替える
      selSession = b.dataset.sess;
      renderSession();
      return;
    }
    pickSession(today(), b.dataset.sess);
    renderAll();
  });

  document.getElementById("calGrid").addEventListener("click", function (e) {
    var b = e.target.closest(".day");
    if (!b || b.disabled || !b.dataset.k) return;
    planSel = b.dataset.k === key(today()) ? null : b.dataset.k;
    if (settings.debug) {
      selDate = b.dataset.k;
      var s = sessionFor(fromKey(selDate));
      if (s) selSession = s.id;
      renderAll();
      return;
    }
    // ふだんは、その日の体力づくりの内容を見るだけ。筋トレのメニューは今日のまま
    renderCalendar();
    renderPlan();
    document.getElementById("planCard").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  document.getElementById("planTasks").addEventListener("change", function (e) {
    var c = e.target.closest("[data-pt]");
    if (!c) return;
    var k = planSel || key(today());
    if (!planChecks[k]) planChecks[k] = {};
    planChecks[k][c.dataset.pt] = c.checked;
    savePlanChecks();
    c.closest(".ptask").classList.toggle("done", c.checked);
    renderCalendar();
  });

  document.getElementById("planStartInput").addEventListener("change", function (e) {
    var v = e.target.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    settings.planStart = v;
    saveSettings();
    renderAll();
  });

  document.getElementById("prevMonth").addEventListener("click", function () {
    viewMonth -= 1;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    renderCalendar();
  });
  document.getElementById("nextMonth").addEventListener("click", function () {
    viewMonth += 1;
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendar();
  });
  document.getElementById("thisMonth").addEventListener("click", function () {
    var t = today();
    viewYear = t.getFullYear(); viewMonth = t.getMonth();
    renderCalendar();
  });

  var sheetBg = document.getElementById("sheetBg");
  document.getElementById("openSettings").addEventListener("click", function () {
    renderSettings();
    sheetBg.classList.add("open");
    // パックは後から増える。開くたびに取りに行かないと、
    // アプリを閉じるまで新しいパックが出てこない。
    loadPacks().then(function () { renderPacks(); renderImageList(); });
  });
  document.getElementById("closeSheet").addEventListener("click", function () {
    sheetBg.classList.remove("open");
  });
  sheetBg.addEventListener("click", function (e) {
    if (e.target === sheetBg) sheetBg.classList.remove("open");
  });

  if (!DEMO) {
    document.getElementById("debugSwitch").addEventListener("click", function () {
      settings.debug = !settings.debug;
      if (!settings.debug) { selDate = null; selSession = null; }
      saveSettings();
      renderSettings();
      renderAll();
    });
  }

  document.getElementById("modeSeg").addEventListener("click", function (e) {
    var b = e.target.closest("[data-mode]");
    if (!b) return;
    settings.mode = b.dataset.mode;
    if (settings.mode === "interval") settings.anchor = key(today());
    saveSettings();
    renderSettings();
    renderAll();
  });

  document.getElementById("intervalSeg").addEventListener("click", function (e) {
    var b = e.target.closest("[data-interval]");
    if (!b) return;
    settings.interval = Number(b.dataset.interval);
    saveSettings();
    renderSettings();
    renderAll();
  });

  document.getElementById("dowPicker").addEventListener("click", function (e) {
    var b = e.target.closest("[data-dow]");
    if (!b) return;
    var n = Number(b.dataset.dow);
    var i = settings.days.indexOf(n);
    if (i >= 0) { if (settings.days.length > 1) settings.days.splice(i, 1); }
    else settings.days.push(n);
    saveSettings();
    renderSettings();
    renderAll();
  });

  document.getElementById("perMoveSeg").addEventListener("click", function (e) {
    var b = e.target.closest("[data-per]");
    if (!b) return;
    settings.perMove = Number(b.dataset.per);
    saveSettings();
    renderSettings();
    renderAll();
  });

  document.getElementById("setSeg").addEventListener("click", function (e) {
    var b = e.target.closest("[data-sets]");
    if (!b) return;
    settings.sets = Number(b.dataset.sets);
    saveSettings();
    renderSettings();
    renderAll();
  });

  document.getElementById("startSeason").addEventListener("click", startSeason);

  document.getElementById("closeViewer").addEventListener("click", closeViewer);

  document.getElementById("seasonList").addEventListener("click", function (e) {
    var o = e.target.closest("[data-open]");
    if (o) {
      var box = document.getElementById("si" + o.dataset.open);
      box.hidden = !box.hidden;
      o.textContent = box.hidden ? "開封済みを見る" : "閉じる";
      return;
    }
    var v = e.target.closest("[data-view]");
    if (v) openViewer(v.dataset.view);
  });

  document.getElementById("addImage").addEventListener("click", function () {
    document.getElementById("fileInput").click();
  });

  // blob と名前から1件ぶん作って保存する。素通しでも伏せたものでも通り道は同じ。
  function storeMedia(blob, name, pack, src) {
    var mime = blob.type || "";
    var rec = {
      id: String(Date.now()) + "-" + Math.random().toString(36).slice(2, 8),
      name: name || "ファイル",
      blob: blob,
      mime: mime,
      type: mime.indexOf("video") === 0 ? "video" : "image",
      sets: 0,
      season: curSeason().n,
      pack: pack || null,
      src: src || null,
      added: Date.now()
    };
    return tx("readwrite", function (s) { return s.put(rec); }).then(function () { return rec; });
  }

  function afterStore(recs) {
    allImages = allImages.concat(recs);
    syncImages();
    delete document.getElementById("stage").dataset.im;
    renderSettings();
    renderAll();
  }

  // File の参照を先に配列へ写してから入力欄を空にする。
  // 順番を逆にすると value を空にした時点で選択が消え、何も保存されない。
  function pickedFiles(e) {
    var list = e.target.files ? Array.prototype.slice.call(e.target.files) : [];
    e.target.value = "";
    return list;
  }

  function dbOrWarn() {
    return (dbReady || Promise.resolve()).then(function () {
      if (!db) throw new Error("この環境では保存できません。プライベートブラウズを解除して開いてください。");
    });
  }

  document.getElementById("fileInput").addEventListener("change", function (e) {
    var list = pickedFiles(e);
    if (!list.length) return;

    dbOrWarn().then(function () {
      return Promise.all(list.map(function (f) { return storeMedia(f, f.name); }));
    }).then(afterStore).catch(function (err) {
      alert((err && err.message) || "保存に失敗しました。空き容量を確認してください。");
    });
  });

  document.getElementById("addSealed").addEventListener("click", function () {
    if (!loadPass()) { alert("先に合言葉を保存してください。"); return; }
    document.getElementById("sealedInput").click();
  });

  // 伏せたファイルは、復号してそのまま保存する。画面に出す処理は通らない。
  document.getElementById("sealedInput").addEventListener("change", function (e) {
    var list = pickedFiles(e);
    if (!list.length) return;
    var pass = loadPass();
    if (!pass) { alert("先に合言葉を保存してください。"); return; }

    var bad = list.filter(function (f) { return !isSealed(f); });
    if (bad.length) {
      alert(".kcz のファイルを選んでください。");
      return;
    }

    var btn = document.getElementById("addSealed");
    btn.disabled = true;
    btn.textContent = "取り込んでいます…";

    dbOrWarn().then(function () {
      var recs = [];
      // 1件ずつ順に。まとめて走らせると鍵の導出が重なって無駄が出る
      return list.reduce(function (chain, f) {
        return chain.then(function () {
          return openSealed(f, pass).then(function (blob) {
            return storeMedia(blob, "封 " + (recs.length + 1), null, null);
          }).then(function (rec) { recs.push(rec); });
        });
      }, Promise.resolve()).then(function () { return recs; });
    }).then(function (recs) {
      afterStore(recs);
      alert(recs.length + " 件を取り込みました。何が入っているかは開くまで分かりません。");
    }).catch(function (err) {
      alert((err && err.message) || "取り込めませんでした。");
    }).then(function () {
      btn.disabled = false;
      btn.textContent = ".kcz を取り込む";
    });
  });

  document.getElementById("packSel").addEventListener("change", function (e) {
    settings.pack = e.target.value || null;
    settings.currentId = null;
    saveSettings();
    syncImages();
    lastTiles = -1;
    delete document.getElementById("stage").dataset.im;
    renderAll();
    renderSettings();
  });

  document.getElementById("packList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-pack]");
    if (!b) return;
    var p = packById(b.dataset.pack);
    if (!p) return;

    b.disabled = true;
    b.textContent = "取り込み中…";
    dbOrWarn().then(function () {
      return importPack(p);
    }).then(function (recs) {
      if (!recs.length) { alert("新しいものはありませんでした。"); return; }
      afterStore(recs);
      alert(recs.length + " 件を取り込みました。何が入っているかは開くまで分かりません。");
    }).catch(function (err) {
      alert((err && err.message) || "取り込めませんでした。");
    }).then(function () {
      b.disabled = false;
      b.textContent = "取り込む";
      renderPacks();
    });
  });

  document.getElementById("passSave").addEventListener("click", function () {
    savePass(document.getElementById("passInput").value.trim());
    keyCache = {};
    renderPassState();
  });

  document.getElementById("imgList").addEventListener("click", function (e) {
    var use = e.target.closest("[data-use]");
    if (use) {
      // 絞り込み中のパックに入っていなければ、その画像のパックへ切り替える
      var im = null;
      allImages.forEach(function (x) { if (x.id === use.dataset.use) im = x; });
      if (im && settings.pack && settings.pack !== (im.pack || "_manual")) {
        settings.pack = im.pack || "_manual";
      }
      settings.currentId = use.dataset.use;
      saveSettings();
      syncImages();
      renderImageList();
      renderAll();
      return;
    }
    var del = e.target.closest("[data-del]");
    if (!del) return;
    var id = del.dataset.del;
    if (!confirm("削除しますか。")) return;
    tx("readwrite", function (s) { return s.delete(id); }).then(function () {
      allImages = allImages.filter(function (im) { return im.id !== id; });
      syncImages();
      if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; }
      if (settings.currentId === id) {
        settings.currentId = images.length ? images[0].id : null;
        saveSettings();
      }
      delete document.getElementById("stage").dataset.im;
      renderSettings();
      renderAll();
    });
  });

  /* ---------- boot ---------- */

  var t0 = today();
  viewYear = t0.getFullYear();
  viewMonth = t0.getMonth();
  selDate = key(t0);

  renderDow();
  renderAll();

  loadPacks().then(function () { renderPacks(); });

  // 古い版のページが開いたら、最新版を読み直す。GitHub Pages は HTML を10分キャッシュさせ、
  // ホーム画面から開くアプリはそれより長く古いページを使い続けることがある
  function checkLatest() {
    if (VERSION === "?") return;
    fetch(location.pathname + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
      return r.ok ? r.text() : "";
    }).then(function (html) {
      var m = /app\.js\?v=([^"&]+)/.exec(html);
      if (!m || m[1] === VERSION) return;
      // 読み直しても古いままなら、繰り返さない
      if (new URLSearchParams(location.search).get("v") === m[1]) return;
      location.replace(location.pathname + "?v=" + encodeURIComponent(m[1]));
    }).catch(function () {});
  }
  checkLatest();
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) checkLatest();
  });

  dbReady = openDB().then(function (d) {
    db = d;
    return tx("readonly", function (s) { return s.getAll(); });
  }).then(function (recs) {
    allImages = (recs || []).sort(function (a, b) { return a.added - b.added; });
    return migrateSets().then(migrateImageSeason);
  }).then(function () {
    syncImages();
    delete document.getElementById("stage").dataset.im;
    renderReveal();
  }).catch(function () {
    document.getElementById("stage").innerHTML =
      '<div class="empty">この環境では保存できません。<br>プライベートブラウズを解除して開いてください。</div>';
  });
})();
