/**
 * مهمة الكواكب الخمسة: ربط اللعبة بجدول Google
 * ------------------------------------------------
 * يحفظ هذا السكربت في الجدول:
 *   - ملخّصًا عامًّا يقرؤه الطلاب: الكواكب المفتوحة، وأسماء الأنشطة، وكريستالات كل مجموعة، وحالة الحصاد.
 *   - قاعدة كل مجموعة في ورشة البناء.
 *   - درجات الطلاب كاملة، ولا يقرؤها إلا المعلّم بعد الدخول بكلمة السر.
 *
 * هذا السكربت هو المرجع: أسعار الوحدات ومحصولها ورموز المجموعات مكتوبة هنا فقط،
 * والصفحة تأخذها منه حين تتّصل.
 *
 * طريقة التركيب:
 *   ١. أنشئ جدول Google جديدًا (sheets.new).
 *   ٢. من القائمة: الإضافات (Extensions) ← Apps Script.
 *   ٣. احذف ما في المحرّر، والصق هذا الملف كله، ثم ضع كلمة سر المعلّم ومعرّف جدولك في خصائص السكربت (انظر أدناه).
 *   ٤. احفظ، ثم: نشر (Deploy) ← نشر جديد (New deployment) ← النوع: تطبيق ويب (Web app).
 *        - التنفيذ بصفتي (Execute as: Me)
 *        - من يمكنه الوصول: أي شخص (Who has access: Anyone)
 *   ٥. وافق على الأذونات، وانسخ رابط تطبيق الويب (ينتهي بـ /exec) وضعه في syncUrl في app.html.
 *
 * عند تعديل السكربت لاحقًا: نشر ← إدارة عمليات النشر ← تعديل ← إصدار جديد، حتى يبقى الرابط نفسه.
 */

// كلمة سر المعلّم ومعرّف الجدول تُحفظان مرة واحدة في «خصائص السكربت» لا في هذا الملف:
//   ⚙️ إعدادات المشروع (Project Settings) ← خصائص السكربت (Script Properties) ← أضف:
//     TEACHER_PIN     = كلمة سر المعلّم (٨ أحرف على الأقل)
//     CLASS_SHEET_ID  = معرّف جدول «تقييم الفصل» (الجزء بين /d/ و /edit في رابطه)
// بهذا لا تُكتبان في أي ملف، ولا يلزم إعادتهما عند لصق نسخة جديدة من السكربت.
// (القيمتان أدناه احتياط فقط إن لم توجد الخصائص؛ اتركهما كما هما.)
const TEACHER_PIN = "اكتب-كلمة-السر-هنا";
// بعد ١٠ محاولات خاطئة بكلمة السر يُقفل الدخول بكلمة السر ١٥ دقيقة. من دخل قبل ذلك لا يتأثّر (يستعمل «تذكرة» الدخول).
const MAX_FAILS = 10, LOCK_SECONDS = 900;
// مدة تذكرة الدخول بعد كلمة السر الصحيحة (بالساعات)
const TOKEN_HOURS = 12;

// رموز دخول ورشة البناء لكل مجموعة. لا تُكتب في صفحة الطلاب أبدًا: السكربت يتحقّق منها.
const GROUP_CODES = { g1: "رمز-الشهاب", g2: "رمز-المجرّة", g3: "رمز-النيزك", g4: "رمز-السديم" };   // النسخة العامّة: الرموز الحقيقية في نسخة السكربت داخل Google فقط
// بعد هذا العدد من الرموز الخاطئة لمجموعة واحدة في ١٠ دقائق، تنتظر المجموعة قليلًا
const MAX_CODE_FAILS = 25;

// وحدات القاعدة بترتيب البناء، وأسعارها، ومحصول كل وحدة في درس حصاد كامل. (مضبوطة بـ sim.py)
// غاية اللعبة: صاروخ يعود بالمجموعة إلى الأرض. كل الوحدات قبله تهيئة له، وآخرها الصاروخ نفسه، ثم يُملأ بالوقود.
// radar يفتح «كاسر النيزك»، وfuel (مصنع الوقود) يحوّل الجليد وقودًا للصاروخ.
const ORDER = ["pad", "solar", "tank", "radar", "antenna", "lab", "fuel", "tower", "body", "rocket"];
const COSTS = { pad: 13, solar: 16, tank: 19, radar: 21, antenna: 24, lab: 27, fuel: 29, tower: 34, body: 43, rocket: 54 };
const YIELDS = { pad: 2, solar: 3, tank: 3, radar: 4, antenna: 4, lab: 5, fuel: 5, tower: 6, body: 7, rocket: 8 };
// بيانات قديمة (قبل الصاروخ): الوحدة في المكان نفسه بالاسم الجديد. السعر والمحصول والوصفة بحسب المكان فلا يتغيّر شيء.
const LEGACY = { dome: "radar", scope: "fuel", sat: "body", beacon: "rocket" };
const legacy_ = (o, list) => o && o.v === 2 ? list : list.map(x => LEGACY[x] || x);
const FUEL_NEED = 10, FUEL_PER_ICE = 2;   // الصاروخ يحتاج ١٠ وقود، والجليد الواحد يعطي ٢ (تحليل الماء: هيدروجين وأكسجين)
const EMBLEMS = ["star", "comet", "galaxy", "diamond", "crescent", "ringed", "bolt"];
const NAME_MAX = 24, N_ACT = 5;

// ===== المواد (الخيار «ب» المعتمد): القاعدة تُبنى بمواد، والكريستالات عملة. قيمة كل وصفة = سعر الوحدة =====
const MATS = ["rock", "iron", "ice", "oliv"];                 // صخر، حديد-نيكل، جليد، أوليفين
const MAT_VAL = { rock: 1, iron: 2, ice: 3, oliv: 4 };       // ثمن القطعة الناقصة بالكريستال عند البناء
// «تكلفة التركيب» (٢ ديسمبر): كل وحدة = مواد (نصف الوصفة القديمة تقريبًا) + تركيب بالكريستالات من الخزنة.
// المواد + التركيب = ثمن الوحدة نفسه (COSTS)، فمن لا يحفر يدفع الثمن نفسه، ومن يحفر يوفّر المواد وحدها.
const RECIPES = {
  pad: { rock: 4, iron: 2 }, solar: { rock: 5, iron: 2 }, tank: { rock: 2, iron: 2, ice: 2 }, radar: { rock: 5, iron: 3 },
  antenna: { rock: 2, iron: 5 }, lab: { rock: 5, iron: 3, ice: 1 }, fuel: { rock: 6, iron: 3, ice: 1 },
  tower: { rock: 3, iron: 3, ice: 2, oliv: 1 }, body: { rock: 3, iron: 8, ice: 1 }, rocket: { rock: 4, iron: 5, ice: 4, oliv: 1 }
};
const FEES = {};   // التركيب = الثمن − قيمة الوصفة: ٥، ٧، ٧، ١٠، ١٢، ١٣، ١٤، ١٥، ٢١، ٢٤ (المجموع ١٢٨)
Object.keys(RECIPES).forEach(u => { FEES[u] = COSTS[u] - MATS.reduce((s, k) => s + (RECIPES[u][k] || 0) * MAT_VAL[k], 0); });
// الأوليفين لا يُشترى إلا إذا فعّل المعلّم «سفينة الإمداد الأخيرة» (الكوكب ٥)

// ===== «كاسر النيزك» (الكواكب ٢–٥). الأرقام مضبوطة بـ sim-b.py =====
// لكل كوكب: طبقات النيزك، والشحنات المجانية، وما تُسقطه كل طبقة من مواد. ready: مبرمجة ويمكن تشغيلها.
const METEORS = {
  1: { ready: true, free: 35, kind: "حجري", layers: [
        { id: "crust", how: "tap", hp: 90, loot: { rock: 4 }, fact: "النيازك الحجرية أكثر النيازك شيوعًا: نحو ٩٤ من كل ١٠٠ نيزك رآه الناس يسقط." },
        { id: "core", how: "core", hits: 3, loot: { oliv: 1 }, fact: "الشهاب هو الضوء الذي نراه في السماء، والنيزك هو الجسم نفسه. وفي بعض النيازك حبيبات خضراء من معدن الأوليفين." }] },
  2: { ready: false, free: 75, kind: "حديدي", layers: [
        { id: "crust", how: "tap", hp: 90, loot: { rock: 2 } }, { id: "iron", how: "cannon", hp: 90, loot: { iron: 1 } }, { id: "core", how: "core", hits: 3, loot: { iron: 2 } }] },
  3: { ready: false, free: 100, kind: "حجري حديدي", layers: [
        { id: "crust", how: "tap", hp: 90, loot: { rock: 1 } }, { id: "iron", how: "cannon", hp: 90, loot: { iron: 1 } },
        { id: "mixed", how: "mirror", hp: 80, loot: { oliv: 1 } }, { id: "core", how: "core", hits: 3, loot: { iron: 1 } }] },
  4: { ready: false, free: 100, kind: "النيزك الكبير", layers: [
        { id: "crust", how: "tap", hp: 90, loot: { rock: 1 } }, { id: "iron", how: "cannon", hp: 90, loot: { iron: 1 } },
        { id: "mixed", how: "mirror", hp: 80, loot: { oliv: 1 } }, { id: "core", how: "core", hits: 3, loot: { iron: 1 } }] }
};
const CH_PER_CRYS = 5, CH_PER_CRYS_MERCHANT = 6;   // كريستالة = ٥ شحنات (٦ مع «التاجر»)
const TANK = 20, TANK_BATTERY = 30;                 // لا يُشترى فوق سعة الخزّان (المجاني قد يزيد عليها)
const CORE_COST = 20, CORE_HP_PER_HIT = 30;          // الضربة الجماعية، وقيمتها في عتبات الترقيات
const CALM_CH = 10, STAR_CH = 10, DISC_CH = 5, DISC_MAX = 3, STAR_WINDOW = 25000;
const LOAN = 15;                                     // «قرض الكوكب» لمن خزنته أقل من ١٥
const UPGRADES = ["hammer", "probe", "battery", "merchant"], UPG_EVERY = 25, UPG_MAX = 4;
const MAX_TAP_RATE = 8;
// سلاح المجموعة (يبقى معها من نيزك إلى نيزك): المستوى ١ لا يكسر اللبّ، و٢ يكسره بصعوبة، و٣ أسهل.
// يُطوَّر بمواد من المخزن (تُشترى من المتجر أو تأتي من النيزك)
const WEAPONS = {
  1: { name: "مدفع الشرارة", coreHits: 0, coreCost: 0, crack: 3 },
  2: { name: "مدفع البلازما", coreHits: 3, coreCost: 20, crack: 3, cost: { rock: 4, iron: 6 } },
  3: { name: "مدفع النجم", coreHits: 2, coreCost: 15, crack: 4, cost: { iron: 10, ice: 4 } }
};                              // أقصى عدد نقرات معقول في الثانية (حماية من الغش)

// جدول «تقييم الفصل»: منه تأخذ اللعبة أسماء الطلاب ومجموعاتهم، وفيه تكتب درجاتهم.
const CLASS_SHEET_ID = "ضع-معرّف-جدول-تقييم-الفصل-هنا";   // احتياط فقط: الأفضل في خصائص السكربت
function prop_(name, fallback) {
  const v = PropertiesService.getScriptProperties().getProperty(name);
  return v && String(v).trim() ? String(v).trim() : fallback;
}
function teacherPin_() { return prop_("TEACHER_PIN", TEACHER_PIN); }
function classSheetId_() { return prop_("CLASS_SHEET_ID", CLASS_SHEET_ID); }
const CLASS_TAB = "Sheet1";
const FIRST_ROW = 3;      // أوّل صف فيه اسم طالب
const NAME_COL = 8;       // H: اسم الطالب
const GROUP_COL = 7;      // G: اسم مجموعته (الشهاب، المجرّة، النيزك، السديم)
// الدرجات تُكتب في الأعمدة B إلى F بجانب الاسم:
// F الحضور، E الانضباط، D نتائج المجموعة، C المجموع، B الترتيب
const GROUP_IDS = { "الشهاب": "g1", "المجرة": "g2", "المجرّة": "g2", "النيزك": "g3", "السديم": "g4" };
const GIDS = Object.keys(GROUP_CODES);

/* ---------------- الطلبات ---------------- */

// الجميع (الطلاب): الملخّص العام وقواعد المجموعات وحالة الحصاد والأسعار (بلا أسماء ولا درجات ولا رموز)
function doGet(e) {
  RC = null; MWHO = null;
  if (e && e.parameter && e.parameter.quiz) return out_(qzReply_(null));   // المسابقة: طلب خفيف كل ثانيتين
  return out_(publicData_());
}

// who: null للطلاب (بلا تفاصيل نيازك المجموعات)، أو رقم مجموعة (نيزكها وحده)، أو "all" للمعلّم
function publicData_(who) {
  const bases = {};
  GIDS.forEach(g => { bases[g] = base_(g); });
  const ms = meteorStore_(), eco = {};
  GIDS.forEach(g => { eco[g] = eco_(g, ms); });
  return { ok: true, public: read_("public") || null, bases: bases, harvest: publicHarvest_(),
    prices: COSTS, yields: YIELDS, order: ORDER, recipes: RECIPES, matVal: MAT_VAL, eco: eco,
    meteor: publicMeteor_(ms, who || null), ship: !!(read_("ship") || {}).on, sfx: !!(read_("sfx") || {}).on, launches: launches_(), route: routeOpen_(), fees: FEES, dig: publicDig_(), fuelNeed: FUEL_NEED, fuelPerIce: FUEL_PER_ICE, quiz: publicQuiz_(who === "all" ? "all" : null), freeze: freeze_(), lesson: publicLesson_(), log: who === "all" ? publicLog_() : undefined, now: Date.now() };
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: "json" }); }
  if (!d || typeof d !== "object") return out_({ ok: false, error: "json" });
  const lock = LockService.getScriptLock();
  try { lock.waitLock(15000); } catch (x) { return out_({ ok: false, error: "busy" }); }
  RC = null; MWHO = null;
  try {
    return out_(handle_(d));
  } finally {
    lock.releaseLock();
  }
}

// م٨: أفعال الطلاب التي تُرفض وقت «إيقاف كل الأجهزة» (الدخول وقراءة الحال تبقى)
const FREEZE_BLOCK = ["build", "style", "shop", "sell", "makeFuel", "launch", "mhit", "mfail", "mbuy", "mupg", "mstar", "mweapon", "mmission", "dhit", "dpick", "drefine", "dtun", "dcap", "qans", "qdrop"];

