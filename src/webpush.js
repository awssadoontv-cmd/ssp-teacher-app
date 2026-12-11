// إشعارات الويب (آيفون بعد «إضافة إلى الشاشة الرئيسية»، وأندرويد/الحاسوب عبر المتصفح)
import { initializeApp } from 'firebase/app';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';
window.SSPWebPush = {
    async token(cfg, reg) {
        const app = initializeApp(cfg.firebase);
        const m = getMessaging(app);
        onMessage(m, () => { navigator.serviceWorker.controller && navigator.serviceWorker.controller.postMessage({ type: 'ping' }); window.dispatchEvent(new Event('focus')); if (window.SSPApp) window.SSPApp.sync(); });
        return getToken(m, { vapidKey: cfg.vapid, serviceWorkerRegistration: reg });
    }
};
