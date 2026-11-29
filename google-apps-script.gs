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
const ORDER = ["pad", "solar", "tank", "dome", "antenna", "lab", "scope", "tower", "sat", "beacon"];
const COSTS = { pad: 13, solar: 16, tank: 19, dome: 21, antenna: 24, lab: 27, scope: 29, tower: 34, sat: 43, beacon: 54 };
const YIELDS = { pad: 2, solar: 3, tank: 3, dome: 4, antenna: 4, lab: 5, scope: 5, tower: 6, sat: 7, beacon: 8 };
const EMBLEMS = ["star", "comet", "galaxy", "diamond", "crescent", "ringed", "bolt"];
const NAME_MAX = 24, N_ACT = 5;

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
  return out_(publicData_());
}

function publicData_() {
  const bases = {};
  GIDS.forEach(g => { bases[g] = base_(g); });
  return { ok: true, public: read_("public") || null, bases: bases, harvest: publicHarvest_(),
    prices: COSTS, yields: YIELDS, order: ORDER, now: Date.now() };
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: "json" }); }
  if (!d || typeof d !== "object") return out_({ ok: false, error: "json" });
  const lock = LockService.getScriptLock();
  try { lock.waitLock(15000); } catch (x) { return out_({ ok: false, error: "busy" }); }
  try {
    return out_(handle_(d));
  } finally {
    lock.releaseLock();
  }
}

function handle_(d) {
  const type = String(d.type || "");

  /* ---- المعلّم: الدخول بكلمة السر (في جسم الطلب، لا في الرابط) ---- */
  if (type === "login") return login_(d.pass);

  /* ---- الطلاب: ورشة البناء ---- */
  if (type === "unlock" || type === "build" || type === "style") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const teacher = !!d.token && checkToken_(d.token);
    if (!teacher) {
      const c = codeCheck_(g, d.code);
      if (c !== "ok") return { ok: false, error: c };
    }
    if (type === "unlock") return { ok: true, base: base_(g) };
    if (type === "build") return build_(g, d);
    return style_(g, d);
  }
  if (type === "base") return { ok: false, error: "old" };   // نسخة قديمة من صفحة الطالب كانت ترسل القائمة كلها

  /* ---- كل ما بعد هذا للمعلّم فقط، بالتذكرة ---- */
  if (!checkToken_(d.token)) return { ok: false, error: "token" };

  if (type === "logout") { PropertiesService.getScriptProperties().deleteProperty("tok_" + d.token); return { ok: true }; }

  if (type === "load") {
    let roster = null, rosterError = "";
    try { roster = roster_(); } catch (x) { rosterError = String(x && x.message || x).slice(0, 200); }
    const st = grades_();
    const res = Object.assign(publicData_(), { roster: roster, rosterError: rosterError, codes: GROUP_CODES,
      rev: st.rev, epoch: st.epoch, changes: since_(st, 0) });
    if (!Object.keys(st.m).length) res.legacy = read_("grades");   // درجات محفوظة بالطريقة القديمة، تنقلها اللوحة مرة واحدة
    return res;
  }

  if (type === "poll") {
    const st = grades_();
    const since = st.epoch === d.epoch ? Number(d.since) || 0 : 0;
    return Object.assign(publicData_(), { rev: st.rev, epoch: st.epoch, full: since === 0, changes: since_(st, since) });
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

  if (type === "harvest") return harvestOp_(d);

  if (type === "baseSet") {
    const g = String(d.group || "");
    if (!GROUP_CODES[g]) return { ok: false, error: "group" };
    const b = base_(g);
    if (Array.isArray(d.built)) b.built = d.built.filter((x, i, a) => COSTS[x] != null && a.indexOf(x) === i);
    if (d.resetStyle) { b.name = ""; b.emblem = ""; }
    write_("base:" + g, b);
    return { ok: true, base: b };
  }

  if (type === "reset") {   // مسح كل شيء: الدرجات والقواعد والحصاد
    const st = grades_();
    write_("grades2", { rev: st.rev + 1, epoch: newId_().slice(0, 8), m: {} });
    GIDS.forEach(g => write_("base:" + g, { built: [], name: "", emblem: "" }));
    write_("harvest", { live: null, done: {}, calm: {}, lit: {} });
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
      write_("base:" + g, { built: (Array.isArray(o.built) ? o.built : []).filter((x, i, a) => COSTS[x] != null && a.indexOf(x) === i),
        name: cleanName_(o.name), emblem: EMBLEMS.indexOf(o.emblem) >= 0 ? o.emblem : "" });
    });
    if (d.harvestDone && typeof d.harvestDone === "object") {
      const done = cleanDone_(d.harvestDone);
      // نسخة قديمة بلا درع الهدوء: لا دروع
      write_("harvest", { live: null, done: done, calm: cleanCalm_(d.harvestCalm || {}, done), lit: cleanLit_(d.harvestLit || {}, done) });
    }
    if (d.public && typeof d.public === "object") write_("public", cleanPublic_(d.public));
    return { ok: true, rev: st.rev, epoch: st.epoch };
  }

  return { ok: false, error: "type" };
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
  return { built: (Array.isArray(o.built) ? o.built : []).filter((x, i, a) => COSTS[x] != null && a.indexOf(x) === i),
    name: cleanName_(o.name), emblem: EMBLEMS.indexOf(o.emblem) >= 0 ? o.emblem : "" };
}

