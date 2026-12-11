// =============================================================================
//  تشفير «تطبيق المدرسين» — مشترك بين البرنامج الرئيسي وتطبيق المدرس
//  AES-256-GCM + HKDF-SHA256 (WebCrypto). الخادم لا يرى أي مفتاح.
//
//  مفتاح المدرسة K (32 بايت) يبقى في حاسوب المدرسة فقط. منه يُشتق:
//    مفتاح «الجميع»  = HKDF(K, "all")        للجدول والتبليغات العامة
//    مفتاح المدرس    = HKDF(K, "t|" + tid)    للتبليغات الخاصة به وحده
//  رمز دخول المدرس (100 بت) يغلّف هذين المفتاحين؛ الخادم يرى بصمة الرمز فقط.
// =============================================================================
(function (root) {
    'use strict';
    const C = (root.crypto && root.crypto.subtle) ? root.crypto : (typeof require === 'function' ? require('crypto').webcrypto : null);
    const S = C.subtle;
    const enc = new TextEncoder(), dec = new TextDecoder();
    const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    function b64u(u8) {
        u8 = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
        let s = '';
        for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function fromB64(s) {
        const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
        const u = new Uint8Array(b.length);
        for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
        return u;
    }
    const rand = n => C.getRandomValues(new Uint8Array(n));
    const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');

    async function hkdf(ikm, info) {
        const k = await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
        return new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ssp-teachers-v1'), info: enc.encode(info) }, k, 256));
    }
    async function aesKey(raw) { return S.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
    async function seal(raw, data) {
        const iv = rand(12);
        const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, await aesKey(raw), data));
        const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
        return out;
    }
    async function open(raw, blob) {
        blob = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
        return new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: blob.subarray(0, 12) }, await aesKey(raw), blob.subarray(12)));
    }
    const sealJson = async (raw, obj) => b64u(await seal(raw, enc.encode(JSON.stringify(obj))));
    const openJson = async (raw, s) => JSON.parse(dec.decode(await open(raw, fromB64(s))));

    // ---------------------------------------------------------- رموز دخول المدرسين
    function newTeacherCode() {
        const r = rand(20);
        const s = Array.from(r, b => ALPHA[b % 32]).join('');
        return s.match(/.{4}/g).join('-');
    }
    function normTeacherCode(s) {
        const x = String(s || '').toUpperCase().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
            .replace(/[^A-Z0-9]/g, '');
        if (x.length !== 20 || [...x].some(c => ALPHA.indexOf(c) < 0)) return null;
        return x.match(/.{4}/g).join('-');
    }
    async function codeHash(code) { return hex(await S.digest('SHA-256', enc.encode('ssp-tcode|' + normTeacherCode(code)))); }
    async function codeKey(code) { return hkdf(enc.encode(normTeacherCode(code)), 'wrap'); }

    // ---------------------------------------------------------- مفاتيح المدرسة
    const newSchoolKey = () => b64u(rand(32));
    const allKey = K => hkdf(fromB64(K), 'all');
    const teacherKey = (K, tid) => hkdf(fromB64(K), 't|' + tid);

    // يُنشئ رمز المدرس وغلافه (يُرسل للخادم: البصمة والغلاف فقط)
    async function issueTeacher(K, tid, info) {
        const code = newTeacherCode();
        const payload = Object.assign({ v: 1, tid, all: b64u(await allKey(K)), me: b64u(await teacherKey(K, tid)) }, info || {});
        return { code, code_hash: await codeHash(code), wrap: await sealJson(await codeKey(code), payload) };
    }
    async function unwrapTeacher(code, wrap) { return openJson(await codeKey(code), wrap); }

    // ---------------------------------------------------------- العناصر (جدول/تبليغ)
    // recipients: 'all' أو مصفوفة tid
    async function sealItem(K, recipients, content, cekIn) {
        const cek = cekIn || rand(32);
        const envl = {};
        if (recipients === 'all') envl.all = b64u(await seal(await allKey(K), cek));
        else for (const tid of recipients) envl[tid] = b64u(await seal(await teacherKey(K, tid), cek));
        return { env: envl, body: await sealJson(cek, content), cek };
    }
    // keys: { all: b64, me: b64 } من غلاف المدرس
    async function openItem(keys, item) {
        const wrapKey = fromB64(item.scope === 'all' ? keys.all : keys.me);
        const cek = await open(wrapKey, fromB64(item.key));
        return { content: await openJson(cek, item.body), cek: b64u(cek) };
    }
    const sealFile = (cek, bytes) => seal(cek, bytes);
    const openFile = (cekB64, bytes) => open(fromB64(cekB64), bytes);

    const newCek = () => rand(32);
    const api = { newCek, b64u, fromB64, hkdf, seal, open, sealJson, openJson, newTeacherCode, normTeacherCode, codeHash, codeKey, newSchoolKey, allKey, teacherKey, issueTeacher, unwrapTeacher, sealItem, openItem, sealFile, openFile };
    root.SSPCrypto = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
