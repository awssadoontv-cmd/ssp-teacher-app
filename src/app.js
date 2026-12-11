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
    let VIEW = 'me', DAY = null, FULL = store.get('full', { mode: 'class', pick: '' }), OPEN = null;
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
        setupPush(true);
    }
    function deviceName() { const ua = navigator.userAgent; const m = ua.match(/Android [\d.]+; ([^;)]+)/) || ua.match(/(iPhone|iPad)/); return (m ? m[1] : (isNative ? 'Android' : 'Browser')).slice(0, 60); }
    function wipe(msg) {
        AUTH = null; SCHED = null; ITEMS = []; READ = new Set(); store.wipe();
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
            rows.push(x ? `<div class="les ${cur ? 'cur' : ''}"><div class="n">${p + 1}</div><div class="b"><div class="sj">${esc(x.s)}</div><div class="cl">${esc(x.c)}</div></div><div class="tm">${tLabel(DAY, p)}</div></div>`
                : `<div class="les free"><div class="n" style="opacity:.5">${p + 1}</div><div class="b"><div class="sj">فراغ</div></div><div class="tm">${tLabel(DAY, p)}</div></div>`);
        }
        return `${todayCard}<div class="days">${tabs}</div><div class="card"><div class="ch"><b>${DAYS[DAY]}</b><span class="mut">${L.length} حصة أسبوعياً</span></div>${rows.join('')}</div>
            <div class="mut" style="text-align:center">آخر تحديث للجدول: ${new Date(SCHED.at).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' })}</div>`;
    }

    function allHtml() {
        if (!SCHED) return `<div class="card"><div class="empty">${ic.cal}لم يصل الجدول بعد.</div></div>`;
        const isC = FULL.mode === 'class';
        const opts = isC ? SCHED.classes.map(c => c.n) : SCHED.teachers.map(t => t.id);
        let pick = FULL.pick && opts.includes(FULL.pick) ? FULL.pick : (isC ? (lessonsOf(AUTH.tid)[0] || {}).c || opts[0] : AUTH.tid);
        if (isC && pick && !opts.includes(pick)) pick = opts[0];
        const sel = `<select class="sel" onchange="SSPApp.pick(this.value)">${isC ? SCHED.classes.map(c => `<option ${c.n === pick ? 'selected' : ''}>${esc(c.n)}</option>`).join('')
            : SCHED.teachers.slice().sort((a, b) => a.n.localeCompare(b.n, 'ar')).map(t => `<option value="${esc(t.id)}" ${t.id === pick ? 'selected' : ''}>${esc(t.n)}${t.id === AUTH.tid ? ' (أنا)' : ''}</option>`).join('')}</select>`;
        const P = SCHED.periods;
        let head = '<tr><th>اليوم</th>' + Array.from({ length: P }, (_, p) => `<th>${p + 1}</th>`).join('') + '</tr>';
        let body = '';
        for (let d = 0; d < 5; d++) {
            body += `<tr><td class="d">${DAYS[d]}</td>`;
            for (let p = 0; p < P; p++) {
                if (p >= ((SCHED.dayPeriods || [])[d] || P)) { body += '<td class="x"></td>'; continue; }
                if (isC) {
                    const c = SCHED.classes.find(x => x.n === pick); const x = c && c.g[d][p];
                    if (x === 'x') body += '<td class="x"></td>';
                    else if (!x) body += '<td></td>';
                    else body += `<td class="${x.t === AUTH.tid ? 'me' : ''}"><div class="s">${esc(x.s)}</div><div class="t">${esc(teacherName(x.t))}</div></td>`;
                } else {
                    const x = lessonsOf(pick).find(y => y.d === d && y.p === p);
                    body += x ? `<td class="${pick === AUTH.tid ? 'me' : ''}"><div class="s">${esc(x.s)}</div><div class="t">${esc(x.c)}</div></td>` : '<td></td>';
                }
            }
            body += '</tr>';
        }
        return `<div class="seg"><button class="${isC ? 'on' : ''}" onclick="SSPApp.mode('class')">جدول شعبة</button><button class="${!isC ? 'on' : ''}" onclick="SSPApp.mode('teacher')">جدول مدرس</button></div>
            ${sel}<div class="grid"><table>${head}${body}</table></div>
            <div class="mut" style="margin-top:8px;text-align:center">اسحب الجدول أفقياً لرؤية كل الحصص · حصصك ملوّنة</div>`;
    }

    const when = t => { const d = new Date(t), n = new Date(); const sameDay = d.toDateString() === n.toDateString(); return sameDay ? 'اليوم ' + d.toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long' }); };
    function newsHtml() {
        if (OPEN) {
            const x = ITEMS.find(y => y.id === OPEN); if (!x) { OPEN = null; return newsHtml(); }
            if (!READ.has(x.id)) { READ.add(x.id); saveAll(); }
            const c = x.c;
            return `<button class="back" onclick="SSPApp.open(null)">${ic.back} التبليغات</button>
                <div class="card"><div style="font-size:18px;font-weight:900;line-height:1.6">${esc(c.title)}</div>
                <div class="mt" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${x.scope === 'me' ? '<span class="tag p">' + ic.lock + ' خاص بك</span>' : '<span class="tag">لكل المدرسين</span>'}<span class="tag">${esc(c.from || 'إدارة المدرسة')}</span><span class="tag">${when(x.at)}</span></div>
                ${c.text ? `<div class="body">${linkify(esc(c.text))}</div>` : ''}
                ${(c.links || []).map(l => `<a class="lnk" href="${esc(l.u)}" target="_blank" rel="noopener" onclick="return SSPApp.ext(this.href)">${ic.link} ${esc(l.t || l.u)}</a>`).join('')}
                ${x.exp ? `<div class="mut" style="margin-top:12px">يبقى هذا التبليغ حتى ${new Date(x.exp).toLocaleDateString('ar-IQ', { day: 'numeric', month: 'long', year: 'numeric' })}</div>` : ''}</div>`;
        }
        if (!ITEMS.length) return `<div class="card"><div class="empty">${ic.inbox}لا توجد تبليغات بعد.<br>ستصلك هنا تبليغات الإدارة.</div></div>`;
        return ITEMS.map(x => `<button class="ann ${READ.has(x.id) ? '' : 'unread'}" onclick="SSPApp.open('${esc(x.id)}')"><div class="tt">${esc(x.c.title)}</div>
            ${x.c.text ? `<div class="mut" style="margin-top:4px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(x.c.text)}</div>` : ''}
            <div class="mt">${x.scope === 'me' ? '<span class="tag p">خاص بك</span>' : ''}${(x.c.links || []).length ? `<span class="tag">${x.c.links.length} رابط</span>` : ''}<span class="tag">${when(x.at)}</span></div></button>`).join('');
    }
    function linkify(s) { return s.replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener" onclick="return SSPApp.ext(this.href)" style="color:var(--blue);word-break:break-all">${u}</a>`); }

    function accHtml() {
        const pushOn = store.get('push', false);
        const ls = store.get('lastSync', 0);
        return `<div class="card"><div style="display:flex;align-items:center;gap:12px"><div style="width:52px;height:52px;border-radius:16px;background:var(--tb);color:var(--t);display:grid;place-items:center;font-size:22px;font-weight:900">${esc((AUTH.name || '؟').trim().charAt(0))}</div>
            <div><div style="font-weight:900;font-size:17px">${esc(AUTH.name || 'مدرس')}</div><div class="mut">${esc((SCHED && SCHED.school) || AUTH.school || '')}</div></div></div></div>
            <div class="card">
                <div class="row"><div><b>الإشعارات الفورية</b><div class="mut">تنبيه عند وصول تبليغ أو جدول جديد</div></div><label class="sw"><input type="checkbox" ${pushOn ? 'checked' : ''} onchange="SSPApp.push(this.checked)"><span></span></label></div>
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
        mode(m) { FULL.mode = m; FULL.pick = ''; store.set('full', FULL); render(); },
        pick(v) { FULL.pick = v; store.set('full', FULL); render(); },
        open(id) { OPEN = id; render(); },
        sync: () => sync(true),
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
    if (N && N.onResume) N.onResume(() => { if (AUTH && Date.now() - lastSync > 5 * 60e3) sync(false); });
    if (AUTH) { start(false); setupPush(false); checkUpdate(false); }
    else showLogin();
})();
