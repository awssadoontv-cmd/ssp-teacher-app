// بناء تطبيق المدرس: نسخة الويب (تُضمَّن في خادم Cloudflare) + نسخة أندرويد (www لـ Capacitor)
//   node build.js            يبني الاثنين ويحدّث ../server/src/app-assets.js إن وُجد
const fs = require('fs'), path = require('path');
const esbuild = require('esbuild');
const pkg = require('./package.json');
const cfg = require('./app.config.json');
const SRC = path.join(__dirname, 'src'), WEB = path.join(__dirname, 'dist-web'), WWW = path.join(__dirname, 'www');
const V = pkg.version;
const sub = s => s.replace(/__APP_VERSION__/g, V).replace(/__GH_TEACHER_REPO__/g, cfg.githubRepo || '__GH_TEACHER_REPO__');
for (const d of [WEB, WWW]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
const plain = ['index.html', 'tcrypto.js', 'manifest.webmanifest'];
const bin = ['icon-192.png', 'icon-512.png', 'icon-180.png', 'icon-maskable.png'];
const min = f => esbuild.transformSync(sub(fs.readFileSync(path.join(SRC, f), 'utf8')), { minify: true, loader: 'js', legalComments: 'none', charset: 'utf8' }).code;
for (const d of [WEB, WWW]) {
    for (const f of plain) fs.writeFileSync(path.join(d, f), sub(fs.readFileSync(path.join(SRC, f), 'utf8')));
    for (const f of bin) fs.copyFileSync(path.join(SRC, f), path.join(d, f));
    fs.writeFileSync(path.join(d, 'app.js'), min('app.js'));
}
fs.writeFileSync(path.join(WEB, 'sw.js'), min('sw.js'));
esbuild.buildSync({ entryPoints: [path.join(SRC, 'webpush.js')], bundle: true, minify: true, format: 'iife', outfile: path.join(WEB, 'webpush.js'), legalComments: 'none', target: ['es2019'] });
esbuild.buildSync({ entryPoints: [path.join(SRC, 'native.js')], bundle: true, minify: true, format: 'iife', outfile: path.join(WWW, 'native.js'), legalComments: 'none', target: ['es2019'] });
// أندرويد: عنوان الخادم + الجسر الأصلي قبل التطبيق
const ih = path.join(WWW, 'index.html');
fs.writeFileSync(ih, fs.readFileSync(ih, 'utf8').replace('<script src="tcrypto.js"></script>', `<script>window.SSP_SERVER=${JSON.stringify(cfg.server)};</script>\n<script src="native.js"></script>\n<script src="tcrypto.js"></script>`).replace('<link rel="manifest" href="manifest.webmanifest">\n', ''));
// نسخة الويب داخل الخادم
const out = path.join(__dirname, '..', 'server', 'src', 'app-assets.js');
if (fs.existsSync(path.dirname(out))) {
    const files = {};
    for (const f of fs.readdirSync(WEB)) {
        const p = path.join(WEB, f);
        const ext = path.extname(f);
        files[f] = /\.png$/.test(f) ? { b64: fs.readFileSync(p).toString('base64') } : { text: fs.readFileSync(p, 'utf8') };
    }
    const js = `// يُولَّد تلقائياً من مجلد teacher-app (node build.js) — لا تعدّله يدوياً. الإصدار ${V}
const FILES = ${JSON.stringify(files)};
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', webmanifest: 'application/manifest+json; charset=utf-8', png: 'image/png', json: 'application/json; charset=utf-8' };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.googleapis.com https://api.github.com; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'";
let bins = {};
export function appAsset(pathname, env, url) {
    if (pathname === '/app') return Response.redirect(new URL('/app/', url).toString(), 301);
    let f = pathname.slice(5) || 'index.html';
    if (f === 'config.json') {
        let fb = null; try { fb = env && env.FCM_WEB_CONFIG ? JSON.parse(env.FCM_WEB_CONFIG) : null; } catch (e) { fb = null; }
        return new Response(JSON.stringify({ firebase: fb, vapid: (env && env.FCM_VAPID_KEY) || null }), { headers: { 'Content-Type': TYPES.json, 'Cache-Control': 'no-store' } });
    }
    const x = FILES[f];
    if (!x) return new Response('Not found', { status: 404 });
    const ext = f.split('.').pop();
    const h = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': ext === 'png' ? 'public, max-age=86400' : 'no-cache' };
    if (ext === 'html') { h['Content-Security-Policy'] = CSP; h['X-Frame-Options'] = 'DENY'; }
    if (f === 'sw.js') h['Service-Worker-Allowed'] = '/app/';
    if (x.b64) { if (!bins[f]) bins[f] = Uint8Array.from(atob(x.b64), c => c.charCodeAt(0)); return new Response(bins[f], { headers: h }); }
    return new Response(x.text, { headers: h });
}
`;
    fs.writeFileSync(out, js);
    console.log('✔ server/src/app-assets.js (' + Math.round(js.length / 1024) + ' KB)');
}
console.log('✔ dist-web + www — v' + V);