function cleanName_(s) {
  return String(s || "").replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

// محفظة المجموعة: كريستالات الدرجات + كريستالات الحصاد المحفوظة
function wallet_(g) {
  const pub = read_("public") || {};
  const earned = Number((pub.earned || {})[g]) || 0;
  return earned + (harvestTotals_()[g] || 0);
}

// الطالب لا يستطيع إلا إضافة وحدة واحدة: التالية في الترتيب، إن كفت الكريستالات، وقائمته مطابقة لما في الجدول
function build_(g, d) {
  const b = base_(g);
  const have = Array.isArray(d.have) ? d.have.map(String) : null;
  if (!have || have.join(",") !== b.built.join(",")) return { ok: false, error: "stale", base: b };
  const next = ORDER.filter(x => b.built.indexOf(x) < 0)[0];
  if (!next) return { ok: false, error: "full", base: b };
  if (String(d.unit || "") !== next) return { ok: false, error: "order", next: next, base: b };
  const spent = b.built.reduce((s, x) => s + COSTS[x], 0);
  const wallet = wallet_(g);
  if (spent + COSTS[next] > wallet) return { ok: false, error: "crystals", wallet: wallet, spent: spent, base: b };
  b.built.push(next);
  write_("base:" + g, b);
  return { ok: true, base: b };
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
  const earned = {};
  GIDS.forEach(g => { earned[g] = Math.max(0, Math.min(1000, Math.round(Number((p.earned || {})[g]) || 0))); });
  return {
    open: (Array.isArray(p.open) ? p.open : []).slice(0, 10).map(v => v !== false),
    titles: (Array.isArray(p.titles) ? p.titles : []).slice(0, 10).map(t => String(t || "").slice(0, 40)),
    earned: earned
  };
}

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

function row_(sh, key) {
  const n = sh.getLastRow();
  if (n < 2) return 0;
  const keys = sh.getRange(2, 1, n - 1, 1).getValues();
  for (let i = 0; i < keys.length; i++) if (keys[i][0] === key) return i + 2;
  return 0;
}

function read_(key) {
  const sh = sheet_(), r = row_(sh, key);
  if (!r) return null;
  try { return JSON.parse(sh.getRange(r, 2).getValue()); } catch (x) { return null; }
}

function write_(key, value) {
  const sh = sheet_();
  let r = row_(sh, key);
  if (!r) { r = sh.getLastRow() + 1; sh.getRange(r, 1).setValue(key); }
  sh.getRange(r, 2, 1, 2).setValues([[JSON.stringify(value), new Date()]]);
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