function handle_(d) {
  const type = String(d.type || "");
  if (FREEZE_BLOCK.indexOf(type) >= 0 && freeze_().on && !(d.token && checkToken_(d.token))) return { ok: false, error: "freeze", freeze: freeze_() };

  /* ---- المعلّم: الدخول بكلمة السر (في جسم الطلب، لا في الرابط) ---- */
  if (type === "login") return login_(d.pass);

  /* ---- الطلاب: ورشة البناء ---- */
  if (type === "unlock" || type === "build" || type === "style" || type === "shop" || type === "sell" || type === "makeFuel" || type === "launch") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const teacher = !!d.token && checkToken_(d.token);
    if (!teacher) {
      const c = codeCheck_(g, d.code);
      if (c !== "ok") return { ok: false, error: c };
    }
    if (type === "unlock") return { ok: true, base: base_(g) };
    if (type === "build") return build_(g, d);
    if (type === "shop") return shop_(g, d);
    if (type === "sell") return sell_(g, d);
    if (type === "makeFuel") return makeFuel_(g, d);
    if (type === "launch") return launch_(g);
    return style_(g, d);
  }
  if (type === "base") return { ok: false, error: "old" };

  /* ---- الطلاب: «كاسر النيزك» (برمز المجموعة، أو بتذكرة المعلّم) ---- */
  if (type === "mjoin" || type === "mhit" || type === "mfail" || type === "mbuy" || type === "mupg" || type === "mstar" || type === "mweapon" || type === "mmission") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const teacher = !!d.token && checkToken_(d.token);
    if (!teacher) {
      const c = codeCheck_(g, d.code);
      if (c !== "ok") return { ok: false, error: c };
    }
    return meteorPlay_(type, g, d);
  }

  /* ---- الطلاب: «الحفريات» (برمز المجموعة، أو بتذكرة المعلّم) ---- */
  if (type === "djoin" || type === "dhit" || type === "dpick" || type === "drefine" || type === "dtun" || type === "dcap") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const teacher = !!d.token && checkToken_(d.token);
    if (!teacher) {
      const c = codeCheck_(g, d.code);
      if (c !== "ok") return { ok: false, error: c };
    }
    return digPlay_(type, g, d);
  }

  /* ---- الطلاب: مسابقة الكوكب (برمز المجموعة، أو بتذكرة المعلّم) ---- */
  if (type === "qtick") return quizTick_();   // أي جهاز: يُكمل دورًا انتهى وقته في «أربعة في صفّ» (لا يغيّر غير ذلك)
  if (type === "qjoin" || type === "qans" || type === "qdrop") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const teacher = !!d.token && checkToken_(d.token);
    if (!teacher) {
      const c = codeCheck_(g, d.code);
      if (c !== "ok") return { ok: false, error: c };
    }
    return quizPlay_(type, g, d);
  }   // نسخة قديمة من صفحة الطالب كانت ترسل القائمة كلها

  /* ---- كل ما بعد هذا للمعلّم فقط، بالتذكرة ---- */
  if (!checkToken_(d.token)) return { ok: false, error: "token" };

  if (type === "logout") { PropertiesService.getScriptProperties().deleteProperty("tok_" + d.token); return { ok: true }; }

  if (type === "load") {
    let roster = null, rosterError = "";
    try { roster = roster_(); } catch (x) { rosterError = String(x && x.message || x).slice(0, 200); }
    const st = grades_();
    const res = Object.assign(publicData_("all"), { roster: roster, rosterError: rosterError, codes: GROUP_CODES,
      rev: st.rev, epoch: st.epoch, changes: since_(st, 0), raw: raw_() });
    if (!Object.keys(st.m).length) res.legacy = read_("grades");   // درجات محفوظة بالطريقة القديمة، تنقلها اللوحة مرة واحدة
    return res;
  }

  if (type === "poll") {
    const st = grades_();
    const since = st.epoch === d.epoch ? Number(d.since) || 0 : 0;
    return Object.assign(publicData_("all"), { rev: st.rev, epoch: st.epoch, full: since === 0, changes: since_(st, since), raw: raw_() });
  }

  if (type === "save") {
    const st = grades_();
    let applied = 0;
    if (Array.isArray(d.changes) && d.changes.length) {
      st.rev++;
      d.changes.slice(0, 2000).forEach(c => { if (merge_(st, c)) applied++; });
      write_("grades2", st);
    }
    if (d.public && typeof d.public === "object") write_("public", cleanPublic_(d.public));
    let reportOk = null;
    if (Array.isArray(d.report)) { try { writeReport_(d.report); reportOk = true; } catch (x) { reportOk = false; } }
    const since = st.epoch === d.epoch ? Number(d.since) || 0 : 0;
    return { ok: true, applied: applied, rev: st.rev, epoch: st.epoch, full: since === 0, changes: since_(st, since), reportOk: reportOk, now: Date.now() };
  }

  if (type === "freeze") { setFreeze_(!!d.on, d.kind, d.place); return Object.assign(publicData_("all"), { ok: true }); }
  if (type === "lesson") return lessonOp_(d);
  if (type === "undo") return undo_(d);
  if (type === "harvest") {   // ق٢٥: إيقاف حصاد مجموعة واستئنافه يُسجَّلان ليُتراجع عنهما
    const op = String(d.op || ""), g = String(d.group || ""), before = harvestStore_().live;
    const r = harvestOp_(d);
    if (r.ok && (op === "pause" || op === "resume") && GROUP_CODES[g] && before) {
      const list = (before.paused || {})[g] || [], after = ((harvestStore_().live || {}).paused || {})[g] || [];
      if (JSON.stringify(list) !== JSON.stringify(after)) addLog_((op === "pause" ? "أُوقف حصاد " : "استؤنف حصاد ") + gName_(g), { k: "hv", g: g, start: before.start, list: list, after: after });
    }
    return r;
  }
  if (type === "meteor") {
    const op = String(d.op || ""), g = String(d.group || ""), ms0 = meteorStore_();
    const r = meteorOp_(d);
    if (r.ok && op === "pause" && ms0.phase === "run") addLog_("أوقف سباق النيزك", { k: "meteor", phase: "run" });
    if (r.ok && op === "resume" && ms0.phase === "pause") addLog_("استؤنف سباق النيزك", { k: "meteor", phase: "pause" });
    if (r.ok && op === "disc") addLog_("شحنة انضباط لمجموعة " + gName_(g), { k: "disc", g: g });
    if (r.ok && op === "loan") addLog_("قرض الكوكب لمجموعة " + gName_(g), { k: "loan", g: g });
    if (r.ok && (op === "disc" || op === "loan" || op === "pause" || op === "resume")) r.log = publicLog_();
    return r;
  }
  if (type === "quiz") return quizOp_(d);
  if (type === "dig") {   // المعلّم: افتح الحفريات أو أغلقها
    const D = digStore_(), wasOpen = D.open;
    if (d.op === "open") { if (!D.open) D.sess++; D.open = true; } else if (d.op === "close") D.open = false;   // م٦ (أ): كل «افتح» حصة جديدة
    else if (d.op === "reset") { const g = String(d.group || ""); if (!GROUP_CODES[g]) return { ok: false, error: "group" }; digReset_(g); return Object.assign(publicData_("all"), { ok: true }); }
    else if (d.op === "pickreset") {   // المعلّم: يعيد معول مجموعة إلى «معول الصخر»، وتعود مواد الترقيات إلى مخزنها
      const g = String(d.group || ""); if (!GROUP_CODES[g]) return { ok: false, error: "group" };
      const G = D.g[g], was = { pick: G.pick, used: Object.assign({}, G.used) };
      G.pick = 1; ["rock", "iron", "ice"].forEach(k => { G.used[k] = 0; });
      write_("dig", D);
      if (was.pick > 1) addLog_("إعادة معول " + gName_(g), { k: "pick", g: g, pick: was.pick, used: was.used });
      return Object.assign(publicData_("all"), { ok: true });
    }
    else return { ok: false, error: "op" };
    write_("dig", D);
    if (D.open !== wasOpen) addLog_(D.open ? "فُتحت الحفريات" : "أُغلقت الحفريات", { k: "dig", open: wasOpen });
    return Object.assign(publicData_("all"), { ok: true });
  }
  if (type === "ship") { const was = !!(read_("ship") || {}).on; write_("ship", { on: !!d.on }); if (was !== !!d.on) addLog_(d.on ? "فُعّلت سفينة الإمداد" : "أُوقفت سفينة الإمداد", { k: "ship", on: was }); return Object.assign(publicData_("all"), { ok: true }); }
  if (type === "sfx") { write_("sfx", { on: !!d.on }); return Object.assign(publicData_("all"), { ok: true }); }
  if (type === "crysAdj") {   // المعلّم: منحة كريستالات للتجربة (موجبة أو سالبة)، تُحفظ وحدها في «bonus»
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const B = read_("bonus") || {}, n = Math.round(Number(d.n) || 0);
    const was = Number(B[g]) || 0;
    B[g] = Math.max(-999, Math.min(999, was + n));
    write_("bonus", B);
    if (B[g] !== was) addLog_((n > 0 ? "منحة +" : "سحب ") + (B[g] - was) + " كريستالة: " + gName_(g), { k: "crys", g: g, n: B[g] - was });
    return Object.assign(publicData_("all"), { ok: true });
  }
  if (type === "unlaunch") {   // المعلّم (للتجربة): يُلغى انطلاق مجموعة ويعود وقودها، فتنطلق مرة أخرى
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const L = read_("launch") || {};
    if (!L[g]) return { ok: false, error: "none" };
    const wasL = L[g];
    delete L[g];
    write_("launch", L);
    const m = matStore_(g), wasF = m.fuelUsed || 0;
    m.fuelUsed = Math.max(0, wasF - FUEL_NEED);
    write_("mat:" + g, m);
    addLog_("أُلغي انطلاق " + gName_(g), { k: "unlaunch", g: g, launch: wasL, fuelUsed: wasF });
    return Object.assign(publicData_("all"), { ok: true });
  }
  if (type === "baseRefund") {   // المعلّم: تُزال كل الوحدات، وتعود كل كريستالات المتجر والورشة والوقود. مواد النيزك وتصحيح المعلّم والسلاح تبقى
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const b = base_(g), m = matStore_(g), wasB = b.built.slice(), L = read_("launch") || {}, wasL = L[g] || null;
    b.built = [];
    write_("base:" + g, b);
    write_("mat:" + g, { v: 2, adj: m.adj });
    if (L[g]) { delete L[g]; write_("launch", L); }
    if (wasB.length) addLog_("استرداد وحدات " + gName_(g), { k: "refund", g: g, built: wasB, mat: m, launch: wasL, after: JSON.stringify(matStore_(g)) });
    return Object.assign(publicData_("all"), { ok: true });
  }
  if (type === "matAdj") {   // «تصحيح المخزن»: يضيف أو ينقص مواد مجموعة
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const m = matStore_(g);
    const delta = {};
    MATS.forEach(k => { const v = Math.round(Number((d.adj || {})[k]) || 0); if (v) { const was = m.adj[k] || 0; m.adj[k] = Math.max(-200, Math.min(200, was + v)); delta[k] = m.adj[k] - was; } });
    write_("mat:" + g, m);
    if (Object.keys(delta).length) addLog_("تصحيح مخزن " + gName_(g), { k: "mat", g: g, adj: delta });
    return Object.assign(publicData_("all"), { ok: true });
  }

  if (type === "baseSet") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const b = base_(g), was = { built: b.built.slice(), name: b.name, emblem: b.emblem };
    if (Array.isArray(d.built)) b.built = legacy_({ v: d.v }, d.built).filter((x, i, a) => COSTS[x] != null && a.indexOf(x) === i);
    if (d.resetStyle) { b.name = ""; b.emblem = ""; }
    write_("base:" + g, b);
    addLog_((d.resetStyle ? "إعادة اسم وشعار " : "تعديل وحدات ") + gName_(g), { k: "base", g: g, was: was, after: JSON.stringify([b.built, b.name, b.emblem]) });
    return { ok: true, base: b };
  }

  if (type === "reset") {   // مسح كل شيء: الدرجات والقواعد والحصاد
    const st = grades_();
    write_("grades2", { rev: st.rev + 1, epoch: newId_().slice(0, 8), m: {} });
    GIDS.forEach(g => write_("base:" + g, { v: 2, built: [], name: "", emblem: "" }));
    write_("launch", {});
    write_("bonus", {});
    write_("harvest", { live: null, done: {}, calm: {}, lit: {} });
    GIDS.forEach(g => write_("mat:" + g, { adj: {}, used: {}, paid: {} }));
    write_("meteor", { cur: null, acts: {} });
    write_("ship", { on: false });
    write_("dig", { open: false, g: {} });
    write_("freeze", { on: false });
    write_("lesson", {});
    write_("log", []);
    const Q = quizStore_();   // المسابقة: تبقى الأسئلة، وتُمسح الإجابات والنتائج
    write_("quiz", { qs: Q.qs, secs: Q.secs, rate: Q.rate, act: Q.act, run: { phase: "off", i: -1, shown: [] }, joined: {}, ans: {}, marks: {}, applied: null, banks: Q.banks, kept: {} });
    const p = read_("public") || {};
    write_("public", cleanPublic_({ open: p.open, titles: [], earned: {} }));
    return { ok: true };
  }

  if (type === "restore") {   // استرجاع نسخة من ملف المعلّم
    const st = { rev: grades_().rev + 1, epoch: newId_().slice(0, 8), m: {} };
    (Array.isArray(d.changes) ? d.changes : []).slice(0, 5000).forEach(c => merge_(st, c));
    write_("grades2", st);
    if (d.bases && typeof d.bases === "object") GIDS.forEach(g => {
      const o = d.bases[g] || {};
      write_("base:" + g, { v: 2, built: legacy_(o, Array.isArray(o.built) ? o.built : []).filter((x, i, a) => COSTS[x] != null && a.indexOf(x) === i),
        name: cleanName_(o.name), emblem: EMBLEMS.indexOf(o.emblem) >= 0 ? o.emblem : "" });
    });
    if (d.harvestDone && typeof d.harvestDone === "object") {
      const done = cleanDone_(d.harvestDone);
      // نسخة قديمة بلا درع الهدوء: لا دروع
      write_("harvest", { live: null, done: done, calm: cleanCalm_(d.harvestCalm || {}, done), lit: cleanLit_(d.harvestLit || {}, done) });
    }
    if (d.public && typeof d.public === "object") write_("public", cleanPublic_(d.public));
    // نسخة قديمة بلا مواد ولا نيزك: يُمسحان (الوحدات المبنية تُحسب بثمنها كاملًا)
    GIDS.forEach(g => write_("mat:" + g, cleanMat_((d.mats || {})[g])));
    write_("meteor", cleanMeteorStore_(d.meteor));
    write_("ship", { on: !!(d.ship && d.ship.on) });
    write_("launch", d.launches && typeof d.launches === "object" ? d.launches : {});
    write_("bonus", d.bonus && typeof d.bonus === "object" ? d.bonus : {});
    if (d.quiz && typeof d.quiz === "object") write_("quiz", d.quiz);
    if (d.dig && typeof d.dig === "object") write_("dig", cleanDig_(d.dig));   // نسخة قديمة بلا حفريات: تبقى الحفريات كما هي
    return { ok: true, rev: st.rev, epoch: st.epoch };
  }

  return { ok: false, error: "type" };
}

// للمعلّم فقط: المخازن والنيزك كما هي في الجدول، للنسخة الاحتياطية
function raw_() {
  const mats = {};
  GIDS.forEach(g => { mats[g] = matStore_(g); });
  return { mats: mats, meteor: meteorStore_(), launches: read_("launch") || {}, bonus: read_("bonus") || {}, quiz: read_("quiz") || null, dig: digStore_() };
}

/* ---------------- مسابقة الكوكب الأول (أسئلة واختيارات، سباق بين المجموعات) ----------------
   المعلّم يكتب الأسئلة (اختيارات، أو صح وخطأ، أو مقالي)، ويفتح المسابقة فتدخلها المجموعات،
   ثم يعرض سؤالًا سؤالًا. كل سؤال له وقت (٣٠ ثانية في الأصل)، ويُغلق إذا أجابت كل المجموعات أو انتهى الوقت.
   النقاط مثل «كاهوت»: الإجابة الصحيحة = ١٠٠٠ × (١ − الوقت ÷ (٢ × وقت السؤال))، أي من ١٠٠٠ إلى ٥٠٠. الخطأ صفر.
   المقالي يصحّحه المعلّم بنفسه. وفي آخرها «اعتمد النتيجة»: نتيجة المجموعة في الكوكب (فاز/تعادل/خسر) + كريستالات. */
const QZ_MAX_Q = 40, QZ_TEXT = 240, QZ_OPT = 100, QZ_GRACE = 2000;
// أنواع المسابقة: العادي (نقاط فقط)، وسباق المدار، وأربعة في صفّ
const QZ_MODES = ["classic", "orbit", "four"];
/* ---- «أربعة في صفّ»: ٧ أعمدة × ٦. بعد كل سؤال، كل مجموعة أجابت صحيحًا تُسقط قرصًا في عمود تختاره، بترتيب السرعة.
   لكل دور ١٠ ثوانٍ، ثم يُسقط عنها تلقائيًّا. كل أربعة متتالية (أفقيًّا أو رأسيًّا أو مائلًا) صفّ.
   الترتيب: الصفوف، ثم الأقراص، ثم النقاط. والكريستالات من النقاط كما في العادي. ---- */
const C4_COLS = 7, C4_ROWS = 6, C4_TURN = 10000, C4_GAP = 3000;
function c4Clean_(c) {
  c = c && typeof c === "object" ? c : {};
  const b = []; for (let k = 0; k < C4_COLS; k++) b.push((Array.isArray(c.b) && Array.isArray(c.b[k]) ? c.b[k] : []).filter(g => GROUP_CODES[g]).slice(0, C4_ROWS));
  const t = {}; Object.keys(c.t && typeof c.t === "object" ? c.t : {}).forEach(i => { const x = c.t[i]; if (x && Array.isArray(x.order)) t[i] = { order: x.order.filter(g => GROUP_CODES[g]), k: Math.max(0, Math.round(Number(x.k) || 0)), at: Number(x.at) || 0 }; });
  return { b: b, t: t };
}
function c4Lines_(b, g) {
  let n = 0; const at = (c, r) => b[c] && b[c][r];
  for (let c = 0; c < C4_COLS; c++) for (let r = 0; r < C4_ROWS; r++) [[1, 0], [0, 1], [1, 1], [1, -1]].forEach(d => {
    for (let k = 0; k < 4; k++) if (at(c + d[0] * k, r + d[1] * k) !== g) return;
    n++;
  });
  return n;
}
const c4Free_ = b => b.map((c, k) => c.length < C4_ROWS ? k : -1).filter(k => k >= 0);
// الاختيار التلقائي: عمود يصنع صفًّا، وإلا الأقرب إلى الوسط
function c4Auto_(b, g) {
  const F = c4Free_(b), base = c4Lines_(b, g);
  for (let k = 0; k < F.length; k++) { b[F[k]].push(g); const w = c4Lines_(b, g) > base; b[F[k]].pop(); if (w) return F[k]; }
  return [3, 2, 4, 1, 5, 0, 6].filter(k => F.indexOf(k) >= 0)[0];
}
// ترتيب الأدوار في سؤال: الصحيحة بالأسرع (null حتى يُصحَّح المقالي)
function c4Order_(Q, i) {
  if (!Q.qs[i]) return null;
  const P = qzQuestionPts_(Q, i), gs = Object.keys(P);
  if (gs.some(g => P[g].ok === null)) return null;
  return gs.filter(g => P[g].ok).sort((a, b) => P[a].ms - P[b].ms || GIDS.indexOf(a) - GIDS.indexOf(b));
}
// الدور الحالي للسؤال الحالي (يُحسب إن لم يُحفظ بعد)
function c4Turn_(Q, now) {
  const R = Q.run;
  if (R.mode !== "four" || R.phase === "off" || R.i < 0 || !qzClosed_(Q, R.i, now)) return null;
  let t = Q.c4.t[R.i];
  if (!t) { const o = c4Order_(Q, R.i); if (!o) return null; t = { order: o, k: 0, at: (R.closedAt || R.until) + C4_GAP }; }
  return { i: R.i, order: t.order.slice(), k: t.k, at: t.at };
}
// تُسقط الأدوار التي انتهى وقتها (أو كل الباقي إن all)، وتحفظ الدور. يرجع true إن تغيّر شيء
function c4Advance_(Q, now, all) {
  if (!all && freeze_().on) return false;
  const t = c4Turn_(Q, now);
  if (!t) return false;
  let ch = !Q.c4.t[t.i];
  while (t.k < t.order.length && (all || now > t.at + C4_TURN)) {
    if (!c4Free_(Q.c4.b).length) { t.k = t.order.length; ch = true; break; }
    Q.c4.b[c4Auto_(Q.c4.b, t.order[t.k])].push(t.order[t.k]);
    t.k++; t.at = all ? now : t.at + C4_TURN; ch = true;
  }
  if (ch) Q.c4.t[t.i] = { order: t.order, k: t.k, at: t.at };
  return ch;
}
// مفتاح الترتيب: في «أربعة في صفّ» الصفوف ثم الأقراص ثم النقاط
function qzRankKey_(Q, tot) {
  if (Q.run.mode !== "four") return tot;
  const k = {}; GIDS.forEach(g => k[g] = c4Lines_(Q.c4.b, g) * 1e9 + Q.c4.b.reduce((a, c) => a + c.filter(x => x === g).length, 0) * 1e6 + tot[g]);
  return k;
}
function quizTick_() {
  const Q = quizStore_(), now = Date.now();
  if (c4Advance_(Q, now, false)) write_("quiz", Q);
  return qzReply_(null);
}
const QZ_KINDS = ["mc", "tf", "essay"], QZ_BANKS = 20;

