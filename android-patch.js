// يُشغَّل بعد «npx cap add android» (في GitHub Actions): أيقونات، إشعارات، توقيع، رقم الإصدار
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, 'android'), MAIN = path.join(A, 'app/src/main'), RES = path.join(MAIN, 'res');
const pkg = require('./package.json');
function copyDir(src, dst) { for (const f of fs.readdirSync(src)) { const s = path.join(src, f), d = path.join(dst, f); if (fs.statSync(s).isDirectory()) { fs.mkdirSync(d, { recursive: true }); copyDir(s, d); } else fs.copyFileSync(s, d); } }
copyDir(path.join(__dirname, 'android-res'), RES);
// خلفية الأيقونة المتكيفة + لون الإشعار
fs.writeFileSync(path.join(RES, 'values/ic_launcher_background.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0F766E</color>\n    <color name="ssp_teal">#0F766E</color>\n</resources>\n');
// إشعارات Firebase: أيقونة بيضاء + القناة الافتراضية
const mf = path.join(MAIN, 'AndroidManifest.xml');
let m = fs.readFileSync(mf, 'utf8');
if (!m.includes('default_notification_icon')) {
    m = m.replace('</application>', `    <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/ic_stat_ssp" />
        <meta-data android:name="com.google.firebase.messaging.default_notification_color" android:resource="@color/ssp_teal" />
        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="ssp_main" />
    </application>`);
    fs.writeFileSync(mf, m);
}
// رقم الإصدار والتوقيع
const [a, b, c] = pkg.version.split('.').map(n => parseInt(n, 10) || 0);
const code = a * 10000 + b * 100 + c;
const gf = path.join(A, 'app/build.gradle');
let g = fs.readFileSync(gf, 'utf8');
g = g.replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]*"/, `versionName "${pkg.version}"`);
if (!g.includes('signingConfigs')) {
    g = g.replace(/buildTypes \{/, `signingConfigs {
        release {
            if (System.getenv('SSP_KEYSTORE')) {
                storeFile file(System.getenv('SSP_KEYSTORE'))
                storePassword System.getenv('SSP_KEYSTORE_PASSWORD')
                keyAlias (System.getenv('SSP_KEY_ALIAS')?.trim() ?: 'ssp')
                keyPassword (System.getenv('SSP_KEY_PASSWORD')?.trim() ?: System.getenv('SSP_KEYSTORE_PASSWORD'))
            }
        }
    }
    buildTypes {`).replace(/release \{\n(\s+)minifyEnabled true/, `release {\n$1if (System.getenv('SSP_KEYSTORE')) signingConfig signingConfigs.release\n$1minifyEnabled true`);
}
fs.writeFileSync(gf, g);
console.log(`✔ android patched — v${pkg.version} (code ${code})`);
