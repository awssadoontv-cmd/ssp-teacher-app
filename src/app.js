// =============================================================================
//  تطبيق المدرس — نظام الجدول المدرسي الشامل
//  نسخة واحدة تعمل: تطبيق أندرويد (Capacitor) + ويب للآيفون والمتصفح (PWA)
//  كل المحتوى يصل مشفّراً ويُفك هنا فقط بمفاتيح المدرس (SSPCrypto).
// =============================================================================
(function () {
    'use strict';
    const VERSION = '__APP_VERSION__'.startsWith('__') ? '1.0.0' : '__APP_VERSION__';
    const SERVER = String(window.SSP_SERVER || (/^https?:$/.test(location.protocol) ? location.origin : '')).replace(/\/+$/, '');
    const GH_REPO = '__GH_TEACHER_REPO__'.startsWith('__') ? '' : '__GH_TEACHER_REPO__';
    const C = window.SSPCrypto;
    const N = window.SSPNative || null;           // إضافات أندرويد (native.js) — غير موجودة في نسخة الويب
    const isNative = !!(N && N.isNative);
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
    const ORD = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة'];
    const LS = 'sspT_';
    const cnt = n => n === 1 ? 'حصة واحدة' : n === 2 ? 'حصتان' : n >= 3 && n <= 10 ? `${n} حصص` : `${n} حصة`;
    const store = {
        get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* امتلاء التخزين */ } },
        wipe() { try { Object.keys(localStorage).filter(k => k.startsWith(LS)).forEach(k => localStorage.removeItem(k)); } catch (e) { } }
    };

    // ---------------------------------------------------------------- الحالة
    let AUTH = store.get('auth', null);       // { token, tid, keys:{all,me}, name, school, server }
    let SCHED = store.get('sched', null);     // محتوى الجدول بعد فك التشفير
    let ITEMS = store.get('items', []);       // التبليغات بعد فك التشفير
    let READ = new Set(store.get('read', []));
    let VIEW = 'me', DAY = null, FULL = store.get('full', { mode: 'grid' }), OPEN = null;
    let syncing = false, lastSync = 0, updateInfo = null;
    const api = () => (AUTH && AUTH.server) || SERVER;

    function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
    const ic = {
        cal: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
        coffee: '<svg class="i" viewBox="0 0 24 24"><path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M6 2v2M10 2v2M14 2v2"/></svg>',
        bell: '<svg class="i" viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
        link: '<svg class="i" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
        back: '<svg class="i" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>',
        lock: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
        inbox: '<svg class="i" viewBox="0 0 24 24"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/></svg>'
    };

    // ---------------------------------------------------------------- الشبكة
    async function post(path, body, ms = 20000) {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
        try {
            const r = await fetch(api() + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(AUTH ? { Authorization: 'Bearer ' + AUTH.token } : {}) }, body: JSON.stringify(body || {}), signal: ctrl.signal, cache: 'no-store' });
            let j = null; try { j = await r.json(); } catch (e) { }
            return j || { ok: false, error: 'استجابة غير متوقعة' };
        } catch (e) { return { ok: false, offline: true, error: 'لا يوجد اتصال بالإنترنت.' }; }
        finally { clearTimeout(t); }
    }

    // ---------------------------------------------------------------- الدخول
    function showLogin(msg) {
        $('splash').classList.add('hidden'); $('main').classList.add('hidden'); $('login').classList.remove('hidden');
        $('lerr').innerHTML = msg ? `<div class="err">${esc(msg)}</div>` : '';
        const m = location.hash.match(/[#&]c=([A-Za-z0-9-]+)/);
        if (m) { $('code').value = fmtCode(decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search); }
        const ua = navigator.userAgent;
        if (!isNative && /Android/i.test(ua) && GH_REPO) $('dl').innerHTML = `<a class="btn g" style="text-decoration:none;margin-top:14px" href="https://github.com/${GH_REPO}/releases/latest/download/teacher-app.apk">تنزيل تطبيق أندرويد</a>`;
        else if (!isNative && /iPhone|iPad|iPod/i.test(ua) && !navigator.standalone) $('dl').innerHTML = `<div class="ios-tip" style="background:var(--bg)">للآيفون: اضغط زر المشاركة <b>⎋</b> في Safari ثم <b>«إضافة إلى الشاشة الرئيسية»</b> ليظهر التطبيق كأيقونة وتصلك الإشعارات.</div>`;
    }
    function fmtCode(v) {
        const x = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
        return x.match(/.{1,4}/g) ? x.match(/.{1,4}/g).join('-') : '';
    }
    $('code').addEventListener('input', e => { const p = e.target.selectionStart === e.target.value.length; e.target.value = fmtCode(e.target.value); if (p) e.target.selectionStart = e.target.selectionEnd = e.target.value.length; });
    $('code').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
    $('go').addEventListener('click', login);
    async function login() {
        const code = C.normTeacherCode($('code').value);
        if (!code) { $('lerr').innerHTML = '<div class="err">الرمز يتكون من 20 حرفاً ورقماً (5 مجموعات). تأكد من كتابته كما وصلك.</div>'; return; }
        if (!api()) { $('lerr').innerHTML = '<div class="err">عنوان الخادم غير معروف.</div>'; return; }
        $('go').disabled = true; $('go').textContent = 'جارٍ الدخول...'; $('lerr').innerHTML = '';
        const r = await post('/t/redeem', { code_hash: await C.codeHash(code), platform: isNative ? 'android' : (/iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'ios' : 'web'), device: deviceName() });
        $('go').disabled = false; $('go').textContent = 'دخول';
        if (!r.ok) { $('lerr').innerHTML = `<div class="err">${esc(r.error || 'تعذّر الدخول')}</div>`; return; }
        let w;
        try { w = await C.unwrapTeacher(code, r.wrap); } catch (e) { $('lerr').innerHTML = '<div class="err">تعذّر فتح بيانات الدخول. اطلب رمزاً جديداً من الإدارة.</div>'; return; }
        AUTH = { token: r.token, tid: r.tid, keys: { all: w.all, me: w.me }, name: w.name || '', school: w.school || '', server: w.server || api() };
        store.set('auth', AUTH); store.set('since', 0); ITEMS = []; SCHED = null; READ = new Set(); saveAll();
        $('code').value = '';
        start(true);
        setupPush(true).then(() => remStatus()).then(scheduleReminders);
    }
    function deviceName() { const ua = navigator.userAgent; const m = ua.match(/Android [\d.]+; ([^;)]+)/) || ua.match(/(iPhone|iPad)/); return (m ? m[1] : (isNative ? 'Android' : 'Browser')).slice(0, 60); }
    function wipe(msg) {
        AUTH = null; SCHED = null; ITEMS = []; READ = new Set(); store.wipe();
        try { clearTimeout(webTimer); if (isNative && N.remCancelAll) N.remCancelAll(); } catch (e) { }
        showLogin(msg);
    }

    // ---------------------------------------------------------------- المزامنة
    async function sync(manual) {
        if (!AUTH || syncing) return;
        syncing = true; $('syncBtn').classList.add('spin');
        try {
            const since = store.get('since', 0);
            const r = await post('/t/sync', { since });
            if (!r.ok) {
                if (r.code === 'wipe' || r.code === 'login') return wipe(r.error);
                if (manual) toast(r.offline ? 'لا يوجد اتصال — تعرض آخر نسخة محفوظة' : (r.error || 'تعذّر التحديث'));
                return;
            }
            let newAnn = 0, newSched = false;
            for (const it of r.items) {
                try {
                    const { content } = await C.openItem(AUTH.keys, it);
                    if (it.kind === 'schedule') { if (!SCHED || (content.at || 0) >= (SCHED.at || 0)) { SCHED = content; newSched = true; } }
                    else if (!ITEMS.some(x => x.id === it.id)) { ITEMS.push({ id: it.id, scope: it.scope, at: it.at, exp: it.expires_at, c: content }); newAnn++; }
                } catch (e) { /* عنصر لا يُفك بمفاتيح هذا المدرس */ }
            }
            // حذف ما حذفته الإدارة أو انتهت مدته
            if (Array.isArray(r.alive)) { const alive = new Set(r.alive); ITEMS = ITEMS.filter(x => alive.has(x.id)); }
            ITEMS = ITEMS.filter(x => !x.exp || x.exp > Date.now());
            ITEMS.sort((a, b) => b.at - a.at);
            store.set('since', r.now || Date.now());
            store.set('expired', !!r.expired);
            lastSync = Date.now(); store.set('lastSync', lastSync);
            saveAll();
            if (newSched) scheduleReminders();
            if (manual || newAnn || newSched) render();
            if (!since && !manual) { /* أول مزامنة بعد الدخول: لا تنبيه */ }
            else if (newSched && !manual) toast('وصل جدول جديد');
            else if (newAnn && !manual) toast(newAnn === 1 ? 'وصل تبليغ جديد' : `وصلت ${newAnn} تبليغات جديدة`);
            else if (manual) toast('تم التحديث');
        } finally { syncing = false; $('syncBtn').classList.remove('spin'); badge(); }
    }
    function saveAll() { store.set('sched', SCHED); store.set('items', ITEMS); store.set('read', [...READ]); }
    function badge() { const n = ITEMS.filter(x => !READ.has(x.id)).length; const b = $('nb'); b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hidden', !n); if (N && N.setBadge) N.setBadge(n); }

    // ---------------------------------------------------------------- منطق الجدول
    function shiftFor(d, date) {
        const T = SCHED && SCHED.times; if (!T) return 'm';
        if (T.mode === 'evening') return 'e';
        if (T.mode === 'perDay') return (T.dayShift || [])[d] === 'e' ? 'e' : 'm';
        if (T.mode === 'weekly') {
            const ws = x => { const y = new Date(x.getFullYear(), x.getMonth(), x.getDate()); y.setDate(y.getDate() - y.getDay()); return y; };
            const ref = T.weeklyRef ? new Date(T.weeklyRef + 'T00:00:00') : ws(new Date());
            const w = Math.round((ws(date || new Date()) - ws(ref)) / 6048e5);
            return ((w % 2) + 2) % 2 === 0 ? 'm' : 'e';
        }
        return 'm';
    }
    function slot(d, p, date) { const T = SCHED && SCHED.times; if (!T) return null; const a = (T[shiftFor(d, date)] || [])[d]; return a && a[p] ? a[p] : null; }
    const hm = m => { const h = Math.floor(m / 60) % 12 || 12; return `${h}:${String(m % 60).padStart(2, '0')}`; };
    const tLabel = (d, p) => { const s = slot(d, p); return s ? `${hm(s[0])} - ${hm(s[1])}` : ''; };
    function lessonsOf(tid) {
        const out = [];
        if (!SCHED) return out;
        SCHED.classes.forEach(c => c.g.forEach((row, d) => row.forEach((x, p) => { if (x && x !== 'x' && x.t === tid) out.push({ d, p, s: x.s, c: c.n }); })));
        const seen = new Map(), res = [];
        out.sort((a, b) => a.d - b.d || a.p - b.p).forEach(x => {
            const k = x.d + '-' + x.p;
            if (seen.has(k)) { const y = seen.get(k); y.c += ' + ' + String(x.c).split(' - ').pop(); return; }
            seen.set(k, x); res.push(x);
        });
        return res;
    }
    const teacherName = id => { const t = SCHED && SCHED.teachers.find(x => x.id === id); return t ? t.n : ''; };
    function todayIdx() { const g = new Date().getDay(); return g <= 4 ? g : -1; }  // الأحد=0 ... الخميس=4

    // ---------------------------------------------------------------- الواجهة
    function render() {
        document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.v === VIEW));
        $('hSchool').textContent = (SCHED && SCHED.school) || AUTH.school || '';
        $('hTitle').textContent = { me: 'جدولي', all: 'الجدول الكامل', news: 'التبليغات', acc: 'حسابي' }[VIEW];
        const v = $('view');
        const upd = updateInfo ? `<div class="upd"><span>يتوفر إصدار جديد من التطبيق (${esc(updateInfo.v)})</span><button onclick="SSPApp.update()">تحديث</button></div>` : '';
        const exp = store.get('expired', false) ? '<div class="note" style="margin:0 0 12px">انتهى اشتراك مدرستك في الخدمة؛ تعرض آخر ما وصل. لن تصل تحديثات جديدة حتى تجدّد الإدارة الاشتراك.</div>' : '';
        v.innerHTML = upd + exp + (VIEW === 'me' ? meHtml() : VIEW === 'all' ? allHtml() : VIEW === 'news' ? newsHtml() : accHtml());
        badge();
        window.scrollTo(0, 0);
    }
    document.querySelectorAll('.nav button').forEach(b => b.addEventListener('click', () => { VIEW = b.dataset.v; OPEN = null; render(); }));
    $('syncBtn').addEventListener('click', () => sync(true));

    function meHtml() {
        if (!SCHED) return `<div class="card"><div class="empty">${ic.cal}لم يصل الجدول بعد.<br>سيظهر هنا فور إرساله من الإدارة.</div></div>`;
        const L = lessonsOf(AUTH.tid);
        const td = todayIdx();
        if (DAY === null) DAY = td >= 0 ? td : 0;
        const nowM = new Date().getHours() * 60 + new Date().getMinutes();
        // بطاقة اليوم
        let todayCard = '';
        if (td < 0) todayCard = `<div class="card today"><div class="mut">اليوم</div><div style="font-size:19px;font-weight:900;margin-top:2px">عطلة نهاية الأسبوع</div><div class="now"><div class="k">أول دروسك يوم الأحد</div><div class="v">${cnt(L.filter(x => x.d === 0).length)}</div></div></div>`;
        else {
            const tl = L.filter(x => x.d === td);
            let cur = null, next = null;
            for (const x of tl) { const s = slot(td, x.p); if (!s) continue; if (nowM >= s[0] && nowM < s[1]) cur = x; else if (nowM < s[0] && !next) next = x; }
            const box = (k, x) => `<div class="now"><div class="k">${k}</div><div class="v">${esc(x.s)}</div><div class="s">الحصة ${ORD[x.p] || x.p + 1} · ${esc(x.c)}${tLabel(td, x.p) ? ` · <span dir="ltr">${tLabel(td, x.p)}</span>` : ''}</div></div>`;
            todayCard = `<div class="card today"><div class="mut">اليوم — ${DAYS[td]}</div><div style="font-size:19px;font-weight:900;margin-top:2px">${tl.length ? `لديك ${cnt(tl.length)}` : 'لا توجد لديك حصص اليوم'}</div>
                ${cur ? box('الآن', cur) : ''}${next ? box(cur ? 'التالية' : 'حصتك القادمة', next) : ''}${tl.length && !cur && !next && SCHED.times ? '<div class="now"><div class="v">انتهت حصصك لهذا اليوم ✓</div></div>' : ''}</div>`;
        }
        const tabs = DAYS.map((n, d) => `<button class="${d === DAY ? 'on' : ''} ${d === td ? 'td' : ''}" onclick="SSPApp.day(${d})">${n}<small>${L.filter(x => x.d === d).length || 'لا'} ${L.filter(x => x.d === d).length > 2 && L.filter(x => x.d === d).length < 11 ? 'حصص' : 'حصة'}</small></button>`).join('');
        const dp = (SCHED.dayPeriods || [])[DAY] || SCHED.periods;
        const rows = [];
        for (let p = 0; p < dp; p++) {
            const x = L.find(y => y.d === DAY && y.p === p);
            const s = slot(DAY, p); const cur = DAY === td && s && nowM >= s[0] && nowM < s[1];
            rows.push(x ? `<div class="les ${cur ? 'cur' : ''}"><div class="n" style="${cur ? '' : `background:${subjColor(x.s)[0]};color:${subjColor(x.s)[1]}`}">${p + 1}</div><div class="b"><div class="sj">${esc(x.s)}</div><div class="cl">${esc(x.c)}</div></div><div class="tm">${tLabel(DAY, p)}</div></div>`
                : `<div class="les free"><div class="n" style="opacity:.5">${p + 1}</div><div class="b"><div class="sj">فراغ</div></div><div class="tm">${tLabel(DAY, p)}</div></div>`);
        }
        return `${todayCard}<div class="days">${tabs}</div><div class="card"><div class="ch"><b>${DAYS[DAY]}</b><span class="mut">${L.length} حصة أسبوعياً</span></div>${rows.join('')}</div>
            <div class="mut" style="text-align:center">آخر تحديث للجدول: ${new Date(SCHED.at).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' })}</div>`;
    }

    // ---------------------------------------------------------------- ألوان المواد (ثابتة لكل مادة في كل الشاشات)
    const PAL = [['#ede9fe', '#5b21b6'], ['#dbeafe', '#1e40af'], ['#dcfce7', '#166534'], ['#fef3c7', '#92400e'], ['#fce7f3', '#9d174d'], ['#cffafe', '#155e75'], ['#ffedd5', '#9a3412'], ['#e0e7ff', '#3730a3'], ['#d1fae5', '#065f46'], ['#fae8ff', '#86198f'], ['#fee2e2', '#991b1b'], ['#ecfccb', '#3f6212'], ['#e0f2fe', '#075985'], ['#f5f5f4', '#44403c']];
    function subjColor(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]; }
    const shortName = n => String(n || '').trim().split(/\s+/).slice(0, 2).join(' ');

    // ---------------------------------------------------------------- الجدول الكامل (مرن: تكبير وتصغير وتمرير) + جدولي الأسبوعي
    let ZOOMS = Object.assign({ grid: 0.7, mine: 1 }, store.get('zooms', {})), ZOOM = ZOOMS.grid;
    const zmode = () => (FULL.mode === 'mine' ? 'mine' : 'grid');
    function allHtml() {
        if (!SCHED) return `<div class="card"><div class="empty">${ic.cal}لم يصل الجدول بعد.</div></div>`;
        const mode = zmode(); ZOOM = ZOOMS[mode];
        const seg = `<div class="seg"><button class="${mode === 'grid' ? 'on' : ''}" onclick="SSPApp.mode('grid')">الجدول العام</button><button class="${mode === 'mine' ? 'on' : ''}" onclick="SSPApp.mode('mine')">جدولي الأسبوعي</button></div>`;
        const tools = `<div class="zbar"><button onclick="SSPApp.zoom(-1)" aria-label="تصغير">−</button><span id="zv">${Math.round(ZOOM * 100)}%</span><button onclick="SSPApp.zoom(1)" aria-label="تكبير">+</button><button class="fit" onclick="SSPApp.zoom(0)">ملاءمة الشاشة</button></div>`;
        return seg + tools + `<div class="big" id="big"><table class="bt" id="bt" style="zoom:${ZOOM}">${mode === 'grid' ? gridTable() : mineTable()}</table></div>
            <div class="mut" style="margin-top:8px;text-align:center">${mode === 'grid' ? 'حرّك الجدول بإصبع واحد، وكبّره أو صغّره بإصبعين أو بالأزرار · حصصك بإطار ملوّن' : 'جدولك الأسبوعي كاملاً · كبّره أو صغّره بإصبعين'}</div>`;
    }
    function gridTable() {
        const P = SCHED.periods, dp = d => (SCHED.dayPeriods || [])[d] || P;
        let h1 = '<tr><th class="cn" rowspan="2">الشعبة</th>', h2 = '<tr>';
        for (let d = 0; d < 5; d++) {
            h1 += `<th class="dh d${d}" colspan="${dp(d)}">${DAYS[d]}</th>`;
            for (let p = 0; p < dp(d); p++) h2 += `<th class="ph ${p === dp(d) - 1 ? 'de' : ''}">${p + 1}</th>`;
        }
        let body = '';
        for (const c of SCHED.classes) {
            body += `<tr><th class="cn">${esc(c.n)}</th>`;
            for (let d = 0; d < 5; d++) for (let p = 0; p < dp(d); p++) {
                const x = c.g[d] && c.g[d][p], end = p === dp(d) - 1 ? ' de' : '';
                if (x === 'x') body += `<td class="x${end}"></td>`;
                else if (!x) body += `<td class="e${end}"></td>`;
                else { const [bg, fg] = subjColor(x.s); body += `<td class="c${x.t === AUTH.tid ? ' me' : ''}${end}" style="background:${bg};color:${fg}"><b>${esc(x.s)}</b><i>${esc(shortName(teacherName(x.t)))}</i></td>`; }
            }
            body += '</tr>';
        }
        return `<thead>${h1}</tr>${h2}</tr></thead><tbody>${body}</tbody>`;
    }
    function mineTable() {
        const L = lessonsOf(AUTH.tid), P = SCHED.periods;
        let h = '<thead><tr><th class="cn">اليوم</th>' + Array.from({ length: P }, (_, p) => `<th class="ph">الحصة ${p + 1}</th>`).join('') + '</tr></thead><tbody>';
        for (let d = 0; d < 5; d++) {
            const dp = (SCHED.dayPeriods || [])[d] || P;
            h += `<tr><th class="cn">${DAYS[d]}</th>`;
            for (let p = 0; p < P; p++) {
                if (p >= dp) { h += '<td class="x"></td>'; continue; }
                const x = L.find(y => y.d === d && y.p === p), t = tLabel(d, p);
                if (!x) { h += `<td class="e"><small dir="ltr">${t}</small></td>`; continue; }
                const [bg, fg] = subjColor(x.s);
                h += `<td class="c" style="background:${bg};color:${fg}"><b>${esc(x.s)}</b><i>${esc(x.c)}</i>${t ? `<small dir="ltr">${t}</small>` : ''}</td>`;
            }
            h += '</tr>';
        }
        return h + '</tbody>';
    }
    function setZoom(z) {
        ZOOM = Math.max(0.15, Math.min(2.5, Math.round(z * 100) / 100));
        const t = $('bt'); if (t) t.style.zoom = ZOOM;
        const v = $('zv'); if (v) v.textContent = Math.round(ZOOM * 100) + '%';
        ZOOMS[zmode()] = ZOOM; store.set('zooms', ZOOMS);
    }
    function fitZoom() {
        const b = $('big'), t = $('bt'); if (!b || !t) return;
        t.style.zoom = 1; const w = t.scrollWidth; setZoom(Math.min(1.4, (b.clientWidth - 4) / w));
    }
    // تكبير بإصبعين داخل الجدول فقط
    let pinch = null;
    document.addEventListener('touchstart', e => {
        const b = e.target.closest && e.target.closest('#big');
        if (b && e.touches.length === 2) { const [a, c] = e.touches; pinch = { d: Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY), z: ZOOM }; }
    }, { passive: true });
    document.addEventListener('touchmove', e => {
        if (!pinch || e.touches.length !== 2) return;
        e.preventDefault();
        const [a, c] = e.touches; setZoom(pinch.z * Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY) / pinch.d);
    }, { passive: false });
    document.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; }, { passive: true });

    // ---------------------------------------------------------------- التبليغات: العنوان بلون مميز والنص كما كُتب تماماً
    const when = t => { const d = new Date(t), n = new Date(); const sameDay = d.toDateString() === n.toDateString(); return sameDay ? 'اليوم ' + d.toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long' }); };
    function newsHtml() {
        if (OPEN) {
            const x = ITEMS.find(y => y.id === OPEN); if (!x) { OPEN = null; return newsHtml(); }
            if (!READ.has(x.id)) { READ.add(x.id); saveAll(); }
            const c = x.c;
            return `<button class="back" onclick="SSPApp.open(null)">${ic.back} التبليغات</button>
                <div class="card ann-full"><h3 class="atitle">${esc(c.title)}</h3>
                ${c.text ? `<div class="body" dir="auto">${linkify(esc(c.text))}</div>` : ''}
                ${(c.links || []).map(l => `<a class="lnk" href="${esc(l.u)}" target="_blank" rel="noopener" onclick="return SSPApp.ext(this.href)">${ic.link} ${esc(l.t || l.u)}</a>`).join('')}
                <div class="mt">${x.scope === 'me' ? '<span class="tag p">' + ic.lock + ' خاص بك</span>' : ''}<span class="tag">${when(x.at)}</span></div></div>`;
        }
        if (!ITEMS.length) return `<div class="card"><div class="empty">${ic.inbox}لا توجد تبليغات بعد.<br>ستصلك هنا تبليغات الإدارة.</div></div>`;
        return ITEMS.map(x => `<button class="ann ${READ.has(x.id) ? '' : 'unread'}" onclick="SSPApp.open('${esc(x.id)}')"><div class="tt atitle">${esc(x.c.title)}</div>
            ${x.c.text ? `<div class="pv" dir="auto">${esc(x.c.text)}</div>` : ''}
            <div class="mt">${x.scope === 'me' ? '<span class="tag p">خاص بك</span>' : ''}<span class="tag">${when(x.at)}</span></div></button>`).join('');
    }
    function linkify(s) { return s.replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener" onclick="return SSPApp.ext(this.href)" style="color:var(--blue);word-break:break-all">${u}</a>`); }

    // ---------------------------------------------------------------- تنبيه الحصة القادمة (محلي على الجهاز)
    const REM_TYPES = [['bell', 'جرس المدرسة', 'نغمة جرس مميزة مع اهتزاز'], ['sound', 'صوت الإشعارات', 'صوت إشعارات الهاتف المعتاد مع اهتزاز'], ['vibrate', 'اهتزاز فقط', 'بلا صوت'], ['silent', 'إشعار صامت', 'يظهر في الشريط دون صوت أو اهتزاز']];
    let REM = Object.assign({ on: true, type: 'bell', lead: 2 }, store.get('rem', {}));
    let remInfo = { exact: null, perm: null, count: 0 };
    function remLessons() {
        // كل حصص المدرس مع وقت بدايتها (حسب التواقيت المرسلة من الإدارة)
        if (!SCHED || !SCHED.times || !AUTH) return [];
        return lessonsOf(AUTH.tid);
    }
    function remText(x, start) {
        return { title: `حصتك بعد ${REM.lead === 1 ? 'دقيقة' : REM.lead === 2 ? 'دقيقتين' : REM.lead + ' دقائق'}`, body: `الحصة ${ORD[x.p] || x.p + 1} · ${x.s} · ${x.c} · ${hm(start)}` };
    }
    async function scheduleReminders() {
        if (!isNative || !N.remSchedule) { webReminders(); return; }
        try {
            await N.remCancelAll();
            remInfo.count = 0;
            if (!REM.on) return;
            const L = remLessons(); if (!L.length) return;
            const T = SCHED.times, list = [];
            if (T.mode === 'weekly') {
                // دوام متناوب أسبوعياً: مواعيد محددة لأربعة أسابيع قادمة، وتتجدد عند كل فتح للتطبيق
                const now = new Date();
                for (let k = 0; k < 28; k++) {
                    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k); const d = day.getDay(); if (d > 4) continue;
                    for (const x of L.filter(y => y.d === d)) {
                        const s = slot(d, x.p, day); if (!s) continue;
                        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, s[0] - REM.lead);
                        if (at > now) list.push({ id: 8000 + list.length, ...remText(x, s[0]), at });
                    }
                }
            } else {
                for (const x of L) {
                    const s = slot(x.d, x.p); if (!s) continue;
                    let m = s[0] - REM.lead, wd = x.d + 1;  // Capacitor: الأحد = 1
                    if (m < 0) { m += 1440; wd = wd === 1 ? 7 : wd - 1; }
                    list.push({ id: 7000 + x.d * 20 + x.p, ...remText(x, s[0]), on: { weekday: wd, hour: Math.floor(m / 60), minute: m % 60 } });
                }
            }
            remInfo.count = await N.remSchedule(list, REM.type);
        } catch (e) { remInfo.count = 0; }
    }
    // نسخة الويب: تنبيه أثناء فتح التطبيق + إضافة الحصص إلى تقويم الهاتف بتنبيه قبل الحصة
    let webTimer = null;
    function webReminders() {
        clearTimeout(webTimer);
        if (!REM.on || !SCHED || !SCHED.times) return;
        const now = new Date(), td = now.getDay(); if (td > 4) return;
        const nowM = now.getHours() * 60 + now.getMinutes();
        const next = remLessons().filter(x => x.d === td).map(x => ({ x, s: slot(td, x.p) })).filter(o => o.s && o.s[0] - REM.lead > nowM).sort((a, b) => a.s[0] - b.s[0])[0];
        if (!next) return;
        const ms = ((next.s[0] - REM.lead) - nowM) * 60e3 - now.getSeconds() * 1000;
        webTimer = setTimeout(async () => {
            const t = remText(next.x, next.s[0]);
            try { if ('Notification' in window && Notification.permission === 'granted') { const reg = await navigator.serviceWorker.ready; reg.showNotification(t.title, { body: t.body, icon: 'icon-192.png', lang: 'ar', dir: 'rtl', tag: 'lesson', vibrate: REM.type === 'silent' ? [] : [300, 120, 300], silent: REM.type === 'silent' || REM.type === 'vibrate' }); } else toast(t.title + ' — ' + t.body); } catch (e) { toast(t.title); }
            if (navigator.vibrate && REM.type !== 'silent') navigator.vibrate([300, 120, 300]);
            webReminders();
        }, Math.max(1000, ms));
    }
    function icsExport() {
        const L = remLessons(); if (!L.length) return toast('لا توجد أوقات للحصص في الجدول');
        const T = SCHED.times, pad = n => String(n).padStart(2, '0'), BY = ['SU', 'MO', 'TU', 'WE', 'TH'];
        const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
        const fmt = (dt, m) => `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(Math.floor(m / 60))}${pad(m % 60)}00`;
        const escI = s => String(s).replace(/[\;,]/g, c => '\\' + c).replace(/\n/g, '\\n');
        const ev = [];
        const today = new Date(); today.setHours(0, 0, 0, 0);
        for (const x of L) {
            const shifts = T.mode === 'weekly' ? [0, 7] : [0];
            for (const off of shifts) {
                const dt = new Date(today); dt.setDate(dt.getDate() + ((x.d - dt.getDay() + 7) % 7) + off);
                const s = slot(x.d, x.p, dt); if (!s) continue;
                ev.push(['BEGIN:VEVENT', `UID:ssp-${AUTH.tid}-${x.d}-${x.p}-${off}@ssp`, `DTSTAMP:${stamp}Z`, `DTSTART:${fmt(dt, s[0])}`, `DTEND:${fmt(dt, s[1])}`,
                    `RRULE:FREQ=WEEKLY;${T.mode === 'weekly' ? 'INTERVAL=2;' : ''}BYDAY=${BY[x.d]}`, `SUMMARY:${escI(x.s + ' — ' + x.c)}`, `DESCRIPTION:${escI('الحصة ' + (ORD[x.p] || x.p + 1))}`,
                    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escI('حصتك القادمة: ' + x.s)}`, `TRIGGER:-PT${REM.lead}M`, 'END:VALARM', 'END:VEVENT'].join('\r\n'));
            }
        }
        const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SSP//Teacher App//AR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + escI('حصصي — ' + ((SCHED && SCHED.school) || '')), ...ev, 'END:VCALENDAR'].join('\r\n');
        if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) { location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'حصصي.ics'; document.body.appendChild(a); a.click(); a.remove();
    }
    async function remStatus() {
        if (!isNative || !N.remExact) return;
        try { remInfo.exact = await N.remExact(); remInfo.perm = await N.remPerm(false); } catch (e) { }
    }

    function accHtml() {
        const pushOn = store.get('push', false);
        const ls = store.get('lastSync', 0);
        const hasTimes = !!(SCHED && SCHED.times);
        const remCard = `<div class="card"><div class="ch"><b>⏰ تنبيه الحصة القادمة</b><label class="sw"><input type="checkbox" ${REM.on ? 'checked' : ''} onchange="SSPApp.rem('on',this.checked)"><span></span></label></div>
            ${!hasTimes ? '<div class="note" style="margin:0">لم تضبط الإدارة أوقات الحصص في الجدول بعد، لذلك لا يمكن التنبيه. سيعمل تلقائياً عند وصول جدول فيه التواقيت.</div>' : `
            <div class="mut" style="margin-bottom:8px">يصلك تنبيه قبل بداية كل حصة من حصصك، حسب الوقت المكتوب أمامها في الجدول.</div>
            <div class="lbl">قبل بداية الحصة بـ</div>
            <div class="chips">${[1, 2, 3, 5].map(n => `<button class="${REM.lead === n ? 'on' : ''}" onclick="SSPApp.rem('lead',${n})">${n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : n + ' دقائق'}</button>`).join('')}</div>
            <div class="lbl">نوع التنبيه</div>
            <div class="opts">${REM_TYPES.map(([k, l, d]) => `<button class="${REM.type === k ? 'on' : ''}" onclick="SSPApp.rem('type','${k}')"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
            <div class="rowb"><button class="back" style="margin:0" onclick="SSPApp.remTest()">تجربة التنبيه</button>${isNative ? `<span class="mut">${REM.on ? `منبهات مضبوطة: ${remInfo.count}` : 'متوقف'}</span>` : ''}</div>
            ${isNative && remInfo.exact === 'denied' ? '<div class="note">ليصل التنبيه في وقته بالضبط اسمح للتطبيق بـ «المنبهات والتذكيرات». <button class="back" style="margin:6px 0 0" onclick="SSPApp.remExact()">فتح الإعداد</button></div>' : ''}
            ${!isNative ? `<div class="note">في نسخة الويب يصل التنبيه والتطبيق مفتوح فقط. ليصلك دائماً حتى والهاتف مقفل، أضف حصصك إلى تقويم الهاتف بتنبيه قبل كل حصة:<button class="btn" style="margin-top:8px;padding:11px;font-size:14px" onclick="SSPApp.ics()">إضافة حصصي إلى تقويم الهاتف</button></div>` : ''}`}</div>`;
        return `<div class="card me-card"><div style="display:flex;align-items:center;gap:12px"><div class="avatar">${esc((AUTH.name || '؟').trim().charAt(0))}</div>
            <div><div style="font-weight:900;font-size:17px">${esc(AUTH.name || 'مدرس')}</div><div class="mut">${esc((SCHED && SCHED.school) || AUTH.school || '')}</div></div></div></div>
            ${remCard}
            <div class="card">
                <div class="row"><div><b>إشعارات التبليغات</b><div class="mut">تنبيه عند وصول تبليغ أو جدول جديد</div></div><label class="sw"><input type="checkbox" ${pushOn ? 'checked' : ''} onchange="SSPApp.push(this.checked)"><span></span></label></div>
                <div class="row"><div><b>آخر مزامنة</b><div class="mut">${ls ? new Date(ls).toLocaleString('ar-IQ') : '—'}</div></div><button class="back" style="margin:0" onclick="SSPApp.sync()">تحديث الآن</button></div>
                <div class="row"><div><b>إصدار التطبيق</b><div class="mut">${VERSION}${isNative ? ' · أندرويد' : ' · ويب'}</div></div>${isNative && GH_REPO ? '<button class="back" style="margin:0" onclick="SSPApp.checkUpdate(true)">التحقق من التحديث</button>' : ''}</div>
            </div>
            ${!isNative && /iPhone|iPad|iPod/i.test(navigator.userAgent) && !navigator.standalone ? '<div class="ios-tip">لتصلك الإشعارات على الآيفون: افتح الرابط في Safari ← زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، ثم افتح التطبيق من الأيقونة.</div>' : ''}
            <div class="card"><div class="mut" style="line-height:1.9">بياناتك مشفّرة: لا يقرأ تبليغاتك وجدولك أحد غير إدارة مدرستك وأنت.<br>الخروج يمسح كل البيانات من هذا الجهاز، وتحتاج بعده رمزاً جديداً من الإدارة.</div>
                <button class="btn g" style="color:var(--red);border-color:#fecaca" onclick="SSPApp.logout()">تسجيل الخروج من هذا الجهاز</button></div>
            <div class="mut" style="text-align:center;font-size:11px">نظام الجدول المدرسي الشامل — تصميم وبرمجة: الدكتور أوس سعدون العزاوي</div>`;
    }

    // ---------------------------------------------------------------- الإشعارات
    async function setupPush(ask) {
        if (!AUTH) return;
        try {
            if (isNative) {
                const tok = await N.pushRegister(ask, async () => { await sync(); }, id => { VIEW = 'news'; render(); });
                if (tok) { const r = await post('/t/push', { fcm: tok }); store.set('push', !!r.ok); return !!r.ok; }
                return false;
            }
            if (!('serviceWorker' in navigator) || !('Notification' in window)) return false;
            const cfg = await (await fetch('config.json', { cache: 'no-store' })).json().catch(() => null);
            if (!cfg || !cfg.firebase || !cfg.vapid) return false;
            if (Notification.permission !== 'granted') { if (!ask) return false; if ((await Notification.requestPermission()) !== 'granted') return false; }
            await loadScript('webpush.js');
            const reg = await navigator.serviceWorker.ready;
            const tok = await window.SSPWebPush.token(cfg, reg);
            if (tok) { const r = await post('/t/push', { fcm: tok }); store.set('push', !!r.ok); return !!r.ok; }
        } catch (e) { /* الإشعارات اختيارية */ }
        return false;
    }
    function loadScript(src) { return new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }

    // ---------------------------------------------------------------- تحديث تطبيق أندرويد (من GitHub)
    const vnum = v => String(v).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    const newer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
    async function checkUpdate(manual) {
        if (!isNative || !GH_REPO) return;
        try {
            const r = await fetch(`https://api.github.com/repos/${GH_REPO}/releases/latest`, { cache: 'no-store' });
            const j = await r.json();
            const v = String(j.tag_name || '').replace(/^v/i, '');
            const asset = (j.assets || []).find(a => /\.apk$/i.test(a.name));
            if (v && asset && newer(v, VERSION)) { updateInfo = { v, url: asset.browser_download_url }; render(); }
            else if (manual) toast('لديك أحدث إصدار ✓');
        } catch (e) { if (manual) toast('تعذّر التحقق من التحديث'); }
    }

    // ---------------------------------------------------------------- واجهة عامة للأزرار
    window.SSPApp = {
        day(d) { DAY = d; render(); },
        mode(m) { FULL.mode = m; store.set('full', FULL); render(); },
        zoom(k) { if (k === 0) fitZoom(); else setZoom(ZOOM * (k > 0 ? 1.2 : 1 / 1.2)); },
        async rem(k, v) {
            REM[k] = v; store.set('rem', REM);
            if (k === 'on' && v && isNative) { await N.remPerm(true); await remStatus(); }
            if (k === 'on' && v && !isNative && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
            await scheduleReminders(); render();
        },
        async remTest() {
            const L = remLessons(); const x = L[0] || { p: 0, s: 'الرياضيات', c: 'الشعبة' }; const s = (L[0] && slot(x.d, x.p)) || [480, 525];
            const t = remText(x, s[0]);
            if (isNative) { await N.remPerm(true); await N.remTest(t, REM.type); toast('سيصل التنبيه خلال ثوانٍ'); }
            else { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); try { const reg = await navigator.serviceWorker.ready; await reg.showNotification(t.title, { body: t.body, icon: 'icon-192.png', lang: 'ar', dir: 'rtl' }); } catch (e) { toast(t.title + ' — ' + t.body); } if (navigator.vibrate) navigator.vibrate([300, 120, 300]); }
        },
        async remExact() { await N.remExactOpen(); setTimeout(async () => { await remStatus(); await scheduleReminders(); render(); }, 1500); },
        ics: () => icsExport(),
        open(id) { OPEN = id; render(); },
        sync: () => sync(true),
        sched: () => scheduleReminders(),
        ext(u) { if (isNative) { N.openUrl(u); return false; } return true; },
        async push(on) {
            if (on) { const ok = await setupPush(true); if (!ok) { toast(isNative ? 'اسمح للتطبيق بالإشعارات من إعدادات الهاتف' : 'الإشعارات غير متاحة على هذا المتصفح'); store.set('push', false); render(); } else toast('فُعّلت الإشعارات ✓'); }
            else { await post('/t/push', { fcm: null }); store.set('push', false); toast('أُوقفت الإشعارات'); }
        },
        checkUpdate,
        update() { if (updateInfo) N ? N.openUrl(updateInfo.url) : window.open(updateInfo.url, '_blank'); },
        async logout() {
            if (!confirm('تسجيل الخروج؟\nستُمسح البيانات من هذا الجهاز، وتحتاج رمزاً جديداً من الإدارة للدخول مرة أخرى.')) return;
            await post('/t/logout', {});
            wipe();
        }
    };

    // ---------------------------------------------------------------- التشغيل
    function start(fresh) {
        $('splash').classList.add('hidden'); $('login').classList.add('hidden'); $('main').classList.remove('hidden');
        VIEW = fresh ? 'me' : VIEW; render();
        sync(false);
    }
    // توفيراً للطلبات: التحديث عند فتح التطبيق بعد 5 دقائق، وكل 10 دقائق وهو مفتوح؛ والإشعار الفوري يحدّث فوراً
    document.addEventListener('visibilitychange', () => { if (!document.hidden && AUTH && Date.now() - lastSync > 5 * 60e3) sync(false); });
    setInterval(() => { if (!document.hidden && AUTH) sync(false); }, 10 * 60e3);
    setInterval(() => { if (!document.hidden && AUTH && VIEW === 'me') render(); }, 60e3);   // تحديث «الآن/التالية»
    if ('serviceWorker' in navigator && !isNative && location.protocol === 'https:') {
        navigator.serviceWorker.register('sw.js').catch(() => { });
        navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'sync') sync(false); });
    }
    if (N && N.onResume) N.onResume(() => { if (AUTH && Date.now() - lastSync > 5 * 60e3) sync(false); if (AUTH) remStatus().then(scheduleReminders); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && AUTH && !isNative) webReminders(); });
    if (AUTH) { start(false); setupPush(false); checkUpdate(false); remStatus().then(scheduleReminders); }
    else showLogin();
})();