function cleanQText_(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max); }
function cleanQs_(qs) {
  return (Array.isArray(qs) ? qs : []).slice(0, QZ_MAX_Q).map(x => {
    x = x || {};
    const k = QZ_KINDS.indexOf(x.k) >= 0 ? x.k : "mc", q = cleanQText_(x.q, QZ_TEXT);
    if (k === "mc") {
      const o = (Array.isArray(x.o) ? x.o : []).slice(0, 4).map(v => cleanQText_(v, QZ_OPT));
      if (o.length < 2 || o.some(v => !v)) return null;
      const a = Math.round(Number(x.a)); return q ? { k: k, q: q, o: o, a: a >= 0 && a < o.length ? a : 0 } : null;
    }
    if (k === "tf") return q ? { k: k, q: q, a: Number(x.a) === 1 ? 1 : 0 } : null;   // ٠ صح، ١ خطأ
    const m = cleanQText_(x.m, QZ_TEXT);   // ق٢٣: إجابة نموذجية للمقالي (للمعلّم وحده)
    return q ? (m ? { k: k, q: q, m: m } : { k: k, q: q }) : null;
  }).filter(Boolean);
}
function quizStore_() {
  const o = read_("quiz") || {};
  const r = o.run || {};
  return {
    qs: cleanQs_(o.qs), secs: Math.max(10, Math.min(120, Math.round(Number(o.secs) || 30))),
    rate: Math.max(50, Math.min(10000, Math.round(Number(o.rate) || 500))), act: Math.max(0, Math.min(N_ACT - 1, Math.round(Number(o.act) || 0))),
    mode: QZ_MODES.indexOf(o.mode) >= 0 ? o.mode : "orbit",
    run: { id: String(r.id || ""), phase: ["off", "lobby", "q", "end"].indexOf(r.phase) >= 0 ? r.phase : "off",
      i: isFinite(Number(r.i)) && r.i !== null ? Math.round(Number(r.i)) : -1, at: Number(r.at) || 0, until: Number(r.until) || 0, shown: Array.isArray(r.shown) ? r.shown.map(Number) : [],
      mode: QZ_MODES.indexOf(r.mode) >= 0 ? r.mode : (QZ_MODES.indexOf(o.mode) >= 0 ? o.mode : "orbit"), closedAt: Number(r.closedAt) || 0 },
    c4: c4Clean_(o.c4),
    joined: o.joined && typeof o.joined === "object" ? o.joined : {},
    ans: o.ans && typeof o.ans === "object" ? o.ans : {},
    marks: o.marks && typeof o.marks === "object" ? o.marks : {},
    applied: o.applied && typeof o.applied === "object" ? o.applied : null,
    banks: (() => { const b = {}; Object.keys(o.banks || {}).slice(0, QZ_BANKS).forEach(n => { const k = cleanQText_(n, 40); if (k) b[k] = cleanQs_(o.banks[n]); }); return b; })(),   // ق٢٤: بنوك الأسئلة
    kept: (() => { const k = {}; GIDS.forEach(g => { k[g] = Math.max(0, Math.round(Number((o.kept || {})[g]) || 0)); }); return k; })()   // كريستالات جولات سابقة معتمدة (١٠ ديسمبر، م٢)
  };
}
const qzJoined_ = Q => GIDS.filter(g => Q.joined[g]);
// السؤال الحالي يُغلق إذا انتهى وقته، أو أجابت كل المجموعات الداخلة
function qzClosed_(Q, i, now) {
  const R = Q.run, fz = read_("freeze");
  if (fz && fz.on && fz.at) now = Math.min(now, fz.at);   // م٨: الوقت واقف ما دام الإيقاف الشامل
  if (R.phase !== "q" || i !== R.i) return true;
  if (now > R.until) return true;
  const j = qzJoined_(Q), A = Q.ans[i] || {};
  return j.length > 0 && j.every(g => A[g]);
}
// نقاط كل مجموعة في سؤال: { g: { ok: true|false|null, pts, ms } } (null: مقالي لم يُصحَّح بعد)
function qzQuestionPts_(Q, i) {
  const q = Q.qs[i], A = Q.ans[i] || {}, M = Q.marks[i] || {}, T = Q.secs * 1000, out = {};
  if (!q) return out;
  GIDS.forEach(g => {
    const x = A[g];
    if (!x) return;
    let ok;
    if (q.k === "essay") ok = M[g] === true ? true : M[g] === false ? false : null;
    else ok = Number(x.a) === q.a;
    const ms = Math.max(0, Math.min(T, Number(x.t) || 0));
    out[g] = { ok: ok, ms: ms, pts: ok ? Math.round(1000 * (1 - ms / (2 * T))) : 0 };
  });
  return out;
}
function qzTotals_(Q, now) {
  const tot = {}; GIDS.forEach(g => tot[g] = 0);
  Q.run.shown.forEach(i => { if (!qzClosed_(Q, i, now)) return; const P = qzQuestionPts_(Q, i); Object.keys(P).forEach(g => tot[g] += P[g].pts); });
  return tot;
}
// نتيجة المجموعة: النصف الأعلى فاز (٣)، والأدنى خسر (١)، ومن تعادل على الحدّ تعادل (٢). لمن دخل المسابقة فقط
function qzResults_(Q, tot) {
  // م١٥ (١٠ ديسمبر، قرار صاحب المشروع): فائز واحد: الأول «فاز» والبقية «خسر»، إلا إن تعادل أكثر من مجموعة على المركز الأول فكلها «تعادل»
  const j = qzJoined_(Q), res = {};
  if (!j.length) return res;
  const top = Math.max(...j.map(g => tot[g])), firsts = j.filter(g => tot[g] === top);
  j.forEach(g => { res[g] = tot[g] !== top ? "x" : firsts.length > 1 ? "d" : "w"; });
  return res;
}
function publicQuiz_(who) {
  const Q = quizStore_(), R = Q.run, now = Date.now(), all = who === "all";
  const o = { phase: R.phase, n: Q.qs.length, secs: Q.secs, rate: Q.rate, act: Q.act, id: R.id, i: R.i, at: R.at, until: R.until,
    shown: R.shown, joined: qzJoined_(Q), totals: qzTotals_(Q, now), applied: Q.applied, mode: R.phase === "off" ? Q.mode : R.mode, setMode: Q.mode };
  if (o.mode === "four") {
    const L = {}, D = {}; GIDS.forEach(g => { L[g] = c4Lines_(Q.c4.b, g); D[g] = Q.c4.b.reduce((a, c) => a + c.filter(x => x === g).length, 0); });
    const t = c4Turn_(Q, now);
    o.c4 = { b: Q.c4.b, lines: L, discs: D, turn: t ? { i: t.i, order: t.order, k: t.k, ends: t.at + C4_TURN, starts: t.at } : null, turnMs: C4_TURN };
  }
  if (R.phase === "q" || R.phase === "end") {
    const i = R.i, q = Q.qs[i];
    if (q) {
      const closed = qzClosed_(Q, i, now), A = Q.ans[i] || {};
      o.q = { i: i, k: q.k, q: q.q, o: q.k === "mc" ? q.o : null, closed: closed, answered: GIDS.filter(g => A[g]) };
      if (closed) { o.q.a = q.k === "essay" ? null : q.a; o.q.pts = qzQuestionPts_(Q, i); }
    }
  }
  if (all) { o.qs = Q.qs; o.ans = Q.ans; o.marks = Q.marks; o.results = qzResults_(Q, qzRankKey_(Q, o.totals)); o.kept = Q.kept; o.banks = Object.keys(Q.banks).map(n => ({ name: n, n: Q.banks[n].length })); }
  return o;
}
function qzReply_(who) { return { ok: true, quiz: publicQuiz_(who), freeze: freeze_(), now: Date.now() }; }

// الطلاب: دخول المسابقة، والإجابة
function quizPlay_(type, g, d) {
  const Q = quizStore_(), R = Q.run, now = Date.now();
  if (type === "qjoin") {
    if (R.phase === "off") return { ok: false, error: "closed", quiz: publicQuiz_(null), now: now };
    if (!Q.joined[g]) { Q.joined[g] = now; write_("quiz", Q); }
    return qzReply_(null);
  }
  if (type === "qdrop") {   // «أربعة في صفّ»: المجموعة صاحبة الدور تُسقط قرصها
    const i = Math.round(Number(d.i)), col = Math.round(Number(d.col));
    c4Advance_(Q, now, false);
    const t = c4Turn_(Q, now);
    const fail = e => { write_("quiz", Q); return Object.assign(qzReply_(null), { ok: false, error: e }); };
    if (!t || t.i !== i || t.k >= t.order.length || t.order[t.k] !== g) return fail("turn");
    if (now < t.at - 500) return fail("wait");
    if (!(col >= 0 && col < C4_COLS) || Q.c4.b[col].length >= C4_ROWS) return fail("full");
    Q.c4.b[col].push(g);
    Q.c4.t[i] = { order: t.order, k: t.k + 1, at: now };
    write_("quiz", Q);
    return qzReply_(null);
  }
  // qans
  const i = Math.round(Number(d.i));
  if (R.phase !== "q" || i !== R.i) return Object.assign(qzReply_(null), { ok: false, error: "late" });
  if (now > R.until + QZ_GRACE) return Object.assign(qzReply_(null), { ok: false, error: "late" });
  Q.ans[i] = Q.ans[i] || {};
  if (Q.ans[i][g]) return Object.assign(qzReply_(null), { ok: false, error: "done" });
  const q = Q.qs[i];
  let a;
  if (q.k === "essay") { a = cleanQText_(d.a, 300); if (!a) return { ok: false, error: "empty" }; }
  else { a = Math.round(Number(d.a)); const n = q.k === "tf" ? 2 : q.o.length; if (!(a >= 0 && a < n)) return { ok: false, error: "bad" }; }
  // الوقت: وقت الجهاز (بساعة السكربت) إن كان قريبًا من وقت الوصول، حتى لا يظلم انتظارُ الطابور مجموعةً
  const srv = now - R.at, cl = Number(d.ms);
  const t = isFinite(cl) && cl >= 0 && cl <= srv && cl >= srv - 4000 ? cl : srv;
  Q.ans[i][g] = { a: a, t: Math.round(Math.min(t, Q.secs * 1000)) };
  if (!Q.joined[g]) Q.joined[g] = now;
  if (qzClosed_(Q, i, now) && !Q.run.closedAt) Q.run.closedAt = now;   // أجاب الكل: يبدأ وقت الأدوار من الآن
  write_("quiz", Q);
  return qzReply_(null);
}

// المعلّم
function quizOp_(d) {
  const Q = quizStore_(), R = Q.run, now = Date.now(), op = String(d.op || "");
  const save = () => { write_("quiz", Q); return Object.assign(publicData_("all"), { ok: true }); };
  if (op === "save") {
    if (R.phase === "q" && !qzClosed_(Q, R.i, now)) return { ok: false, error: "running" };
    const qs = cleanQs_(d.qs);
    if (R.phase !== "off" && R.shown.length && qs.length < Q.qs.length) return { ok: false, error: "running" };
    Q.qs = qs;
    if (d.secs != null) Q.secs = Math.max(10, Math.min(120, Math.round(Number(d.secs) || 30)));
    if (d.rate != null) Q.rate = Math.max(50, Math.min(10000, Math.round(Number(d.rate) || 500)));
    if (d.mode != null && QZ_MODES.indexOf(d.mode) >= 0) Q.mode = d.mode;
    return save();
  }
  if (op === "bank") {   // ق٢٤: بنوك الأسئلة (حفظ الأسئلة الحالية باسم، أو تحميل بنك مكانها، أو حذفه)
    const name = cleanQText_(d.name, 40), act = String(d.act || "");
    if (!name) return { ok: false, error: "bad" };
    if (act === "save") { if (!Q.banks[name] && Object.keys(Q.banks).length >= QZ_BANKS) return { ok: false, error: "banks" }; Q.banks[name] = Q.qs.slice(); return save(); }
    if (act === "load") { if (!Q.banks[name] || (R.phase !== "off" && R.phase !== "end")) return { ok: false, error: "bad" }; Q.qs = Q.banks[name].slice(); return save(); }
    if (act === "del") { delete Q.banks[name]; return save(); }
    return { ok: false, error: "bad" };
  }
  if ((op === "open" || op === "show" || op === "stop" || op === "end") && freeze_().on) return { ok: false, error: "freeze" };
  if (op === "open") {   // مسابقة جديدة: تُمسح الإجابات السابقة، وتبقى الأسئلة
    if (!Q.qs.length) return { ok: false, error: "empty" };
    if (d.mode != null && QZ_MODES.indexOf(d.mode) >= 0) Q.mode = d.mode;
    Q.run = { id: newId_().slice(0, 8), phase: "lobby", i: -1, at: 0, until: 0, shown: [], mode: Q.mode, closedAt: 0 };
    // م٢ (١٠ ديسمبر): كريستالات الجولة المعتمدة قبلها لا تُمحى، بل تُحفظ في «kept»
    if (Q.applied && Q.applied.crys) GIDS.forEach(g => { Q.kept[g] += Math.max(0, Math.round(Number(Q.applied.crys[g]) || 0)); });
    Q.joined = {}; Q.ans = {}; Q.marks = {}; Q.applied = null; Q.c4 = c4Clean_(null);
    return save();
  }
  if (op === "show") {
    const i = Math.round(Number(d.i));
    if (R.phase === "off" || !Q.qs[i]) return { ok: false, error: "bad" };
    if (R.phase === "q" && !qzClosed_(Q, R.i, now)) return { ok: false, error: "running" };
    c4Advance_(Q, now, true);   // أدوار السؤال السابق الباقية تُسقط تلقائيًّا
    Q.run.phase = "q"; Q.run.i = i; Q.run.at = now; Q.run.until = now + Q.secs * 1000; Q.run.closedAt = 0;
    Q.ans[i] = {}; delete Q.marks[i];   // إعادة سؤال عُرض قبلُ تمسح إجاباته
    if (Q.run.shown.indexOf(i) < 0) Q.run.shown.push(i);
    return save();
  }
  if (op === "stop") {   // إنهاء وقت السؤال الآن
    if (R.phase !== "q") return { ok: false, error: "bad" };
    if (!qzClosed_(Q, R.i, now)) Q.run.closedAt = now;
    Q.run.until = Math.min(Q.run.until, now - 1);
    return save();
  }
  if (op === "mark") {   // تصحيح المقالي
    const i = Math.round(Number(d.i)), g = String(d.group || "");
    if (!Q.qs[i] || Q.qs[i].k !== "essay" || !GROUP_CODES[g] || !(Q.ans[i] || {})[g]) return { ok: false, error: "bad" };
    Q.marks[i] = Q.marks[i] || {};
    if (d.ok === null) delete Q.marks[i][g]; else Q.marks[i][g] = !!d.ok;
    // «أربعة في صفّ»: حين يكتمل تصحيح المقالي تبدأ الأدوار من الآن
    if (Q.run.mode === "four" && i === Q.run.i && !Q.c4.t[i] && qzClosed_(Q, i, now)) { const o = c4Order_(Q, i); if (o) Q.c4.t[i] = { order: o, k: 0, at: now + C4_GAP }; }
    return save();
  }
  if (op === "end") {
    if (R.phase === "off") return { ok: false, error: "bad" };
    if (R.phase === "q") { if (!qzClosed_(Q, R.i, now)) Q.run.closedAt = now; Q.run.until = Math.min(Q.run.until, now - 1); }
    c4Advance_(Q, now + C4_GAP + 1, true);   // ما بقي من الأدوار يُسقط تلقائيًّا
    Q.run.phase = "end";
    return save();
  }
  if (op === "off") { Q.run.phase = "off"; return save(); }
  if (op === "apply" || op === "unapply") {   // اعتماد النتيجة: نتيجة المجموعة في الكوكب، والكريستالات
    const act = d.act != null ? Math.max(0, Math.min(N_ACT - 1, Math.round(Number(d.act) || 0))) : Q.act;
    const st = grades_();
    st.rev++;
    if (op === "apply") {
      if (R.phase !== "end") return { ok: false, error: "bad" };
      const pending = R.shown.some(i => Q.qs[i] && Q.qs[i].k === "essay" && Object.keys(Q.ans[i] || {}).some(g => (Q.marks[i] || {})[g] == null));
      if (pending) return { ok: false, error: "marks" };
      const tot = qzTotals_(Q, now), res = qzResults_(Q, qzRankKey_(Q, tot)), crys = {};
      GIDS.forEach(g => { crys[g] = Math.floor(tot[g] / Q.rate); if (res[g]) merge_(st, ["g:" + act + ":" + g, res[g], now]); });
      Q.applied = { crys: crys, res: res, act: act, at: now };
    } else {
      // م٢: لا تراجع إن كانت مجموعة صرفت من كريستالات هذه الجولة ما يجعل خزنتها سالبة
      if (Q.applied && Q.applied.crys) {
        const ms = meteorStore_(), short = GIDS.filter(g => (Number(Q.applied.crys[g]) || 0) > 0 && wallet_(g, ms) - (Number(Q.applied.crys[g]) || 0) < 0);
        if (short.length) return { ok: false, error: "spent", groups: short };
      }
      if (Q.applied) Object.keys(Q.applied.res || {}).forEach(g => merge_(st, ["g:" + Q.applied.act + ":" + g, null, now]));
      Q.applied = null;
    }
    Q.act = act;
    write_("grades2", st);
    return save();
  }
  return { ok: false, error: "op" };
}
// كريستالات المسابقة المعتمدة لمجموعة
function quizCrys_(g) {
  const o = read_("quiz") || {}, a = o.applied;
  return (a && a.crys ? Math.max(0, Math.round(Number(a.crys[g]) || 0)) : 0) + Math.max(0, Math.round(Number((o.kept || {})[g]) || 0));
}

