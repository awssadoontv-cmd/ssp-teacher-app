// جسر إضافات أندرويد (Capacitor) — يُضمَّن في نسخة APK فقط
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';

let pushReady = null;
window.SSPNative = {
    isNative: Capacitor.isNativePlatform(),
    async pushRegister(ask, onReceive, onTap) {
        let p = await PushNotifications.checkPermissions();
        if (p.receive === 'prompt' || p.receive === 'prompt-with-rationale') { if (!ask) return null; p = await PushNotifications.requestPermissions(); }
        if (p.receive !== 'granted') return null;
        try { await PushNotifications.createChannel({ id: 'ssp_main', name: 'تبليغات المدرسة', description: 'تبليغات الإدارة وتحديثات الجدول', importance: 5, visibility: 1, sound: 'default', vibration: true, lights: true }); } catch (e) { }
        if (!pushReady) {
            pushReady = new Promise(res => {
                PushNotifications.addListener('registration', t => res(t.value));
                PushNotifications.addListener('registrationError', () => res(null));
            });
            PushNotifications.addListener('pushNotificationReceived', () => onReceive && onReceive());
            PushNotifications.addListener('pushNotificationActionPerformed', a => { onReceive && onReceive(); onTap && onTap(a); });
        }
        await PushNotifications.register();
        return Promise.race([pushReady, new Promise(r => setTimeout(() => r(null), 15000))]);
    },
    openUrl(url) { Browser.open({ url }); },
    onResume(fn) { App.addListener('resume', fn); },
    setBadge() { }
};
