// جسر إضافات أندرويد (Capacitor) — يُضمَّن في نسخة APK فقط
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { LocalNotifications } from '@capacitor/local-notifications';

let pushReady = null, remChannelsDone = false;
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
    // ---- تنبيه الحصص (محلي) ----
    async remPerm(ask) {
        let p = await LocalNotifications.checkPermissions();
        if (p.display !== 'granted' && ask) p = await LocalNotifications.requestPermissions();
        return p.display;
    },
    async remExact() { try { return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm; } catch (e) { return null; } },
    async remExactOpen() { try { await LocalNotifications.changeExactNotificationSetting(); } catch (e) { } },
    async remChannels() {
        if (remChannelsDone) return;
        const C = [
            { id: 'ssp_lesson_bell', name: 'تنبيه الحصة — جرس', importance: 5, sound: 'bell.wav', vibration: true },
            { id: 'ssp_lesson_sound', name: 'تنبيه الحصة — صوت الإشعارات', importance: 5, vibration: true },
            { id: 'ssp_lesson_vibrate', name: 'تنبيه الحصة — اهتزاز فقط', importance: 4, sound: 'silence.wav', vibration: true },
            { id: 'ssp_lesson_silent', name: 'تنبيه الحصة — صامت', importance: 2, vibration: false }
        ];
        for (const c of C) { try { await LocalNotifications.createChannel({ ...c, description: 'تنبيه قبل بداية الحصة', visibility: 1, lights: true }); } catch (e) { } }
        remChannelsDone = true;
    },
    async remCancelAll() {
        try { const p = await LocalNotifications.getPending(); const n = p.notifications.filter(x => x.id >= 7000 && x.id < 9000).map(x => ({ id: x.id })); if (n.length) await LocalNotifications.cancel({ notifications: n }); } catch (e) { }
    },
    async remSchedule(list, type) {
        if ((await this.remPerm(false)) !== 'granted' || !list.length) return 0;
        await this.remChannels();
        const notifications = list.slice(0, 400).map(x => ({ id: x.id, title: x.title, body: x.body, channelId: 'ssp_lesson_' + type, smallIcon: 'ic_stat_ssp', iconColor: '#6D28D9',
            schedule: x.at ? { at: x.at, allowWhileIdle: true } : { on: x.on, allowWhileIdle: true } }));
        await LocalNotifications.schedule({ notifications });
        return notifications.length;
    },
    async remTest(t, type) {
        await this.remChannels();
        await LocalNotifications.schedule({ notifications: [{ id: 8999, title: t.title, body: t.body, channelId: 'ssp_lesson_' + type, smallIcon: 'ic_stat_ssp', iconColor: '#6D28D9', schedule: { at: new Date(Date.now() + 4000), allowWhileIdle: true } }] });
    },
    openUrl(url) { Browser.open({ url }); },
    onResume(fn) { App.addListener('resume', fn); },
    setBadge() { }
};