/* ---------------- الدخول والتذاكر ---------------- */

function login_(pass) {
  const c = CacheService.getScriptCache();
  const fails = Number(c.get("fails") || 0);
  if (fails >= MAX_FAILS) return { ok: false, error: "locked" };
  if (String(pass || "").length >= 8 && String(pass) === teacherPin_() && teacherPin_().indexOf("اكتب") !== 0) {
    const props = PropertiesService.getScriptProperties(), now = Date.now(), all = props.getProperties();
    Object.keys(all).forEach(k => { if (k.indexOf("tok_") === 0 && Number(all[k]) < now) props.deleteProperty(k); });   // تنظيف التذاكر المنتهية
    const token = newId_();
    const exp = now + TOKEN_HOURS * 3600 * 1000;
    props.setProperty("tok_" + token, String(exp));
    return { ok: true, token: token, exp: exp };
  }
  c.put("fails", String(fails + 1), LOCK_SECONDS);
  Utilities.sleep(1000);
  return { ok: false, error: fails + 1 >= MAX_FAILS ? "locked" : "key" };
}

// التذكرة الصالحة تكفي، ولا يمنعها قفل كلمة السر
function checkToken_(token) {
  token = String(token || "");
  if (!/^[a-f0-9]{32,64}$/.test(token)) return false;
  const exp = Number(PropertiesService.getScriptProperties().getProperty("tok_" + token) || 0);
  return exp > Date.now();
}

function newId_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "").toLowerCase(); }

function codeCheck_(g, code) {
  const c = CacheService.getScriptCache(), k = "cfail_" + g, fails = Number(c.get(k) || 0);
  if (fails >= MAX_CODE_FAILS) return "wait";
  if (String(code || "") === GROUP_CODES[g]) return "ok";
  c.put(k, String(fails + 1), 600);
  Utilities.sleep(400);
  return "code";
}

/* ---------------- ورشة البناء ---------------- */

function base_(g) {
  const o = read_("base:" + g) || {};
  return { v: 2, built: legacy_(o, Array.isArray(o.built) ? o.built : []).filter((x, i, a) => COSTS[x] != null && a.indexOf(x) === i),
    name: cleanName_(o.name), emblem: EMBLEMS.indexOf(o.emblem) >= 0 ? o.emblem : "" };
}

function cleanName_(s) {
  return String(s || "").replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

// خزنة المجموعة = كريستالات الدرجات + الحصاد + صافي النيزك (مكافآت الترتيب والقروض − الشحنات المشتراة − سداد القروض)
//                − ما دُفع فعلًا من كريستالات في الورشة
function wallet_(g, ms) {
  const pub = read_("public") || {};
  const earned = Number((pub.earned || {})[g]) || 0;
  const e = eco_(g, ms || meteorStore_());
  return earned + (harvestTotals_()[g] || 0) + e.met - e.spent;
}

function matStore_(g) { return cleanMat_(read_("mat:" + g)); }
function cleanMat_(o) {
  o = o || {};
  if (o.v !== 2) {   // مفاتيح الوحدات القديمة
    const mv = x => { const r = {}; Object.keys(x || {}).forEach(k => { r[LEGACY[k] || k] = x[k]; }); return r; };
    o = Object.assign({}, o, { used: mv(o.used), paid: mv(o.paid) });
  }
  const adj = {}, used = {}, paid = {}, buy = {}, sell = {};
  MATS.forEach(k => { const v = Math.round(Number((o.adj || {})[k]) || 0); if (v) adj[k] = Math.max(-200, Math.min(200, v));
    const b = Math.max(0, Math.min(9999, Math.round(Number((o.buy || {})[k]) || 0))); if (b) buy[k] = b;
    const x = Math.max(0, Math.min(9999, Math.round(Number((o.sell || {})[k]) || 0))); if (x) sell[k] = x; });
  ORDER.forEach(u => {
    const r = (o.used || {})[u];
    if (r && typeof r === "object") { used[u] = {}; MATS.forEach(k => { const v = Math.max(0, Math.min(99, Math.round(Number(r[k]) || 0))); if (v) used[u][k] = v; }); }
    if ((o.paid || {})[u] != null) paid[u] = Math.max(0, Math.min(COSTS[u], Math.round(Number(o.paid[u]) || 0)));
  });
  return { v: 2, adj: adj, used: used, paid: paid, buy: buy, sell: sell,
    fuelIce: Math.max(0, Math.min(999, Math.round(Number(o.fuelIce) || 0))), fuelUsed: Math.max(0, Math.min(999, Math.round(Number(o.fuelUsed) || 0))) };
}

// اقتصاد المجموعة: المخزن، وما دُفع في الورشة، وصافي كريستالات النيزك
function eco_(g, ms) {
  const m = matStore_(g), b = base_(g), G = ms.g[g], inv = {}, D = digStore_().g[g];
  MATS.forEach(k => { inv[k] = (G.loot[k] || 0) + (m.adj[k] || 0) + (m.buy[k] || 0) - (m.sell[k] || 0) - (G.wpUsed[k] || 0) + (D.ref[k] || 0) - (D.used[k] || 0); });
  // ما دُفع: مشتريات المتجر ناقص المبيعات (بالسعر نفسه)، وما دُفع في الورشة قبل المتجر (الشراء التلقائي، أو الثمن كاملًا لوحدة قديمة)
  let spent = MATS.reduce((s, k) => s + ((m.buy[k] || 0) - (m.sell[k] || 0)) * MAT_VAL[k], 0);
  b.built.forEach(u => {
    const used = m.used[u] || {};
    MATS.forEach(k => { inv[k] -= used[k] || 0; });
    spent += m.paid[u] != null ? m.paid[u] : COSTS[u];   // وحدة بُنيت قبل نظام المواد: ثمنها كاملًا
  });
  inv.ice -= m.fuelIce || 0;
  const raw = Object.assign({}, inv);   // قبل التصفير: السالب هنا دَين (للمعلّم وإعادة الحفريات)
  MATS.forEach(k => { inv[k] = Math.max(0, inv[k]); });
  inv.fuel = Math.max(0, (m.fuelIce || 0) * FUEL_PER_ICE - (m.fuelUsed || 0));   // الوقود: من الجليد في مصنع الوقود
  // القرض يُسدَّد من الحصاد الذي يأتي بعده
  const loans = G.loans.reduce((s, x) => s + x.amt, 0);
  let repaid = 0;
  if (loans) {
    const after = Math.min.apply(null, G.loans.map(x => x.after)), hs = harvestStore_();
    let later = 0;
    Object.keys(hs.done).forEach(a => { if (+a > after) later += (hs.done[a][g] || 0) + (hs.calm[a][g] || 0); });
    repaid = Math.min(loans, later);
  }
  const bonus = Math.round(Number((read_("bonus") || {})[g]) || 0);   // منحة المعلّم للتجربة
  const quiz = quizCrys_(g);                                            // كريستالات مسابقة الكوكب المعتمدة
  // ما يُباع: ما بقي من المشترى من المتجر وحده. كل ما صُرف (البناء، المعاول، السلاح، الوقود، وما أنقصه المعلّم)
  // يُحسب من المشترى أولًا، فالمحفور ومواد النيزك ومنحة المعلّم لا تصير كريستالات أبدًا، مهما كان ترتيب الشراء والحفر والصرف
  const sellable = {};
  MATS.forEach(k => {
    let out = (G.wpUsed[k] || 0) + (D.used[k] || 0) + Math.max(0, -(m.adj[k] || 0));
    b.built.forEach(u => { out += (m.used[u] || {})[k] || 0; });
    if (k === "ice") out += m.fuelIce || 0;
    sellable[k] = Math.max(0, Math.min(inv[k], (m.buy[k] || 0) - (m.sell[k] || 0) - out));
  });
  return { inv: inv, raw: raw, sellable: sellable, spent: spent, met: loans - repaid - G.bought + bonus + quiz, bonus: bonus, quiz: quiz, bought: G.bought, reward: 0, loans: loans, repaid: repaid, done: G.done };
}

// ما يلزم لبناء وحدة: المواد من المخزن، والناقص يُشترى بالكريستالات
function buildPlan_(u, inv, ship) {
  const r = RECIPES[u], use = {}, buy = {};
  let crystals = 0, blocked = "";
  MATS.forEach(k => {
    const need = r[k] || 0; if (!need) return;
    const u1 = Math.min(inv[k] || 0, need), b1 = need - u1;
    if (u1) use[k] = u1;
    if (b1) { buy[k] = b1; crystals += b1 * MAT_VAL[k]; if (k === "oliv" && !ship) blocked = "oliv"; }
  });
  return { use: use, buy: buy, crystals: crystals, blocked: blocked };
}

// الطالب لا يستطيع إلا إضافة وحدة واحدة: التالية في الترتيب، إن كانت كل موادها في المخزن (تُشترى من المتجر أو تأتي من النيزك)
function build_(g, d) {
  const b = base_(g);
  const have = Array.isArray(d.have) ? d.have.map(String) : null;
  if (!have || have.join(",") !== b.built.join(",")) return { ok: false, error: "stale", base: b };
  const next = ORDER.filter(x => b.built.indexOf(x) < 0)[0];
  if (!next) return { ok: false, error: "full", base: b };
  if (String(d.unit || "") !== next) return { ok: false, error: "order", next: next, base: b };
  const ms = meteorStore_(), e = eco_(g, ms), r = RECIPES[next], missing = {};
  MATS.forEach(k => { const need = r[k] || 0; if (need > (e.inv[k] || 0)) missing[k] = need - (e.inv[k] || 0); });
  if (Object.keys(missing).length) return { ok: false, error: "mats", missing: missing, base: b };
  if (wallet_(g, ms) < FEES[next]) return { ok: false, error: "fee", fee: FEES[next], base: b };   // تكلفة التركيب
  const m = matStore_(g);
  m.used[next] = Object.assign({}, r); m.paid[next] = FEES[next];
  write_("mat:" + g, m);
  b.built.push(next);
  write_("base:" + g, b);
  return { ok: true, base: b, used: r, eco: eco_(g, ms) };
}

// مصنع الوقود: الجليد يتحوّل وقودًا (١ جليد = ٢ وقود). يحتاج «مصنع الوقود» مبنيًّا
function makeFuel_(g, d) {
  if (base_(g).built.indexOf("fuel") < 0) return { ok: false, error: "nofactory" };
  const n = Math.max(0, Math.min(10, Math.round(Number(d.n) || 0)));
  if (n < 1) return { ok: false, error: "bad" };
  const ms = meteorStore_(), e = eco_(g, ms);
  if ((e.inv.ice || 0) < n) return { ok: false, error: "mats" };
  const m = matStore_(g);
  m.fuelIce = (m.fuelIce || 0) + n;
  write_("mat:" + g, m);
  return { ok: true, eco: eco_(g, ms), base: base_(g) };
}

// الانطلاق إلى الأرض: الصاروخ مبنيّ، وفيه ١٠ وقود. مرة واحدة لكل مجموعة، ويُسجَّل ترتيب الانطلاق
function launches_() {
  const o = read_("launch") || {}, out = {};
  GIDS.forEach(g => { if (o[g] && o[g].at) out[g] = { at: Number(o[g].at) || 0, order: Math.max(1, Math.min(4, Math.round(Number(o[g].order) || 1))) }; });
  return out;
}
// «العاصفة الشمسية»: طريق العودة مغلق حتى الكوكب الخامس (لا يُكتب الرقم للطلاب).
// يُفتح إذا شغّل المعلّم «سفينة الإمداد الأخيرة»، أو بدأ حصاد الكوكب الخامس (أو حُفظ).
function routeOpen_() {
  if ((read_("ship") || {}).on) return true;
  const h = read_("harvest") || {}, last = N_ACT - 1;
  if (h.live && Math.round(Number(h.live.act)) >= last) return true;
  return !!(h.done && h.done[last]);
}
function launch_(g) {
  const L = launches_();
  if (L[g]) return { ok: false, error: "done" };
  if (base_(g).built.indexOf("rocket") < 0) return { ok: false, error: "norocket" };
  const ms = meteorStore_(), e = eco_(g, ms);
  if ((e.inv.fuel || 0) < FUEL_NEED) return { ok: false, error: "fuel" };
  if (!routeOpen_()) return { ok: false, error: "storm" };
  const m = matStore_(g);
  m.fuelUsed = (m.fuelUsed || 0) + FUEL_NEED;
  write_("mat:" + g, m);
  L[g] = { at: Date.now(), order: Object.keys(L).length + 1 };
  write_("launch", L);
  return Object.assign(publicData_(), { ok: true, launched: L[g] });
}

// البيع: المواد التي في المخزن تُباع بسعر شرائها نفسه، وتعود كريستالاتها إلى الخزنة
function sell_(g, d) {
  const k = String(d.mat || ""), n = Math.max(0, Math.min(20, Math.round(Number(d.n) || 0)));
  if (MATS.indexOf(k) < 0 || n < 1) return { ok: false, error: "bad" };
  const ms = meteorStore_(), e = eco_(g, ms);
  if ((e.inv[k] || 0) < n) return { ok: false, error: "mats" };
  const m = matStore_(g);
  // لا يُباع إلا ما اشتُري من المتجر (فالحفر والنيزك لا يصيران كريستالات)
  if (n > (e.sellable[k] || 0)) return { ok: false, error: "notbought", max: e.sellable[k] || 0 };
  m.sell[k] = (m.sell[k] || 0) + n;
  write_("mat:" + g, m);
  return { ok: true, eco: eco_(g, ms), base: base_(g) };
}

// المتجر: شراء مواد بالكريستالات إلى المخزن. الأوليفين لا يُباع إلا مع «سفينة الإمداد الأخيرة»
function shop_(g, d) {
  const k = String(d.mat || ""), n = Math.max(0, Math.min(20, Math.round(Number(d.n) || 0)));
  if (MATS.indexOf(k) < 0 || n < 1) return { ok: false, error: "bad" };
  if (k === "oliv" && !(read_("ship") || {}).on) return { ok: false, error: "oliv" };
  const ms = meteorStore_(), cost = n * MAT_VAL[k];
  if (wallet_(g, ms) < cost) return { ok: false, error: "crystals" };
  const m = matStore_(g);
  m.buy[k] = (m.buy[k] || 0) + n;
  write_("mat:" + g, m);
  return { ok: true, eco: eco_(g, ms), base: base_(g) };
}

function style_(g, d) {
  const b = base_(g);
  if ("name" in d) b.name = cleanName_(d.name);
  if ("emblem" in d) b.emblem = EMBLEMS.indexOf(d.emblem) >= 0 ? d.emblem : b.emblem;
  write_("base:" + g, b);
  return { ok: true, base: b };
}

/* ---------------- الدرجات: دمج كل تعديل وحده ---------------- */
// كل خانة مفتاحها نصّ، وقيمتها [القيمة، وقت التعديل، رقم المراجعة]. الأحدث يغلب في الخانة نفسها.
//   s:<مفتاح الطالب>:<الكوكب>:att   حضور  p / l / a
//   s:<مفتاح الطالب>:<الكوكب>:mor   انضباط ١–٣
//   g:<الكوكب>:<المجموعة>           نتيجة المجموعة  w / d / x
//   t:<الكوكب> اسم النشاط، d:<الكوكب> تاريخه، o:<الكوكب> مفتوح للطلاب

function grades_() {
  const st = read_("grades2");
  if (st && st.m && typeof st.m === "object") return { rev: Number(st.rev) || 0, epoch: String(st.epoch || "e0"), m: st.m };
  return { rev: 0, epoch: "e0", m: {} };
}

function validChange_(k, v) {
  let m;
  if ((m = /^s:[a-z0-9]{6,32}:([0-9]):(att|mor)$/.exec(k))) {
    if (+m[1] >= N_ACT) return false;
    if (v === null) return true;
    return m[2] === "att" ? ["p", "l", "a"].indexOf(v) >= 0 : (v === 1 || v === 2 || v === 3);
  }
  if ((m = /^g:([0-9]):(g[0-9])$/.exec(k))) return +m[1] < N_ACT && !!GROUP_CODES[m[2]] && (v === null || ["w", "d", "x"].indexOf(v) >= 0);
  if ((m = /^t:([0-9])$/.exec(k))) return +m[1] < N_ACT && (v === null || (typeof v === "string" && v.length <= 40));
  if ((m = /^d:([0-9])$/.exec(k))) return +m[1] < N_ACT && (v === null || (typeof v === "string" && /^(\d{4}-\d{2}-\d{2})?$/.test(v)));
  if ((m = /^o:([0-9])$/.exec(k))) return +m[1] < N_ACT && (v === null || typeof v === "boolean");
  return false;
}

function merge_(st, c) {
  if (!Array.isArray(c) || c.length < 3) return false;
  const k = String(c[0]), v = c[1] === undefined ? null : c[1];
  const t = Math.min(Number(c[2]) || 0, Date.now() + 60000);   // لا يُقبل وقت في المستقبل البعيد
  if (!validChange_(k, v)) return false;
  const cur = st.m[k];
  if (cur && Number(cur[1]) > t) return false;   // في الجدول تعديل أحدث لهذه الخانة
  st.m[k] = [v, t, st.rev];
  return true;
}

function since_(st, since) {
  const out = [];
  Object.keys(st.m).forEach(k => { const e = st.m[k]; if (Number(e[2]) > since) out.push([k, e[0], e[1]]); });
  return out;
}

/* ---------------- الحصاد ---------------- */
// قاعدة الحصاد (العدل للمجموعة الهادئة):
//   حصاد المجموعة = محصول قاعدتها × (وقتها غير الموقوف ÷ الوقت الفعلي للحصاد من البدء حتى ينهيه المعلّم)
//   فالمجموعة التي لم يُوقف حصادها أبدًا تأخذ محصولها كاملًا مهما كان طول الحصاد، ولا يزيد أحد على محصوله.
//   ودرع الهدوء: كريستالة واحدة لكل مجموعة لم يُوقف حصادها أبدًا في هذا الحصاد، ولو لم تكن لها وحدات.
//   «التنبيه» يضيء إطار المجموعة عند الطلاب ١٥ ثانية، بلا أي خصم.
// live: { act, running, start, stop, yield: {g: محصول القاعدة عند البدء}, paused: {g: [[من، إلى أو null]]},
//         warn: {g: وقت آخر تنبيه}, amounts: {g} و calm: {g: 0/1} بعد الإنهاء }
// done: { "<الكوكب>": { g1: n, ... } } كريستالات الحصاد المحفوظة، calm: { "<الكوكب>": { g1: 0/1 } } درع الهدوء،
// lit: { "<الكوكب>": 1 } بلغ «خزّان الفصل» ٨٠٪ فأضاء طريق الكواكب (للزينة فقط)
const FILL_MIN = 20;        // العدّاد الحيّ عند الطلاب يمتلئ خلال أول ٢٠ دقيقة هادئة (للعرض فقط، لا يغيّر الحساب)
const WARN_MS = 15000;      // مدة إضاءة التنبيه
const TANK_SHARE = 0.8;     // خزّان الفصل: نسبة مجموع المحاصيل والدروع التي تضيء طريق الكواكب

function harvestStore_() {
  const h = read_("harvest") || {};
  const done = cleanDone_(h.done || {});
  return { live: h.live || null, done: done, calm: cleanCalm_(h.calm || {}, done), lit: cleanLit_(h.lit || {}, done) };
}

function cleanDone_(done) {
  const out = {};
  Object.keys(done || {}).forEach(a => {
    if (!/^[0-9]$/.test(a) || +a >= N_ACT) return;
    out[a] = {};
    GIDS.forEach(g => { out[a][g] = Math.max(0, Math.min(500, Math.round(Number((done[a] || {})[g]) || 0))); });
  });
  return out;
}
function cleanCalm_(calm, done) {
  const out = {};
  Object.keys(done).forEach(a => { out[a] = {}; GIDS.forEach(g => { out[a][g] = Number(((calm || {})[a] || {})[g]) ? 1 : 0; }); });
  return out;
}
function cleanLit_(lit, done) {
  const out = {};
  Object.keys(done).forEach(a => { if (Number((lit || {})[a])) out[a] = 1; });
  return out;
}

function harvestTotals_() {
  const h = harvestStore_(), t = {};
  GIDS.forEach(g => { t[g] = 0; });
  Object.keys(h.done).forEach(a => GIDS.forEach(g => { t[g] += (h.done[a][g] || 0) + (h.calm[a][g] || 0); }));
  return t;
}

function publicHarvest_() {
  const h = harvestStore_();
  return { live: h.live, done: h.done, calm: h.calm, lit: h.lit, total: harvestTotals_(), fill: FILL_MIN, warnMs: WARN_MS };
}

function pausedMs_(H, g, end) {
  let ms = 0;
  ((H.paused || {})[g] || []).forEach(p => {
    const a = Math.max(p[0], H.start), b = Math.min(p[1] == null ? end : p[1], end);
    if (b > a) ms += b - a;
  });
  return ms;
}

// المحصول × (الوقت غير الموقوف ÷ الوقت الفعلي للحصاد)، ولا يزيد على المحصول. الصفحة تعرض النتيجة نفسها.
function harvestAmounts_(H, now) {
  const end = H.running ? now : (H.stop || now), el = Math.max(0, end - H.start), out = {};
  GIDS.forEach(g => {
    const y = Math.max(0, Number((H.yield || {})[g]) || 0);
    const frac = el > 0 ? Math.max(0, Math.min(1, (el - pausedMs_(H, g, end)) / el)) : 1;
    out[g] = Math.min(y, Math.floor(y * frac + 1e-9));
  });
  return out;
}
// درع الهدوء: ١ لكل مجموعة لم يُوقف حصادها ولا مرة
function harvestCalm_(H) {
  const out = {};
  GIDS.forEach(g => { out[g] = ((H.paused || {})[g] || []).length ? 0 : 1; });
  return out;
}
// خزّان الفصل: هل بلغ مجموع الحصاد والدروع ٨٠٪ من مجموع المحاصيل والدروع الممكنة؟
function tankLit_(H, amounts, calm) {
  let got = 0, cap = 0;
  GIDS.forEach(g => { got += (amounts[g] || 0) + (calm[g] || 0); cap += (Number((H.yield || {})[g]) || 0) + 1; });
  return cap > 0 && got >= Math.ceil(cap * TANK_SHARE) ? 1 : 0;
}

function harvestOp_(d) {
  const h = harvestStore_(), now = Date.now(), op = String(d.op || "");
  const H = h.live;
  if (op === "start") {
    const act = Math.round(Number(d.act));
    if (!(act >= 0 && act < N_ACT)) return { ok: false, error: "act" };
    if (H && H.running) return { ok: false, error: "running" };
    if (h.done[act]) return { ok: false, error: "done" };   // حصاد واحد لكل كوكب. للإعادة: تراجع أولًا
    const yld = {};
    GIDS.forEach(g => { yld[g] = base_(g).built.reduce((s, x) => s + (YIELDS[x] || 0), 0); });
    h.live = { act: act, running: true, start: now, stop: 0, yield: yld, paused: {}, warn: {} };
  } else if (op === "pause" || op === "resume" || op === "warn") {
    const g = String(d.group || "");
    if (!H || !H.running) return { ok: false, error: "notrunning" };
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    H.paused = H.paused || {}; H.warn = H.warn || {};
    const list = H.paused[g] = H.paused[g] || [];
    const open = list.length && list[list.length - 1][1] == null;
    if (op === "warn") { if (open) return { ok: false, error: "paused" }; H.warn[g] = now; }
    if (op === "pause" && !open) { list.push([now, null]); delete H.warn[g]; }
    if (op === "resume" && open) list[list.length - 1][1] = now;
  } else if (op === "stop") {
    if (!H || !H.running) return { ok: false, error: "notrunning" };
    GIDS.forEach(g => { const l = (H.paused || {})[g] || []; if (l.length && l[l.length - 1][1] == null) l[l.length - 1][1] = now; });
    H.running = false; H.stop = now; H.warn = {};
    H.amounts = harvestAmounts_(H, now);
    H.calm = harvestCalm_(H);
    h.done[H.act] = H.amounts;
    h.calm[H.act] = H.calm;
    if (tankLit_(H, H.amounts, H.calm)) h.lit[H.act] = 1; else delete h.lit[H.act];
  } else if (op === "undo") {
    const act = Math.round(Number(d.act));
    if (H && H.running && H.act === act) h.live = null;   // إلغاء حصاد جارٍ دون حفظ
    delete h.done[act]; delete h.calm[act]; delete h.lit[act];
    if (h.live && !h.live.running && h.live.act === act) h.live = null;
  } else if (op === "set") {   // تصحيح المعلّم: كريستالات الحصاد ودرع الهدوء لكل مجموعة
    const act = Math.round(Number(d.act));
    if (!(act >= 0 && act < N_ACT) || !h.done[act]) return { ok: false, error: "act" };
    GIDS.forEach(g => {
      if (d.amounts && g in d.amounts) h.done[act][g] = Math.max(0, Math.min(500, Math.round(Number(d.amounts[g]) || 0)));
      if (d.calm && g in d.calm) h.calm[act][g] = Number(d.calm[g]) ? 1 : 0;
    });
  } else return { ok: false, error: "op" };
  write_("harvest", h);
  return { ok: true, harvest: publicHarvest_(), now: now };
}

/* ---------------- «كاسر النيزك»: نيازك لا تنتهي ---------------- */
// السباق مفتوح دائمًا (لا يبدؤه المعلّم). لكل مجموعة نيزك حالي، وكلما كسرته ظهر لها نيزك جديد بشحنات مجانية جديدة.
// المعلّم يستطيع فقط: الإيقاف (للصلاة أو الدرس) والاستئناف، وإطلاق شهاب عابر، وشحنة الانضباط، وقرض الكوكب، وحذف كل شيء.
// ms = { phase: "run" | "pause", acc, since, star: { id, at }, g: { g1: G, ... } }
// G  = { n: رقم النيزك الحالي, done: عدد النيازك المكسورة, loot: مواد تراكمية, bought: كريستالات الشحنات (تراكمية),
//        loans: [{ amt, after }], calmUsed: آخر حصاد أُخذت شحنة هدوئه, breaks: أوقات الكسر, cur: النيزك الحالي }
// cur = { free, calm, disc, stars, buys, taps, crack3, crack4, core, upg, crust: كُسرت القشرة, last }
const ENDLESS = METEORS[1];
// أنواع القشرة تتناوب: حجري ثم حديدي ثم جليدي. قيمة ما تُسقطه واحدة (٤ كريستالات)، ويتغيّر نوع المادة فقط
const CRUST_TYPES = [{ kind: "حجري", loot: { rock: 4 } }, { kind: "حديدي", loot: { iron: 2 } }, { kind: "جليدي", loot: { rock: 1, ice: 1 } }];
const crustOf_ = n => CRUST_TYPES[(Math.max(1, n) - 1) % CRUST_TYPES.length];
// مهامّ الدرس: يختار المعلّم واحدة، والجهاز يتحقّق منها، والمكافأة صخرة واحدة
const MISSIONS = ["shards", "cracks", "chain", "crust"];   // النيزك الحجري (القشرة واللبّ). الأنواع الأخرى تُضاف حين يُبرمج المدفع والمرايا.
function n_(v, max) { return Math.max(0, Math.min(max, Math.round(Number(v) || 0))); }
function meteorStore_() { return cleanMeteorStore_(read_("meteor")); }
function lastHarvest_() { const hs = harvestStore_(); const a = Object.keys(hs.done).map(Number).sort((x, y) => y - x)[0]; return { hs: hs, a: a == null ? -1 : a }; }
// نيزك جديد: شحنات مجانية، و+١٠ إن كان آخر حصاد لم يُستعمل بعد ولم تُوقَف فيه المجموعة
function newMeteor_(G, k, now) {
  const L = lastHarvest_();
  let calm = 0;
  if (L.a > G.calmUsed) { G.calmUsed = L.a; if ((L.hs.calm[L.a] || {})[k]) calm = CALM_CH; }
  G.cur = { free: ENDLESS.free, calm: calm, disc: 0, stars: [], buys: 0, taps: 0, crack3: 0, crack4: 0, core: 0, coreSpent: 0, upg: [], crust: 0, last: now, r: 0, lost: 0 };
}
function cleanMeteorStore_(o) {
  o = o && typeof o === "object" && !o.acts ? o : {};   // صيغة قديمة (سباقات بالكواكب): تُترك
  const g = {}, now = Date.now();
  GIDS.forEach(k => {
    const t = (o.g || {})[k] || {}, c = t.cur || null, loot = {};
    MATS.forEach(m => { loot[m] = n_((t.loot || {})[m], 999); });
    const G = { n: Math.max(1, n_(t.n, 9999)), done: n_(t.done, 9999), loot: loot, bought: n_(t.bought, 99999),
      loans: (Array.isArray(t.loans) ? t.loans : []).slice(0, 50).map(x => ({ amt: n_(x.amt, LOAN), after: Math.round(Number(x.after)) })).filter(x => x.amt),
      calmUsed: t.calmUsed == null ? -1 : Math.round(Number(t.calmUsed)), fails: n_(t.fails, 9999),
      weapon: Math.max(1, Math.min(3, n_(t.weapon, 3))), wpUsed: MATS.reduce((o, m) => { o[m] = n_((t.wpUsed || {})[m], 999); return o; }, {}), breaks: (Array.isArray(t.breaks) ? t.breaks : []).map(Number).slice(-20), cur: null };
    if (c) G.cur = { free: n_(c.free, 999), calm: n_(c.calm, 99), disc: n_(c.disc, DISC_MAX), stars: (Array.isArray(c.stars) ? c.stars : []).map(Number).filter(x => x > 0).slice(0, 50),
      buys: n_(c.buys, 9999), taps: n_(c.taps, 99999), crack3: n_(c.crack3, 99999), crack4: n_(c.crack4, 99999), core: n_(c.core, 9),
      upg: (Array.isArray(c.upg) ? c.upg : []).filter((x, i, a) => UPGRADES.indexOf(x) >= 0 && a.indexOf(x) === i), crust: c.crust ? 1 : 0, last: Number(c.last) || 0,
      r: n_(c.r, 9999), lost: n_(c.lost, 999999), coreSpent: n_(c.coreSpent, 9999) };
    else newMeteor_(G, k, now);
    g[k] = G;
  });
  const events = (Array.isArray(o.events) ? o.events : []).filter(x => x && GROUP_CODES[x.g]).slice(-12)
    .map(x => ({ id: n_(x.id, 1e6), at: Number(x.at) || 0, g: String(x.g), n: n_(x.n, 9999), k: x.k === "m" ? "m" : "" }));
  const mi = o.mission && MISSIONS.indexOf(o.mission.id) >= 0 ? { key: n_(o.mission.key, 1e6), id: o.mission.id, at: Number(o.mission.at) || 0, done: {} } : null;
  if (mi) GIDS.forEach(k => { if ((o.mission.done || {})[k]) mi.done[k] = 1; });
  return { events: events, evN: n_(o.evN, 1e6), phase: o.phase === "pause" ? "pause" : "run", acc: n_(o.acc, 1e11), since: Number(o.since) || now,
    star: o.star && o.star.id ? { id: n_(o.star.id, 9999), at: Number(o.star.at) || 0 } : null, mission: mi, missN: n_(o.missN, 1e6), g: g };
}
const mClock_ = (ms, now) => ms.acc + (ms.phase === "run" ? Math.max(0, now - ms.since) : 0);
const mTank_ = c => c.upg.indexOf("battery") >= 0 ? TANK_BATTERY : TANK;
const mRate_ = c => c.upg.indexOf("merchant") >= 0 ? CH_PER_CRYS_MERCHANT : CH_PER_CRYS;
// الشحنات المتاحة. lost: ما صُرف على محاولات سابقة لهذا النيزك انتهت بنفاد درع المجموعة (فتعافى النيزك)
function mAvail_(c) { return c.free + c.calm + c.disc * DISC_CH + c.stars.length * STAR_CH + c.buys - c.lost - c.taps - c.coreSpent; }
const W_ = G => WEAPONS[G.weapon || 1];
function mState_(c, G) {
  const crust = ENDLESS.layers[0], hits = G ? W_(G).coreHits || 3 : 3;
  const dmg = Math.min(crust.hp, (c.taps - c.crack3 - c.crack4) + c.crack3 * 3 + c.crack4 * 4);
  const layer = dmg < crust.hp ? 0 : c.core < hits ? 1 : 2;
  return { dmg: dmg, hp: crust.hp, layer: layer, broken: layer >= 2, progress: dmg + c.core * CORE_HP_PER_HIT };
}
function mOffer_(c, G) {
  const earned = Math.min(UPG_MAX, Math.floor(mState_(c, G).progress / UPG_EVERY));
  if (c.upg.length >= earned) return null;
  const left = UPGRADES.filter(u => c.upg.indexOf(u) < 0);
  if (!left.length) return null;
  const k = c.upg.length % left.length;
  return left.slice(k).concat(left.slice(0, k)).slice(0, 3);
}
const addLoot_ = (G, L) => MATS.forEach(m => { G.loot[m] += (L.loot || {})[m] || 0; });
// المركز: بعدد النيازك المكسورة، ثم بما كُسر من النيزك الحالي
function mRanks_(ms) {
  const list = GIDS.map(k => ({ k: k, d: ms.g[k].done, p: mState_(ms.g[k].cur, ms.g[k]).progress })).sort((a, b) => b.d - a.d || b.p - a.p);
  const out = {};
  list.forEach((x, i) => { out[x.k] = i && list[i - 1].d === x.d && list[i - 1].p === x.p ? out[list[i - 1].k] : i + 1; });
  return out;
}
function publicMeteor_(ms, who) {
  const now = Date.now(), g = {}, rk = mRanks_(ms), done = {};
  GIDS.forEach(k => { done[k] = ms.g[k].done; });
  GIDS.forEach(k => {
    if (who !== "all" && who !== k) return;   // كل مجموعة لا ترى إلا نيزكها
    const G = ms.g[k], c = G.cur, S = mState_(c, G), W = W_(G), NW = WEAPONS[G.weapon + 1] || null;
    g[k] = { n: G.n, r: c.r, done: G.done, avail: mAvail_(c), tank: mTank_(c), rate: mRate_(c), taps: c.taps, crack3: c.crack3, crack4: c.crack4, core: c.core,
      dmg: S.dmg, hp: S.hp, layer: S.layer, broken: false, upg: c.upg, offer: mOffer_(c, G),
      weapon: G.weapon, wname: W.name, coreHits: W.coreHits, coreCost: W.coreCost, crackDmg: c.upg.indexOf("hammer") >= 0 || W.crack >= 4 ? 4 : 3,
      next: NW ? { level: G.weapon + 1, name: NW.name, cost: NW.cost } : null, stars: c.stars, disc: c.disc, calm: c.calm, free: c.free,
      bought: G.bought, loot: G.loot, fails: G.fails || 0, lastBreak: G.breaks[G.breaks.length - 1] || null, rank: rk[k], reward: 0,
      loan: G.loans.reduce((s, x) => s + x.amt, 0), mt: (Math.max(1, G.n) - 1) % CRUST_TYPES.length, mdone: !!(ms.mission && ms.mission.done[k]) };
  });
  const A = { phase: ms.phase, clock: mClock_(ms, now), star: ms.star, mission: ms.mission ? { key: ms.mission.key, id: ms.mission.id, done: Object.keys(ms.mission.done) } : null, ranked: false, kind: ENDLESS.kind, endless: true, g: g, done: done, events: ms.events };
  return { cur: "1", acts: { "1": A }, cfg: { coreCost: CORE_COST, starWindow: STAR_WINDOW, every: UPG_EVERY, upgMax: UPG_MAX, loan: LOAN, discMax: DISC_MAX,
    layers: { "1": ENDLESS.layers.map(L => ({ id: L.id, how: L.how, hp: L.hp || 0, hits: L.hits || 0, loot: L.loot, fact: L.fact || "" })) }, ready: [1], endless: true } };
}
let MWHO = null;   // لمن يُرسل الردّ: المجموعة صاحبة الطلب أو المعلّم
function mReply_(ms, extra) { return Object.assign(publicData_(MWHO), { ok: true }, extra || {}); }
const mErr_ = (ms, e) => Object.assign(mReply_(ms), { ok: false, error: e });

function meteorPlay_(type, g, d) {
  MWHO = g;
  const ms = meteorStore_(), now = Date.now(), G = ms.g[g], c = G.cur;
  if (base_(g).built.indexOf("radar") < 0) return mErr_(ms, "locked");   // «كاسر النيزك» يُفتح ببناء رادار النيازك
  if (type === "mjoin") { write_("meteor", ms); return mReply_(ms); }
  if (ms.phase !== "run") return mErr_(ms, "paused");
  if (type === "mhit" || type === "mfail") {
    if (n_(d.n, 9999) !== G.n || n_(d.r, 9999) !== c.r) return mReply_(ms, { stale: true });   // طلب لنيزك سابق أو لمحاولة سابقة
    const t = { taps: n_(d.taps, 99999), crack3: n_(d.crack3, 99999), crack4: n_(d.crack4, 99999), core: n_(d.core, 9) };
    if (t.taps < c.taps || t.crack3 < c.crack3 || t.crack4 < c.crack4 || t.core < c.core) return mReply_(ms, { stale: true });
    if (t.crack3 + t.crack4 > t.taps) return mErr_(ms, "bad");
    const secs = Math.max(1, (now - (c.last || now)) / 1000) + 5;
    if (t.taps - c.taps > MAX_TAP_RATE * secs) return mErr_(ms, "rate");
    const next = Object.assign({}, c, t, { coreSpent: c.coreSpent + (t.core - c.core) * W_(G).coreCost });
    if (t.core > c.core && mState_(Object.assign({}, c, t, { core: 0 }), G).layer === 0) return mErr_(ms, "bad");   // اللبّ بعد القشرة فقط
    if (t.core > c.core && !W_(G).coreHits) return mErr_(ms, "weapon");   // المستوى ١ لا يؤثّر في اللبّ
    if (mAvail_(next) < 0) return mErr_(ms, "charges");
    c.coreSpent = next.coreSpent; Object.assign(c, t); c.last = now;
    if (type === "mfail") {   // نفد درع المجموعة: تعافى النيزك كاملًا، وذهبت الشحنات التي صُرفت عليه
      c.lost += c.taps + c.coreSpent; c.taps = 0; c.crack3 = 0; c.crack4 = 0; c.core = 0; c.coreSpent = 0; c.r++;
      G.fails = (G.fails || 0) + 1;
      write_("meteor", ms);
      return mReply_(ms, { healed: true });
    }
    const S = mState_(c, G);
    if (S.layer >= 1 && !c.crust) { c.crust = 1; addLoot_(G, crustOf_(G.n)); }
    let broke = false;
    if (S.broken) {   // كُسر النيزك: موادّ اللبّ، ونيزك جديد
      addLoot_(G, ENDLESS.layers[ENDLESS.layers.length - 1]);
      G.done++; G.n++; G.breaks.push(mClock_(ms, now)); G.breaks = G.breaks.slice(-20);
      ms.events = (ms.events || []).concat([{ id: (ms.evN = (ms.evN || 0) + 1), at: now, g: g, n: G.done }]).slice(-12);   // خبر يراه الجميع
      newMeteor_(G, g, now); broke = true;
    }
    write_("meteor", ms);
    return mReply_(ms, { broke: broke });
  }
  if (type === "mbuy") {
    const n = n_(d.n, 10), rate = mRate_(c);
    if (n < 1) return mErr_(ms, "bad");
    if (!W_(G).coreHits && mState_(c, G).layer >= 1) return mErr_(ms, "weapon");   // م٢١ (أ) (١٠ ديسمبر): لا شحنات حين لا يؤثّر السلاح في اللبّ
    if (mAvail_(c) + n * rate > Math.max(mTank_(c), (W_(G).coreCost || 0) + rate - 1)) return mErr_(ms, "tank");   // يُسمح بتجاوز الخزّان قليلًا لتكفي ضربة اللبّ
    if (wallet_(g, ms) < n) return mErr_(ms, "crystals");
    G.bought += n; c.buys += n * rate;
    write_("meteor", ms);
    return mReply_(ms);
  }
  if (type === "mmission") {   // أنجزت المجموعة مهمّة الدرس: صخرة واحدة، مرة واحدة لكل مهمّة
    const M = ms.mission;
    if (!M || n_(d.key, 1e6) !== M.key) return mErr_(ms, "mission");
    if (M.done[g]) return mReply_(ms);
    M.done[g] = 1; G.loot.rock += 1;
    ms.events = (ms.events || []).concat([{ id: (ms.evN = (ms.evN || 0) + 1), at: now, g: g, n: 0, k: "m" }]).slice(-12);
    write_("meteor", ms);
    return mReply_(ms, { mission: true });
  }
  if (type === "mweapon") {   // تطوير السلاح بمواد من المخزن
    const NW = WEAPONS[G.weapon + 1];
    if (!NW) return mErr_(ms, "max");
    const e = eco_(g, ms);
    if (MATS.some(k => (NW.cost[k] || 0) > (e.inv[k] || 0))) return mErr_(ms, "mats");
    MATS.forEach(k => { G.wpUsed[k] += NW.cost[k] || 0; });
    G.weapon++;
    write_("meteor", ms);
    return mReply_(ms);
  }
  if (type === "mupg") {
    const offer = mOffer_(c, G), u = String(d.upg || "");
    if (!offer || offer.indexOf(u) < 0) return mErr_(ms, "offer");
    c.upg.push(u);
    write_("meteor", ms);
    return mReply_(ms);
  }
  if (type === "mstar") {
    const id = n_(d.star, 9999);
    if (!ms.star || ms.star.id !== id || now - ms.star.at > STAR_WINDOW) return mErr_(ms, "star");
    if (c.stars.indexOf(id) < 0) c.stars.push(id);
    write_("meteor", ms);
    return mReply_(ms);
  }
  return { ok: false, error: "type" };
}

function meteorOp_(d) {
  MWHO = "all";
  const ms = meteorStore_(), now = Date.now(), op = String(d.op || "");
  if (op === "pause") { if (ms.phase === "run") { ms.acc += now - ms.since; ms.phase = "pause"; } }
  else if (op === "resume") { if (freeze_().on) return { ok: false, error: "freeze" }; if (ms.phase === "pause") { ms.phase = "run"; ms.since = now; } }
  else if (op === "star") { if (ms.phase !== "run") return { ok: false, error: "notrunning" }; ms.star = { id: (ms.star ? ms.star.id : 0) + 1, at: now }; }
  else if (op === "disc" || op === "loan") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const G = ms.g[g];
    if (op === "disc") { if (G.cur.disc >= DISC_MAX) return { ok: false, error: "max" }; G.cur.disc++; }
    else {
      const e = eco_(g, ms);
      if (e.loans > e.repaid) return { ok: false, error: "max" };   // قرض واحد حتى يُسدَّد
      if (wallet_(g, ms) >= LOAN) return { ok: false, error: "rich" };
      G.loans.push({ amt: LOAN, after: lastHarvest_().a });
    }
  } else if (op === "mission") {   // مهمّة الدرس: يبدؤها المعلّم أو ينهيها
    const id = String(d.mission || "");
    if (!id) ms.mission = null;
    else if (MISSIONS.indexOf(id) < 0) return { ok: false, error: "mission" };
    else { ms.missN = (ms.missN || 0) + 1; ms.mission = { key: ms.missN, id: id, at: now, done: {} }; }
  } else if (op === "reset") { write_("meteor", {}); return mReply_(meteorStore_()); }
  else return { ok: false, error: "op" };
  write_("meteor", ms);
  return mReply_(ms);
}


/* ---------------- «الحفريات»: محطة حفر بلا نهاية (٢ ديسمبر) ----------------
   جدار لكل مجموعة، طبقة بعد طبقة (كل طبقة متر، ٤ كتل). الصعوبة تزيد مع العمق، والثرى يكثر.
   ٣ معاول: ١ يكسر الصخر، ٢ الصخر والجليد، ٣ الصخر والجليد والحديد (الترقية بالمواد).
   السكربت وحده يعرف أنواع الكتل وصلابتها وما تُسقطه، والجهاز يرسل الضربات فقط.
   المعلّم يفتحها ويغلقها، وإيقاف «كاسر النيزك» (صلاة أو درس) يوقفها أيضًا. لا طاقة الآن (قرار صاحب المشروع لاحقًا). */
// حدّ السرعة: ١٤ ضربة في الثانية للمجموعة (الصفحة نفسها لا تسمح بأكثر من ٨ في الثانية للجهاز، فجهازان معًا لا يضيعان شيئًا)،
// ورصيد ٤٥ لدفعة الإرسال (الصفحة ترسل كل ثانيتين تقريبًا، فيتّسع الرصيد لتأخّر السكربت ٣–٤ ثوانٍ).
// ما يزيد على الرصيد لا يُحسب، ويُخبَر الجهاز بعدده (more) فيعيد إرساله بعد قليل، فلا تضيع ضربة.
const DIG_BLOCKS = 4, DIG_RATE = 8, DIG_BURST = 25, DIG_MAXHP = 1e6;   // م٦ (ج) (١٠ ديسمبر): ٨ ضربات في الثانية للمجموعة كلها (كانت ١٤)، فلا تفيد الأجهزة الزائدة
// م٦ (أ): حدّ لما يُحفر في الحصة الواحدة (الحصة = من «افتح الحفريات» إلى التي بعدها)، بقيمة الكريستالات (الخامة ثلث مادتها)
var DIG_SESSION_CAP = 25; const ORE_VAL = { rock: 1 / 3, ice: 1, iron: 2 / 3 };
// ق١٦: الخزانة الثانية «نيازك مدفونة» بعد اكتمال العيّنات الثماني
const METS = ["octahedrite", "pallasite", "mesosiderite", "carbonaceous", "achondrite", "eucrite", "lunar", "martian"];
// الترقية بالمواد، وأغلى (٣ ديسمبر): الثاني ١٢ صخرًا، والثالث ١٠ صخر + ٤ حديد + ٦ جليد
const PICKS = { 1: { power: 1, breaks: ["soil", "rock", "boulder", "sample", "capsule"] }, 2: { power: 1.5, breaks: ["soil", "rock", "boulder", "sample", "capsule", "ice"], cost: { rock: 12 } },
  3: { power: 2, breaks: ["soil", "rock", "boulder", "sample", "capsule", "ice", "iron"], cost: { rock: 10, iron: 4, ice: 6 } } };
// ق١٤: «عِرق حديد مكشوف» أليَن من الحديد، يكسره معول الصقيع
PICKS[2].breaks.push("ironv"); PICKS[3].breaks.push("ironv");
// «الخام» (٣ ديسمبر): الحفر يعطي خامًا، و«المصفاة» تنقّي كل ٣ خام إلى مادة واحدة في المخزن
const ORE_PER = 3;
// «الصخرة الكبيرة» (جلمود): لعبة توقيت. مؤشّر يتأرجح، والضربة في المنطقة الذهبية ×٣، والخضراء ×٢. تُسقط خامتين
const DIG_HP = { soil: 6, rock: 21, sample: 24, ice: 30, iron: 36, boulder: 80, capsule: 18, ironv: 30 };   // أصلب ١٫٥ مرة (٢ ديسمبر)
/* ٤ ديسمبر (بطلب صاحب المشروع: «كل الأفكار»):
   - كبسولات الكنز: كتلة خاصة في المتر ٣ من كل ٥ أمتار (ونفق الكبسولات يضيف أخرى في المتر ١). ما فيها يقرّره السكربت بدالة ثابتة:
     ٤٠٪ خام إضافي (٢–٣)، ٢٥٪ «معول ذهبي» ×٢ لـ٢٠ ثانية، ٢٠٪ عيّنة نادرة، ١٥٪ «فارغة، لكن فيها معلومة».
   - اختيار النفق مرة كل ٥ أمتار (قبل أول ضربة فيها): ١ نفق الصخر، ٢ نفق الجليد، ٣ نفق الكبسولات (كبسولتان وتراب أكثر). بلا اختيار: الطريق العادي.
   - حرارة المعول: كل ضربة محسوبة تسخّنه، وبعد DIG_QUAKE ضربة تصير الضربة التالية «زلزالًا» يكسر الكتلة كلها (لا الصخرة الكبيرة).
   - بئر الفصل: مجموع أعماق المجموعات، وكل WELL_STEP متر مرحلة جديدة: كبسولة هدية لكل مجموعة. */
const DIG_QUAKE_X = 10, DIG_QUAKE = 40, WELL_STEP = 40, GOLD_MS = 20000, CAP_FACTS_N = 12;
// عيّنات للجمع فقط (لا تدخل في البناء): واحدة كل ١٠ أمتار
const SAMPLES = ["quartz", "basalt", "granite", "obsidian", "hematite", "mica", "calcite", "chondrite"];
// FNV-1a ثم خلط murmur3 (fmix32)، فيتغيّر الناتج كله إن تغيّر حرف واحد (كانت الكتل الأربع في الطبقة متشابهة)
function digHash_(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// نوع الكتلة وصلابتها: ثابتان لكل (مجموعة، عمق، مكان)، يحسبهما السكربت وحده
// النفق المختار لهذا المتر (يُختار مرة كل ٥ أمتار): ٠ العادي
function digTun_(G, depth) { return G && G.tseg === Math.floor(depth / 5) ? G.tun : 0; }
// ق١٢ (ب) (١٠ ديسمبر): من ٥٠ مترًا عوالم جديدة لكل منها قاعدة: ٠ أعمدة البازلت (صخور كبيرة أكثر)، ١ كهف الصدى (كل ضربة خامسة مضاعفة)،
// ٢ بحيرة الجليد الأزرق (جليد أكثر)، ٣ عروق الحديد (حديد أكثر)، ٤ قلب الكوكب الدافئ (المعول يسخن مرّتين أسرع). ثم تتكرّر
function digRule_(depth) { const k = Math.floor(depth / 10); return k >= 5 ? (k - 5) % 5 : -1; }
function digBlock_(g, depth, i, tun) {
  if (depth % 10 === 9 && i === Math.floor(depth / 10) % DIG_BLOCKS) return { t: "sample", hp: Math.round(DIG_HP.sample * (1 + 0.08 * depth)) };
  // م٦ (د): نفق الكبسولات يضيف كبسولة ثانية في نصف مقاطعه فقط
  if ((depth % 5 === 3 || (tun === 3 && depth % 5 === 1 && digHash_(g + ":tc:" + Math.floor(depth / 5)) < 0.5)) && i === (depth * 3 + 1) % DIG_BLOCKS) return { t: "capsule", hp: Math.round(DIG_HP.capsule * (1 + 0.08 * depth)) };
  // تراب أكثر (٣٥٪ ويزيد ١٪ كل متر حتى ٦٠٪)، والحديد أندر (١٤٪ من غير التراب). نفق الصخر: صخر ٨٠٪، ونفق الجليد: جليد ٤٥٪، ونفق الكبسولات: تراب أكثر
  const rule = digRule_(depth);
  const r = digHash_(g + ":" + depth + ":" + i), soil = Math.min(tun === 3 ? 0.75 : 0.6, 0.35 + 0.01 * depth + (tun === 3 ? 0.15 : 0));   // م٦ (د): تراب أكثر بـ١٥٪
  let pr = tun === 1 ? 0.8 : tun === 2 ? 0.4 : 0.62, pi = tun === 1 ? 0.12 : tun === 2 ? 0.45 : 0.24;
  if (rule === 2) { pr -= 0.2; pi += 0.2; } else if (rule === 3) { pr -= 0.15; }
  let t = r < soil ? "soil" : r < soil + (1 - soil) * pr ? "rock" : r < soil + (1 - soil) * (pr + pi) ? "ice" : "iron";
  if (t === "rock" && digHash_(g + ":" + depth + ":" + i + ":b") < (rule === 0 ? 0.3 : 0.12)) t = "boulder";
  if (t === "iron" && digHash_(g + ":" + depth + ":" + i + ":v") < 0.35) t = "ironv";   // ق١٤
  return { t: t, hp: Math.round(DIG_HP[t] * (1 + 0.08 * depth)) };
}
function cleanDigG_(o) {
  o = o || {};
  const L = {}, U = {}, R = {};   // loot: الخام المحفور، ref: ما نُقّي منه (مواد في المخزن)، used: ما صُرف على المعاول
  ["rock", "iron", "ice"].forEach(k => { L[k] = n_((o.loot || {})[k], 99999); U[k] = n_((o.used || {})[k], 9999); R[k] = Math.min(n_((o.ref || {})[k], 9999), Math.floor(L[k] / ORE_PER)); });
  const dmg = []; for (let i = 0; i < DIG_BLOCKS; i++) dmg.push(Math.max(0, Math.min(DIG_MAXHP, Number((o.dmg || [])[i]) || 0)));
  return { depth: n_(o.depth, 9999), dmg: dmg, pick: Math.max(1, Math.min(3, n_(o.pick, 3) || 1)), loot: L, ref: R, used: U,
    samples: (Array.isArray(o.samples) ? o.samples : []).filter((x, i, a) => SAMPLES.indexOf(x) >= 0 && a.indexOf(x) === i),
    hits: n_(o.hits, 1e9), at: Number(o.at) || 0, credit: Math.max(0, Math.min(DIG_BURST, Number(o.credit) || 0)),
    vu: n_(o.vu, 1e6), vb: n_(o.vb, 1e6),   // ضربات الطبقة الحالية، وكم منها بمكافأة (العِرق أو التوقيت)
    tun: Math.max(0, Math.min(3, n_(o.tun, 3))), tseg: o.tseg == null || o.tseg === -1 ? -1 : n_(o.tseg, 9999),   // النفق المختار ولأيّ ٥ أمتار
    heat: n_(o.heat, DIG_QUAKE), gold: Number(o.gold) || 0,   // حرارة المعول، ونهاية «المعول الذهبي»
    capN: n_(o.capN, 1e6), gift: n_(o.gift, 999), giftN: n_(o.giftN, 1e6),   // الكبسولات المفتوحة، وكبسولات الهدية الباقية
    last: o.last && typeof o.last === "object" ? cleanCap_(o.last) : null,   // آخر كبسولة فُتحت (تراها كل أجهزة المجموعة)
    sess: n_(o.sess, 1e6), sv: Math.max(0, Math.min(999, Number(o.sv) || 0)),   // م٦ (أ): الحصة، وقيمة ما حُفر فيها
    lamp: Number(o.lamp) || 0,   // ق١٥: نهاية «مصباح المنجم»
    mets: (Array.isArray(o.mets) ? o.mets : []).filter((x, i, a) => METS.indexOf(x) >= 0 && a.indexOf(x) === i) };   // ق١٦
}
function cleanCap_(c) {
  return { n: n_(c.n, 1e6), k: ["ore", "gold", "sample", "fact", "cool", "lamp", "well", "met"].indexOf(c.k) >= 0 ? c.k : "fact", mat: ["rock", "ice", "iron"].indexOf(c.mat) >= 0 ? c.mat : "", amt: n_(c.amt, 9),
    s: SAMPLES.indexOf(c.s) >= 0 || METS.indexOf(c.s) >= 0 ? c.s : "", f: n_(c.f, CAP_FACTS_N - 1), gift: !!c.gift };
}
function cleanDig_(o) { o = o || {}; const g = {}; GIDS.forEach(k => { g[k] = cleanDigG_((o.g || {})[k]); }); return { open: !!o.open, g: g, wst: n_(o.wst, 1e5), wat: Number(o.wat) || 0, sess: n_(o.sess, 1e6), wbonus: n_(o.wbonus, 1e5) }; }
function digStore_() { return cleanDig_(read_("dig")); }
// paused: «إيقاف السباق» في كاسر النيزك (صلاة أو درس) يوقف الحفريات أيضًا
function publicDig_(D, ms) {
  D = D || digStore_(); ms = ms || read_("meteor") || {};
  const depth = {};
  let sum = 0;
  GIDS.forEach(g => { depth[g] = D.g[g].depth; sum += D.g[g].depth; }); sum += D.wbonus;
  const lim = {}; GIDS.forEach(g => { const G = D.g[g]; lim[g] = G.sess === D.sess ? Math.round(G.sv * 10) / 10 : 0; });
  return { open: D.open, paused: ms.phase === "pause", depth: depth, well: { sum: sum, st: D.wst, step: WELL_STEP, at: D.wat }, cap: DIG_SESSION_CAP, today: lim, fz: freeze_() };
}
// بئر الفصل: كل WELL_STEP متر من مجموع الأعماق مرحلة، ومع كل مرحلة كبسولة هدية لكل مجموعة (لا تتكرّر إن نقص المجموع ثم عاد)
function digWell_(D, now) {
  let sum = D.wbonus; GIDS.forEach(g => { sum += D.g[g].depth; });
  const st = Math.floor(sum / WELL_STEP);
  if (st > D.wst) { const k = st - D.wst; GIDS.forEach(g => { D.g[g].gift = Math.min(999, D.g[g].gift + k); }); D.wst = st; D.wat = now; return k; }
  return 0;
}
// ما في الكبسولة: ثابت لكل (مجموعة، مفتاح)، فلا يُغيَّر بإعادة المحاولة
// ق١٥ (١٠ ديسمبر): أدوات المنجم: خام ٢٥٪، معول ذهبي ٢٠٪، عيّنة ٢٠٪، «حجر التبريد» ١٠٪ (زلزال فوري)، «مصباح المنجم» ٨٪ (كل ضربة على العِرق ١٥ ثانية)،
// «حجر للبئر» ٧٪ (+٣ أمتار لبئر الفصل)، ومعلومة ١٠٪
function digCapOpen_(g, G, key, now, gift, D) {
  const r = digHash_(g + ":cap:" + key), r2 = digHash_(g + ":cap2:" + key);
  const c = { n: ++G.capN, k: "fact", mat: "", amt: 0, s: "", f: Math.floor(r2 * CAP_FACTS_N) % CAP_FACTS_N, gift: !!gift };
  if (r < 0.25) { c.k = "ore"; c.mat = r2 < 0.6 ? "rock" : r2 < 0.85 ? "ice" : "iron"; c.amt = 2 + (digHash_(g + ":cap3:" + key) < 0.5 ? 1 : 0); }
  else if (r < 0.45) { c.k = "gold"; G.gold = Math.max(G.gold, now) + GOLD_MS; }
  else if (r < 0.65) {
    const s = SAMPLES.filter(x => G.samples.indexOf(x) < 0)[0];
    if (s) { c.k = "sample"; c.s = s; G.samples.push(s); }
    else { const m = METS.filter(x => G.mets.indexOf(x) < 0)[0]; if (m) { c.k = "met"; c.s = m; G.mets.push(m); } else { c.k = "ore"; c.mat = "rock"; c.amt = 3; } }
  }
  else if (r < 0.75) { c.k = "cool"; G.heat = DIG_QUAKE; }
  else if (r < 0.83) { c.k = "lamp"; G.lamp = Math.max(G.lamp, now) + 15000; }
  else if (r < 0.90) { c.k = "well"; if (D) { D.wbonus += 3; digWell_(D, now); } }
  if (c.k === "ore") G.loot[c.mat] += c.amt;
  G.last = c;
  return c;
}
function digNewLayer_(G) { G.dmg = G.dmg.map(() => 0); G.vu = 0; G.vb = 0; }
// اختيار النفق متاح مرة لكل ٥ أمتار، قبل أول ضربة فيها
function digTunAsk_(G) { return G.tseg !== Math.floor(G.depth / 5) && G.vu === 0 && G.dmg.every(x => !x); }
// طبقة كلها أصلب من المعول (مثل جليد وحديد بالمعول الأول) تُتجاوز وحدها إلى المتر التالي
function digLeft_(g, G) { let left = 0; for (let k = 0; k < DIG_BLOCKS; k++) { const b = digBlock_(g, G.depth, k, digTun_(G, G.depth)); if (PICKS[G.pick].breaks.indexOf(b.t) >= 0 && G.dmg[k] < b.hp) left++; } return left; }
function digSkip_(g, G) { let n = 0; while (!digLeft_(g, G) && n < 50) { G.depth++; digNewLayer_(G); n++; } return n; }
function digState_(g, D, now) {
  const G = D.g[g], blocks = [];
  for (let i = 0; i < DIG_BLOCKS; i++) { const b = digBlock_(g, G.depth, i, digTun_(G, G.depth)); blocks.push({ t: b.t, hp: b.hp, dmg: Math.min(b.hp, G.dmg[i]), can: PICKS[G.pick].breaks.indexOf(b.t) >= 0 }); }
  const ore = {}; ["rock", "iron", "ice"].forEach(k => { ore[k] = G.loot[k] - ORE_PER * G.ref[k]; });
  const today = G.sess === D.sess ? G.sv : 0;
  return { depth: G.depth, pick: G.pick, blocks: blocks, loot: G.loot, ore: ore, ref: G.ref, samples: G.samples, mets: G.mets, vu: G.vu, vb: G.vb,
    today: Math.round(today * 10) / 10, cap: DIG_SESSION_CAP, full: today >= DIG_SESSION_CAP, lampMs: Math.max(0, G.lamp - (now || Date.now())), rule: digRule_(G.depth),
    tun: digTun_(G, G.depth), tunAsk: digTunAsk_(G), heat: G.heat, quake: DIG_QUAKE, goldMs: Math.max(0, G.gold - (now || Date.now())), gift: G.gift, last: G.last };
}
// المكافأة: ١ العِرق اللامع (×٢) على كتلة غير الثرى والصخرة الكبيرة، و١ أو ٢ على الصخرة الكبيرة (الأخضر ×٢، الذهبي ×٣).
// ولا تزيد ضربات المكافأة على نصف ضربات الطبقة (مجموعها، لا كل دفعة وحدها)، فالنتيجة لا تتغيّر بتقسيم الدفعات، والصفحة تحسبها مثله.
function digMult_(t, v) {
  if (t === "boulder") return v === 2 ? 3 : v === 1 ? 2 : 1;
  return v === 1 && t !== "soil" ? 2 : 1;
}
function digPlay_(type, g, d) {
  const D = digStore_(), G = D.g[g], now = Date.now(), ms = read_("meteor") || {};
  const reply = (extra, noEco) => { const o = Object.assign({ ok: true, dig: digState_(g, D, now), digPub: publicDig_(D, ms), now: now }, extra || {}); if (!noEco) o.eco = eco_(g, meteorStore_()); return o; };
  if (base_(g).built.indexOf("solar") < 0) return Object.assign(reply(), { ok: false, error: "locked" });
  if (digSkip_(g, G)) write_("dig", D);
  if (type === "djoin") return reply();
  if (type === "drefine") {   // المصفاة: ٣ خام ← مادة واحدة (كل مادة بزرّها). و«all»: عربة المنجم تنقّي كل ما فيها دفعة واحدة
    const k = String(d.mat || "");
    if (k === "all") {
      const done = { rock: 0, ice: 0, iron: 0 };
      ["rock", "iron", "ice"].forEach(m => { while (G.loot[m] - ORE_PER * G.ref[m] >= ORE_PER && done[m] < 999) { G.ref[m]++; done[m]++; } });
      if (!done.rock && !done.ice && !done.iron) return Object.assign(reply(), { ok: false, error: "ore" });
      write_("dig", D);
      return reply({ refined: "all", done: done });
    }
    if (["rock", "iron", "ice"].indexOf(k) < 0) return Object.assign(reply(), { ok: false, error: "bad" });
    if (G.loot[k] - ORE_PER * G.ref[k] < ORE_PER) return Object.assign(reply(), { ok: false, error: "ore" });
    G.ref[k]++;
    write_("dig", D);
    return reply({ refined: k });
  }
  if (type === "dtun") {   // اختيار النفق (مرة كل ٥ أمتار، قبل أول ضربة فيها)
    const t = Math.round(Number(d.tun) || 0);
    if (!(t >= 1 && t <= 3) || !digTunAsk_(G)) return Object.assign(reply(), { ok: false, error: "bad" });
    if (t === 2 && G.pick < 2) return Object.assign(reply(), { ok: false, error: "pick" });   // م١٨: نفق الجليد لمن يكسر الجليد
    G.tun = t; G.tseg = Math.floor(G.depth / 5);
    digSkip_(g, G);
    write_("dig", D);
    return reply({ tunnel: t });
  }
  if (type === "dcap") {   // كبسولة الهدية من «بئر الفصل»
    if (G.gift < 1) return Object.assign(reply(), { ok: false, error: "nogift" });
    G.gift--; G.giftN++;
    const c = digCapOpen_(g, G, "gift:" + G.giftN, now, true, D);
    write_("dig", D);
    return reply({ cap: c }, c.k !== "ore");
  }
  if (type === "dpick") {
    const lv = Math.round(Number(d.lv) || 0);
    if (lv !== G.pick + 1 || !PICKS[lv]) return Object.assign(reply(), { ok: false, error: "bad" });
    const inv = eco_(g, meteorStore_()).inv, cost = PICKS[lv].cost;
    if (Object.keys(cost).some(k => (inv[k] || 0) < cost[k])) return Object.assign(reply(), { ok: false, error: "mats" });
    Object.keys(cost).forEach(k => { G.used[k] += cost[k]; });
    G.pick = lv;
    digSkip_(g, G);
    write_("dig", D);
    return reply();
  }
  // dhit: { depth, hits: [[مكان الكتلة, 0 عادية | 1 العِرق ×٢ أو الأخضر على الصخرة الكبيرة ×٢ | 2 الذهبي على الصخرة الكبيرة ×٣], …] }
  if (!D.open) return Object.assign(reply(null, true), { ok: false, error: "closed" });
  if (ms.phase === "pause") return Object.assign(reply(null, true), { ok: false, error: "paused" });
  if (typeof d.depth !== "number" || d.depth !== G.depth) return Object.assign(reply(null, true), { ok: false, error: "stale" });
  if (G.sess !== D.sess) { G.sess = D.sess; G.sv = 0; }   // م٦ (أ): حصة جديدة
  if (G.sv >= DIG_SESSION_CAP) return Object.assign(reply(null, true), { ok: false, error: "cap" });
  const hits = (Array.isArray(d.hits) ? d.hits : []).slice(0, 60);
  G.credit = Math.min(DIG_BURST, (G.at ? G.credit + (now - G.at) / 1000 * DIG_RATE : DIG_BURST));
  G.at = now;
  const P = PICKS[G.pick], got = { rock: 0, ice: 0, iron: 0 }, found = [];
  let used = 0, layers = 0, j = 0, quakes = 0, cap = null;
  for (; j < hits.length && G.credit >= 1; j++) {
    const h = Array.isArray(hits[j]) ? hits[j] : [], i = h[0], v = h[1] === 1 || h[1] === 2 || h[1] === 3 ? h[1] : 0;
    // المعول الذهبي: الضربة التي ضُربت وهو يعمل (بمهلة ٥ ثوانٍ لتأخّر الإرسال) أقوى مرّتين
    const gp = h[2] === 1 && G.gold > 0 && now < G.gold + 5000 ? 2 : 1;
    if (!(Number.isInteger(i) && i >= 0 && i < DIG_BLOCKS)) continue;
    G.credit -= 1; used++;
    const b = digBlock_(g, G.depth, i, digTun_(G, G.depth));
    if (P.breaks.indexOf(b.t) < 0 || G.dmg[i] >= b.hp) continue;   // كتلة أصلب من المعول، أو مكسورة
    if (digTunAsk_(G)) { G.tseg = Math.floor(G.depth / 5); G.tun = 0; }   // م١٨: أول ضربة في المقطع تختار «الطريق العادي»
    G.vu++;
    const rule = digRule_(G.depth), lamp = G.lamp > 0 && now < G.lamp + 5000 && b.t !== "soil" && b.t !== "boulder";
    if (v === 3 && G.heat >= DIG_QUAKE && b.t !== "boulder") { G.dmg[i] = Math.min(b.hp, G.dmg[i] + P.power * DIG_QUAKE_X * gp); G.heat = 0; quakes++; }   // م٦ (ب): الزلزال يُحسب كأنه ١٠ ضربات، لا كسر الكتلة كلها
    else {
      let mult = digMult_(b.t, v === 3 ? 0 : v);
      if (mult > 1 && !(lamp && v === 1)) { if (G.vb < Math.ceil(G.vu / 2)) G.vb++; else mult = 1; }   // ق١٥: المصباح يجعل كل ضربة على العِرق بلا حدّ
      if (rule === 1 && G.vu % 5 === 0) mult *= 2;   // كهف الصدى
      G.dmg[i] = Math.min(b.hp, G.dmg[i] + P.power * mult * gp);
      G.heat = Math.min(DIG_QUAKE, G.heat + (rule === 4 ? 2 : 1));
    }
    if (G.dmg[i] >= b.hp) {   // انكسرت: ما تُسقطه
      const sv0 = G.loot.rock * ORE_VAL.rock + G.loot.ice * ORE_VAL.ice + G.loot.iron * ORE_VAL.iron;
      if (b.t === "boulder") { G.loot.rock += 2; got.rock += 2; }
      else if (b.t === "rock") { G.loot.rock += 1; got.rock += 1; }
      else if (b.t === "ice" || b.t === "iron") { G.loot[b.t] += 1; got[b.t] += 1; }
      else if (b.t === "ironv") { G.loot.iron += 1; got.iron += 1; }
      else if (b.t === "sample") {
        const s = SAMPLES.filter(x => G.samples.indexOf(x) < 0)[0];
        if (s) { G.samples.push(s); found.push(s); }
        else { const m = METS.filter(x => G.mets.indexOf(x) < 0)[0]; if (m) { G.mets.push(m); found.push(m); } else { G.loot.rock += 2; got.rock += 2; } }   // ق١٦
      }
      else if (b.t === "capsule") { cap = digCapOpen_(g, G, G.depth + ":" + i, now, false, D); if (cap.k === "ore") got[cap.mat] += cap.amt; }
      G.sv += G.loot.rock * ORE_VAL.rock + G.loot.ice * ORE_VAL.ice + G.loot.iron * ORE_VAL.iron - sv0;
    }
    // اكتملت الطبقة: كل ما يكسره المعول انكسر ← المتر التالي (وما بقي في الدفعة كان للطبقة القديمة)
    if (!digLeft_(g, G)) { G.depth++; layers++; digNewLayer_(G); digSkip_(g, G); j = hits.length; break; }
    if (G.sv >= DIG_SESSION_CAP) { j++; break; }   // م٦ (أ): امتلأت حصة اليوم
  }
  G.hits += used;
  const well = layers ? digWell_(D, now) : 0;
  write_("dig", D);
  const more = hits.length - j;   // ضربات لم يتّسع لها الرصيد: يعيدها الجهاز بعد قليل
  return reply({ got: got, found: found, layers: layers, used: used, more: more, seq: Number(d.seq) || 0, quakes: quakes, cap: cap, well: well }, !(got.rock || got.ice || got.iron) && !found.length && !cap);
}
// المعلّم: «إعادة الحفريات» لمجموعة. يبدأ جدارها من جديد، ويُزال من المخزن ما بقي فيه من المحفور فقط:
// ما بُني منه أو رُقّي به يبقى محسوبًا، فلا يصير المخزن بالسالب (دَين خفيّ يأكل ما يُحفر بعده)
function digReset_(g) {
  const D = digStore_(), G = D.g[g], raw = eco_(g, meteorStore_()).raw, N = cleanDigG_({});
  ["rock", "iron", "ice"].forEach(k => {
    const net = G.ref[k] - G.used[k];                           // ما أضافته المصفاة إلى المخزن
    const keep = net > 0 ? net - Math.min(net, Math.max(0, raw[k])) : net;   // ما لا يُزال لأنه صُرف
    N.used[k] = G.used[k]; N.ref[k] = Math.max(0, G.used[k] + keep); N.loot[k] = ORE_PER * N.ref[k];   // والخام الباقي يُزال
  });
  N.gift = G.gift; N.giftN = G.giftN; N.capN = G.capN;   // كبسولات الهدية من «بئر الفصل» تبقى
  D.g[g] = N;
  write_("dig", D);
}

/* ---------------- م٨: «إيقاف كل الأجهزة» ---------------- */
// ستار هادئ على شاشات الطلاب (المعلّم يتكلّم، أو وقت الصلاة ومكانها). يوقف سباق النيزك والحفر، ويقف وقت سؤال المسابقة وأدوار «أربعة في صفّ»
function freeze_() { const f = read_("freeze") || {}; return { on: !!f.on, kind: f.kind === "prayer" ? "prayer" : "talk", place: cleanName_(f.place || ""), at: Number(f.at) || 0, lesson: Number((read_("lesson") || {}).at) || 0 }; }
function setFreeze_(on, kind, place) {
  const f = read_("freeze") || {}, now = Date.now();
  kind = kind === "prayer" ? "prayer" : "talk";
  if (on) {
    if (f.on) { f.kind = kind; f.place = cleanName_(place || ""); write_("freeze", f); return; }
    const o = { on: true, kind: kind, place: cleanName_(place || ""), at: now };
    const Q = quizStore_(), R = Q.run;
    if (R.phase === "q" && !qzClosed_(Q, R.i, now)) o.q = R.i;
    const t = c4Turn_(Q, now);
    if (t && t.k < t.order.length) { c4Advance_(Q, now, false); const u = c4Turn_(Q, now); if (u && u.k < u.order.length) { Q.c4.t[u.i] = { order: u.order, k: u.k, at: u.at }; o.c4 = u.i; write_("quiz", Q); } }
    const ms = meteorStore_();
    if (ms.phase === "run") { ms.acc += now - ms.since; ms.phase = "pause"; write_("meteor", ms); o.meteor = true; }
    write_("freeze", o);
    return;
  }
  if (!f.on) return;
  const dt = now - (Number(f.at) || now);
  write_("freeze", { on: false });
  const Q = quizStore_(), R = Q.run;
  let ch = false;
  if (f.q != null && R.phase === "q" && R.i === f.q) { Q.run.at += dt; Q.run.until += dt; ch = true; }
  if (f.c4 != null && Q.c4.t[f.c4]) { Q.c4.t[f.c4].at += dt; ch = true; }
  if (ch) write_("quiz", Q);
  const ms = meteorStore_();
  if (f.meteor && ms.phase === "pause") { ms.phase = "run"; ms.since = now; write_("meteor", ms); }
}

/* ---------------- ق١٩: «ختام الحصّة» وبطاقة كل مجموعة ---------------- */
const LESSON_SHOW = 3 * 3600 * 1000;   // تبقى البطاقة ظاهرة للطلاب ٣ ساعات
function lessonSnap_() {
  const D = digStore_(), ms = meteorStore_(), pub = read_("public") || {}, hv = harvestTotals_(), out = {};
  GIDS.forEach(g => {
    const e = eco_(g, ms);
    out[g] = { depth: D.g[g].depth, caps: D.g[g].capN, built: base_(g).built.slice(), met: ms.g[g].done,
      crys: (Number((pub.earned || {})[g]) || 0) + (hv[g] || 0) + e.quiz + e.bonus };
  });
  return out;
}
function lessonCards_(from, to) {
  const out = {};
  GIDS.forEach(g => {
    const a = from[g] || {}, b = to[g];
    out[g] = { depth: Math.max(0, b.depth - (a.depth || 0)), caps: Math.max(0, b.caps - (a.caps || 0)), met: Math.max(0, b.met - (a.met || 0)),
      built: b.built.filter(u => (a.built || []).indexOf(u) < 0), crys: Math.max(0, b.crys - (a.crys || 0)) };
  });
  return out;
}
function publicLesson_() {
  const L = read_("lesson") || {};
  return { start: Number(L.start) || 0, at: Number(L.at) || 0, cards: L.cards && Date.now() - L.at < LESSON_SHOW ? L.cards : null };
}
function lessonOp_(d) {
  const op = String(d.op || ""), now = Date.now(), L = read_("lesson") || {};
  if (op === "start") { write_("lesson", { start: now, base: lessonSnap_() }); return Object.assign(publicData_("all"), { ok: true }); }
  if (op !== "end") return { ok: false, error: "op" };
  setFreeze_(false);
  const h = harvestStore_().live;
  if (h && h.running) harvestOp_({ op: "stop" });
  const D = digStore_(); if (D.open) { D.open = false; write_("dig", D); }
  const R = quizStore_().run;
  if (R.phase === "q" || R.phase === "lobby") quizOp_({ op: "end" });
  const ms = meteorStore_(); if (ms.phase === "run") { ms.acc += now - ms.since; ms.phase = "pause"; write_("meteor", ms); }
  const snap = lessonSnap_();
  write_("lesson", { start: 0, at: now, base: snap, cards: L.base ? lessonCards_(L.base, snap) : null });
  return Object.assign(publicData_("all"), { ok: true });
}

/* ---------------- ق٢٥: سجلّ أفعال المعلّم مع «تراجع» ---------------- */
const LOG_MAX = 20;
const GNAMES = { g1: "الشهاب", g2: "المجرّة", g3: "النيزك", g4: "السديم" };
const gName_ = g => GNAMES[g] || g;
function addLog_(text, undo) {
  const L = read_("log") || [];
  L.unshift({ id: newId_().slice(0, 8), at: Date.now(), text: text, u: undo });
  write_("log", L.slice(0, LOG_MAX));
}
function publicLog_() { return (read_("log") || []).map(x => ({ id: x.id, at: x.at, text: x.text, done: !!x.done })); }
function undo_(d) {
  const L = read_("log") || [], x = L.filter(e => e.id === d.id)[0];
  if (!x || x.done) return { ok: false, error: "gone" };
  const u = x.u || {}, g = u.g, changed = { ok: false, error: "changed" };
  if (u.k === "crys") { const B = read_("bonus") || {}; B[g] = (Number(B[g]) || 0) - u.n; write_("bonus", B); }
  else if (u.k === "mat") { const m = matStore_(g); Object.keys(u.adj).forEach(k => { m.adj[k] = (m.adj[k] || 0) - u.adj[k]; }); write_("mat:" + g, m); }
  else if (u.k === "meteor") {
    const ms = meteorStore_(), now = Date.now();
    if (u.phase === "run") { if (freeze_().on) return { ok: false, error: "freeze" }; if (ms.phase === "pause") { ms.phase = "run"; ms.since = now; } }
    else if (ms.phase === "run") { ms.acc += now - ms.since; ms.phase = "pause"; }
    write_("meteor", ms);
  } else if (u.k === "disc") { const ms = meteorStore_(); if (ms.g[g].cur.disc < 1) return changed; ms.g[g].cur.disc--; write_("meteor", ms); }
  else if (u.k === "loan") { const ms = meteorStore_(); if (!ms.g[g].loans.length) return changed; ms.g[g].loans.pop(); write_("meteor", ms); }
  else if (u.k === "pick") {
    const D = digStore_(), G = D.g[g], inv = eco_(g, meteorStore_()).inv;
    if (G.pick !== 1 || Object.keys(u.used).some(k => (inv[k] || 0) < u.used[k] - (G.used[k] || 0))) return changed;
    G.pick = u.pick; G.used = u.used; write_("dig", D);
  } else if (u.k === "dig") { const D = digStore_(); D.open = !!u.open; write_("dig", D); }
  else if (u.k === "ship") write_("ship", { on: !!u.on });
  else if (u.k === "hv") {
    const h = harvestStore_(), H = h.live;
    if (!H || !H.running || H.start !== u.start || JSON.stringify((H.paused || {})[g] || []) !== JSON.stringify(u.after)) return changed;
    H.paused[g] = u.list; write_("harvest", h);
  } else if (u.k === "base") {
    const b = base_(g);
    if (JSON.stringify([b.built, b.name, b.emblem]) !== u.after) return changed;
    b.built = u.was.built; b.name = u.was.name; b.emblem = u.was.emblem; write_("base:" + g, b);
  } else if (u.k === "refund") {
    const b = base_(g);
    if (b.built.length || JSON.stringify(matStore_(g)) !== u.after) return changed;
    b.built = u.built; write_("base:" + g, b); write_("mat:" + g, u.mat);
    if (u.launch) { const La = read_("launch") || {}; La[g] = u.launch; write_("launch", La); }
  } else if (u.k === "unlaunch") {
    const La = read_("launch") || {}, m = matStore_(g);
    if (La[g]) return changed;
    La[g] = u.launch; write_("launch", La); m.fuelUsed = u.fuelUsed; write_("mat:" + g, m);
  } else return { ok: false, error: "op" };
  x.done = true; write_("log", L);
  return Object.assign(publicData_("all"), { ok: true });
}

/* ---------------- جدول «تقييم الفصل» ---------------- */

function classSheet_() {
  return SpreadsheetApp.openById(classSheetId_()).getSheetByName(CLASS_TAB);
}

// أسماء الطلاب (H) ومجموعاتهم (G). لا تُرسَل إلا للمعلّم. من لم تُعرف مجموعته يُرسل معه ما كُتب في G.
function roster_() {
  const sh = classSheet_(), n = sh.getLastRow() - FIRST_ROW + 1;
  if (n < 1) return [];
  return sh.getRange(FIRST_ROW, GROUP_COL, n, 2).getValues()
    .filter(r => String(r[1]).trim())
    .map(r => {
      const gt = String(r[0]).trim(), g = GROUP_IDS[gt] || "";
      return g ? { name: String(r[1]).trim(), group: g } : { name: String(r[1]).trim(), group: "", groupText: gt.slice(0, 30) };
    });
}

// يكتب درجات كل طالب في صفّه (يُطابَق بالاسم في العمود H). الصفوف التي لا تطابق اسمًا تبقى كما هي.
function writeReport_(rows) {
  const sh = classSheet_(), n = sh.getLastRow() - FIRST_ROW + 1;
  if (n < 1) return;
  const byName = {};
  rows.forEach(r => { if (r && r.name) byName[String(r.name).trim()] = r; });
  const names = sh.getRange(FIRST_ROW, NAME_COL, n, 1).getValues();
  let runStart = -1, run = [];
  const flush = () => { if (run.length) sh.getRange(FIRST_ROW + runStart, 2, run.length, 5).setValues(run); runStart = -1; run = []; };
  names.forEach(([nm], i) => {
    const r = byName[String(nm).trim()];
    if (!r) { flush(); return; }
    if (runStart < 0) runStart = i;
    run.push([num_(r.rank), num_(r.total), num_(r.res), num_(r.mor), num_(r.att)]);   // B C D E F
  });
  flush();
  sh.getRange(FIRST_ROW - 1, 2, 1, 5).setValues([["الترتيب", "المجموع /٤٥", "نتائج المجموعة /١٥", "الانضباط /١٥", "الحضور /١٥"]]);
}

function num_(v) { const x = Number(v); return isFinite(x) ? x : ""; }

/* ---------------- أدوات ---------------- */

function cleanPublic_(p) {
  const earned = {}, sizes = {};
  GIDS.forEach(g => { earned[g] = Math.max(0, Math.min(1000, Math.round(Number((p.earned || {})[g]) || 0)));
    sizes[g] = Math.max(0, Math.min(30, Math.round(Number((p.sizes || {})[g]) || 0))); });
  return {
    open: (Array.isArray(p.open) ? p.open : []).slice(0, 10).map(v => v !== false),
    titles: (Array.isArray(p.titles) ? p.titles : []).slice(0, 10).map(t => String(t || "").slice(0, 40)),
    earned: earned,
    sizes: sizes   // عدد أفراد كل مجموعة (لتدوير الأدوار في «كاسر النيزك»)، بلا أسماء
  };
}

// ذاكرة لكل طلب: يُقرأ جدول البيانات مرة واحدة في الطلب بدل قراءة لكل مفتاح
let RC = null;
function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName("data");
  if (!sh) {
    sh = ss.insertSheet("data");
    sh.getRange(1, 1, 1, 3).setValues([["المفتاح", "القيمة", "آخر تحديث"]]).setFontWeight("bold");
    sh.setColumnWidth(2, 600);
  }
  return sh;
}
function cache_() {
  if (RC) return RC;
  const sh = sheet_(), n = sh.getLastRow(), rows = {}, vals = {};
  if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach((r, i) => { if (r[0] !== "" && !(r[0] in rows)) { rows[r[0]] = i + 2; vals[r[0]] = r[1]; } });
  RC = { sh: sh, rows: rows, vals: vals, last: Math.max(n, 1) };
  return RC;
}

function read_(key) {
  const c = cache_();
  if (!(key in c.rows)) return null;
  try { return JSON.parse(c.vals[key]); } catch (x) { return null; }
}

function write_(key, value) {
  const c = cache_(), json = JSON.stringify(value);
  let r = c.rows[key];
  if (!r) { r = ++c.last; c.rows[key] = r; c.sh.getRange(r, 1).setValue(key); }
  c.sh.getRange(r, 2, 1, 2).setValues([[json, new Date()]]);
  c.vals[key] = json;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * للتجربة من المحرّر: اختر checkSheet من القائمة أعلى المحرّر واضغط Run (تشغيل).
 * أول مرة يطلب Google الإذن بفتح جدول «تقييم الفصل»؛ وافق. ثم يكتب في السجلّ عدد الطلاب ومجموعاتهم.
 */
function checkSheet() {
  const r = roster_();
  const count = {};
  r.forEach(x => { count[x.group || "بلا مجموعة"] = (count[x.group || "بلا مجموعة"] || 0) + 1; });
  Logger.log("عدد الطلاب: " + r.length + " — " + JSON.stringify(count));
  Logger.log("أول اسم: " + (r[0] ? r[0].name : "لا يوجد"));
}
