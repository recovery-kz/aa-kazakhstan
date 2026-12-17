(() => {
    'use strict';

    const i18n = window.AA_I18N;
    const principles = window.AA_PRINCIPLES;
    const schedule = window.AA_SCHEDULE;
    const englishProfile = window.AA_PROFILE_EN;

    // Первый запуск на этом устройстве: определяем до того, как приложение сохранит свои настройки.
    const IS_FIRST_LAUNCH = !localStorage.getItem('aa_first_run_done_v1');
    let curLang = localStorage.getItem('aa_lang') || 'ru';
    if (!i18n[curLang]) curLang = 'ru';
    let onlyToday = false;
    let currentBookFilter = 'all';
    let activeBookIndex = null;
    let saveTimeout = null;

    const TAB_ORDER = ['counter', 'news', 'lit', 'groups', 'profile'];
    const HOME_TEXT = {
        ru: { sosNote: 'Выберите язык и позвоните', counterTitle: 'Счётчик трезвости', counterText: 'Укажите дату трезвости, и здесь появится ваш срок. Дата хранится только на этом телефоне.', dateLabel: 'Дата трезвости' },
        kz: { sosNote: 'Тілді таңдап, қоңырау шалыңыз', counterTitle: 'Айықтық есептегіші', counterText: 'Айықтық күніңізді көрсетіңіз, сонда мұнда мерзіміңіз шығады. Күн тек осы телефонда сақталады.', dateLabel: 'Айықтық күні' },
        en: { sosNote: 'Choose a language and call', counterTitle: 'Sobriety counter', counterText: 'Set your sobriety date and your time will appear here. The date is stored only on this phone.', dateLabel: 'Sobriety date' }
    };
    const SWIPE_MIN_DISTANCE = 60;
    const SWIPE_MAX_VERTICAL_DRIFT = 80;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let swipeBlocked = false;

    // Размышления грузятся помесячно (reflections/MM.json, ~120 КБ) вместо всего года (1,4 МБ).
    const REFLECTIONS_STORAGE_KEY = 'aa_daily_reflections_month_cache_v2';
    try { localStorage.removeItem('aa_daily_reflections_full_cache_v1'); } catch (error) {}
    function currentReflectionMonth() { return String(new Date().getMonth() + 1).padStart(2, '0'); }
    const NEWS_STORAGE_KEY = 'aa_news_cache_v1';
    const FAVORITES_STORAGE_KEY = 'aa_group_favorites_v1';
    const NOTIFICATIONS_STORAGE_KEY = 'aa_internal_notifications_v1';
    const NOTIFICATION_SETTINGS_KEY = 'aa_internal_notification_settings_v1';
    const NOTIFICATION_SEEN_KEY = 'aa_internal_notification_seen_v1';
    const USER_CITY_STORAGE_KEY = 'aa_user_city_v1';
    const APP_VERSION = '4.0';
    const releaseChanges={
    "ru": [
        "Встречайте «АА в Казахстане» 4.0! В «Новостях» собрали все изменения и ссылки на новые разделы.",
        "Для новичков и близких — ответы о первом собрании, 12 вопросов и контакты Ал-Анона.",
        "В «Группах» — поиск рядом, женские и казахоязычные группы.",
        "В «Моём пути» — медали, пять оформлений открыток, вечерний итог и защита PIN-кодом.",
        "В настройках можно выбрать время фоновых напоминаний и включить сообщения о новых версиях."
    ],
    "kz": [
        "«Қазақстандағы АА» 4.0 шықты! Барлық өзгерістер мен жаңа бөлімдерге сілтемелер «Жаңалықтар» бөлімінде.",
        "Алғашқы жиналыс туралы ақпарат, 12 сұрақ және Ал-Анон байланыстары бар.",
        "Жақын жердегі, әйелдерге арналған және қазақ тіліндегі топтарды табыңыз.",
        "Медальдар, ашықхаттардың бес үлгісі, күн қорытындысы және PIN-кодпен қорғау қосылды.",
        "Баптауларда еске салу уақытын таңдап, жаңа нұсқалар туралы хабарландыруларды қосыңыз."
    ],
    "en": [
        "AA in Kazakhstan 4.0 is here! Find all changes and links to the new features in News.",
        "Explore the first meeting guide, 12 questions and Al-Anon contacts.",
        "Find nearby, women’s and Kazakh-language groups.",
        "Discover medals, five card designs, evening reviews and PIN protection.",
        "Choose background reminder times and enable app update notifications in Settings."
    ]
};
    const WHATS_NEW_STORAGE_KEY = 'aa_whats_new_'+APP_VERSION+'_broadcast';
    const COACHMARK_STORAGE_KEY = 'aa_coachmarks_v2';
    let groupFilterMode = 'all';
    let newFeaturesReady = false;
    let notificationTimer = null;
    let groupSearchQuery = '';
    let activeQuickGroupId = '';
    let activeCalendarGroupId = '';
    let longPressTimer = null;
    let longPressTriggered = false;

    let currentReflectionsData = null;
    let currentNewsData = null;
    let newsLoaded = false;
    let dataLoadFailed = false;

    let books = [];

    let data = [];
    let restoringNavigation = false;

    function pushAppHistory(overlay = null) {
        if (restoringNavigation) return;
        const state = { aaApp: true, tab: getActiveTab(), overlay };
        history.pushState(state, '', location.href);
    }

    function closeHistoryEntry(overlay) {
        if (restoringNavigation) return false;
        if (history.state?.aaApp && history.state.overlay === overlay) {
            history.replaceState({ ...history.state, overlay: null }, '', location.href);
            return true;
        }
        return false;
    }

    function resetGroupsToRoot() {
        groupFilterMode = 'all';
        onlyToday = false;
        groupSearchQuery = '';
        const search = document.getElementById('group-search');
        if (search) {
            search.value = '';
            search.closest('.group-search-wrap')?.classList.remove('has-value');
        }
        const city = document.getElementById('citySelect');
        if (city) city.value = 'all';
        syncGroupFilters();
        renderGroups();
    }

    function closeOpenAccordion() {
        const openCommittee = [...document.querySelectorAll('.committee-content')].find(el => el.style.display === 'block');
        if (openCommittee) {
            const button = document.querySelector(`[data-acc-target="${openCommittee.id}"]`);
            toggleAcc(openCommittee.id, button);
            return true;
        }
        const openSection = [...document.querySelectorAll('.acc-content:not(.committee-content)')].find(el => el.style.display === 'block');
        if (openSection) {
            const button = document.querySelector(`[data-acc-target="${openSection.id}"]`);
            toggleAcc(openSection.id, button);
            return true;
        }
        return false;
    }

    function closeOpenLayerFromHistory() {
        const notificationPanel = document.getElementById('notification-panel');
        if (notificationPanel?.classList.contains('open')) { closeNotificationCenter(true); return true; }
        const bookModal = document.getElementById('book-modal');
        if (bookModal?.classList.contains('open')) { closeBook(true); return true; }
        const structureModal = document.getElementById('structure-image-modal');
        if (structureModal?.classList.contains('open')) { closeStructureImage(true); return true; }
        const cityModal = document.getElementById('city-onboarding');
        if (cityModal?.classList.contains('open')) { closeCityOnboarding(true); return true; }
        const firstTimeModal = document.getElementById('first-time-modal');
        if (firstTimeModal?.classList.contains('open')) { closeFirstTimeInfo(true); return true; }
        const featureModal = document.querySelector('.feature-modal.open');
        if (featureModal) { closeFeatureModal(featureModal.id, true); return true; }

        const activeTab = getActiveTab();
        if (activeTab === 'groups' && (groupFilterMode !== 'all' || onlyToday || groupSearchQuery || document.getElementById('citySelect')?.value !== 'all')) {
            resetGroupsToRoot();
            return true;
        }
        if (activeTab === 'profile' && closeOpenAccordion()) return true;
        return false;
    }

    function getLocale() {
        if (curLang === 'kz') return 'kk-KZ';
        if (curLang === 'en') return 'en-US';
        return 'ru-RU';
    }

    function formatKazakhDate(date, options = {}) {
        const p = schedule.clock(date);
        const months = ['қаңтар','ақпан','наурыз','сәуір','мамыр','маусым','шілде','тамыз','қыркүйек','қазан','қараша','желтоқсан'];
        const weekdays = ['жексенбі','дүйсенбі','сейсенбі','сәрсенбі','бейсенбі','жұма','сенбі'];
        const day = `${p.day} ${months[p.month - 1]}`;
        return `${options.year ? `${p.year} жылғы ` : ''}${day}${options.weekday ? `, ${weekdays[p.weekday]}` : ''}`;
    }

    function localizedCity(city) {
        return city === 'Онлайн' ? featureText().formatOnline : city;
    }

    function localizedGroupAddress(g) {
        if (!g) return '';
        if (curLang !== 'ru' && /^(инфо по тел\.?|уточнять по номеру)$/i.test(String(g.a || '').trim())) return i18n[curLang].confirmAddress;
        return g[`a_${curLang}`] || g.a || '';
    }

    function setEnglishOnlyText(id, englishText) {
        const element = document.getElementById(id);
        if (!element) return;
        if (!element.dataset.defaultText) element.dataset.defaultText = element.textContent;
        element.textContent = curLang === 'en' ? englishText : element.dataset.defaultText;
    }

    function renderEnglishProfile() {
        const profile = document.getElementById('tab-profile');
        if (!profile) return;

        const structureTitle = document.querySelector('#btn-aa-structure .acc-btn-title');
        const structureHint = document.querySelector('#structure-image-trigger .structure-image-hint');
        const structureTrigger = document.getElementById('structure-image-trigger');
        const structureImages = document.querySelectorAll('.structure-image, #structure-image-modal img');
        const structureModalPanel = document.querySelector('#structure-image-modal [role="dialog"]');
        const useEnglish = curLang === 'en';
        const useKazakh = curLang === 'kz';

        [structureTitle, structureHint].forEach(element => {
            if (element && !element.dataset.defaultText) element.dataset.defaultText = element.textContent;
        });
        if (structureTitle) structureTitle.textContent = useEnglish ? i18n.en.structureTitle : useKazakh ? 'ҚАЗАҚСТАН АА ҚҰРЫЛЫМЫ' : structureTitle.dataset.defaultText;
        if (structureHint) structureHint.textContent = useEnglish ? i18n.en.structureHint : useKazakh ? 'Үлкейту үшін басыңыз' : structureHint.dataset.defaultText;
        if (structureTrigger) structureTrigger.setAttribute('aria-label', useEnglish ? i18n.en.structureImageLabel : useKazakh ? 'Қазақстан АА құрылымын үлкейту' : 'Увеличить схему структуры АА Казахстана');
        if (structureModalPanel) structureModalPanel.setAttribute('aria-label', useEnglish ? i18n.en.structureImageLabel : useKazakh ? 'Қазақстан АА құрылымы' : 'Структура АА Казахстана');
        structureImages.forEach(image => {
            image.src = useEnglish ? 'assets/aa-kazakhstan-structure-en.svg' : useKazakh ? 'assets/aa-kazakhstan-structure-kz.svg' : 'assets/aa-kazakhstan-structure.svg';
            image.alt = useEnglish ? i18n.en.structureImageLabel : useKazakh ? 'Қазақстан Республикасындағы АА Қауымдастығының құрылымы' : 'Структура Сообщества АА в Республике Казахстан';
        });

        document.querySelectorAll('#acc-aa-structure .committee-item').forEach((item, index) => {
            const title = item.querySelector('.committee-btn .acc-btn-title');
            const description = item.querySelector('.committee-content p');
            const contact = item.querySelector('.committee-contact strong');
            const message = item.querySelector('.committee-whatsapp');
            [title, description, contact, message].forEach(element => {
                if (element && !element.dataset.defaultText) element.dataset.defaultText = element.textContent;
            });
            const translation = (useKazakh ? window.AA_PROFILE_KZ : englishProfile)?.committees?.[index];
            if (title) title.textContent = (useEnglish || useKazakh) && translation ? translation.title : title.dataset.defaultText;
            if (description) description.textContent = (useEnglish || useKazakh) && translation ? translation.description : description.dataset.defaultText;
            if (contact) contact.textContent = (useEnglish || useKazakh) && translation ? translation.contact : contact.dataset.defaultText;
            if (message) {
                message.textContent = useEnglish ? i18n.en.writeAction : useKazakh ? 'Жазу' : message.dataset.defaultText;
                message.setAttribute('aria-label', useEnglish ? 'Message on WhatsApp' : useKazakh ? 'WhatsApp арқылы жазу' : 'Написать в WhatsApp');
                if (!message.dataset.defaultHref) message.dataset.defaultHref = message.href;
                if ((useEnglish || useKazakh) && translation) {
                    const phoneMatch = message.href.match(/wa\.me\/(\d+)/);
                    const englishMessage = useKazakh ? `Сәлеметсіз бе. Қазақстан АА қолданбасынан жазып отырмын. Сұрағым: ${translation.title}.` : `Hello. I am writing from the AA Kazakhstan app about: ${translation.title}.`;
                    if (phoneMatch) message.href = `https://wa.me/${phoneMatch[1]}?text=${encodeURIComponent(englishMessage)}`;
                } else {
                    message.href = message.dataset.defaultHref;
                }
            }
        });
    }

    function getGroupId(g) {
        return [g.c, g.n, g.a || '', g.t || ''].join('|');
    }

    function getFavoriteGroups() {
        try {
            const saved = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) || '[]');
            return new Set(Array.isArray(saved) ? saved : []);
        } catch (error) {
            return new Set();
        }
    }

    function saveFavoriteGroups(favorites) {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...favorites]));
    }

    function toggleFavorite(groupId) {
        const favorites = getFavoriteGroups();
        const isAdding = !favorites.has(groupId);
        if (isAdding) favorites.add(groupId);
        else favorites.delete(groupId);
        saveFavoriteGroups(favorites);
        trackEvent(isAdding ? 'group_favorite_add' : 'group_favorite_remove', groupId);
        renderGroups();
        renderNearestFavorite();
        if(newFeaturesReady)syncBackground();
        showAppStatus(isAdding ? featureText().favorite : featureText().unfavorite);
    }

    function defaultNotificationSettings() {
        return { master: true, reflection: true, news: true, today: true, favorites: true, browser: false, before: 60 };
    }

    function getNotificationSettings() {
        try { return { ...defaultNotificationSettings(), ...JSON.parse(localStorage.getItem(NOTIFICATION_SETTINGS_KEY) || '{}') }; }
        catch (error) { return defaultNotificationSettings(); }
    }

    function saveNotificationSettings(settings) {
        localStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(settings));
        if(newFeaturesReady)syncBackground();
    }

    function getInternalNotifications() {
        try { const value = JSON.parse(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) || '[]'); return Array.isArray(value) ? value : []; }
        catch (error) { return []; }
    }

    function saveInternalNotifications(items) {
        localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(items.slice(0, 80)));
    }

    function notificationSeen(key) {
        try { return JSON.parse(localStorage.getItem(NOTIFICATION_SEEN_KEY) || '{}')[key] === true; }
        catch (error) { return false; }
    }

    function markNotificationSeen(key) {
        let seen = {};
        try { seen = JSON.parse(localStorage.getItem(NOTIFICATION_SEEN_KEY) || '{}'); } catch (error) {}
        seen[key] = true;
        const keys = Object.keys(seen);
        if (keys.length > 250) keys.slice(0, keys.length - 200).forEach(item => delete seen[item]);
        localStorage.setItem(NOTIFICATION_SEEN_KEY, JSON.stringify(seen));
    }

    function addInternalNotification(item, showBrowser = true) {
        const settings = getNotificationSettings();
        if (!settings.master || notificationSeen(item.key)) return false;
        const items = getInternalNotifications();
        items.unshift({ ...item, id: item.key, createdAt: Date.now(), read: false });
        saveInternalNotifications(items);
        markNotificationSeen(item.key);
        updateNotificationBadge();
        if (showBrowser && settings.browser && !(item.type==='favorite' && localStorage.getItem('aa_push_enabled')) && document.visibilityState === 'visible' && 'Notification' in window && Notification.permission === 'granted') {
            try { new Notification(localizeNotification(item).title, { body: localizeNotification(item).text, icon: 'assets/icon-192.png', tag: item.key }); } catch (error) {}
        }
        return true;
    }

    function updateNotificationBadge() {
        const unread = getInternalNotifications().filter(item => !item.read).length;
        const badge = document.getElementById('notification-badge');
        if (!badge) return;
        badge.textContent = unread > 99 ? '99+' : String(unread);
        badge.classList.toggle('show', unread > 0);
    }

    function formatNotificationTime(timestamp) {
        const date = new Date(timestamp);
        return date.toLocaleString(getLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    }

    function localizeNotification(item) {
        const d = i18n[curLang];
        const key = String(item.key || item.id || '');
        if (key.startsWith('release:')) return {
            title: d.releaseTitleFor(key.slice(8)),
            text: key.slice(8)===APP_VERSION ? releaseChanges[curLang][0] : key.slice(8) === '3.0' ? d.release30Summary : key.slice(8) === '2.2.10' ? d.auditRelease : d.releaseFeatures
        };
        if (item.type === 'reflection') {
            const dateKey = item.dateKey || key.slice('reflection:'.length);
            const date = new Date(`${dateKey}T12:00:00`);
            const reflection = currentReflectionsData?.[dateKey.slice(5)];
            if (!reflection && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) requestReflectionMonth(dateKey.slice(5, 7));
            return { title: d.notifReflectionNew, text: reflection && !Number.isNaN(date.getTime()) ? getReflectionLine(date, {...reflection, title: localizedField(reflection, 'title')}) : d.motLab };
        }
        if (item.type === 'news') {
            const identity = item.newsIdentity || key.slice('news:'.length);
            const posts = Array.isArray(currentNewsData) ? currentNewsData : currentNewsData?.news || currentNewsData?.items || [];
            const post = posts.find(post => getNewsIdentity(post) === identity);
            return {title: d.notifNewsNew, text: post ? localizedNews(post).title : d.nav[1]};
        }
        if (item.type === 'today') {
            // Migrate old snapshots without changing their meeting count or date.
            const count = item.count ?? Number(String(item.text || '').match(/^\d+/)?.[0] || 0);
            const cities = item.cities || String(item.text || '').split('·').slice(1).join('·').trim().split(', ').filter(Boolean);
            const label = curLang === 'en' ? `${count} ${count === 1 ? 'meeting' : 'meetings'}` : curLang === 'kz' ? `${count} жиналыс` : `${count} ${plural(count, ['собрание','собрания','собраний'])}`;
            return {title: d.notifTodayNew, text: [label, cities.map(localizedCity).join(', ')].filter(Boolean).join(' · ')};
        }
        if (item.type === 'favorite') {
            const group = data.find(group => item.groupId === getGroupId(group) || key.startsWith(`favorite:${key.split(':')[1]}:${getGroupId(group)}:`));
            const time = item.startTime || String(item.text || '').match(/\d{2}:\d{2}/)?.[0] || '';
            return {title: d.notifFavoriteNew, text: group ? [group.n, time, group.online ? featureText().formatOnline : localizedGroupAddress(group)].filter(Boolean).join(' · ') : time};
        }
        return {title: item.title || d.notificationCenter, text: item.text || ''};
    }

    // Уведомление может ссылаться на размышление другого месяца (например, вчерашнее 30-е число
    // 1-го числа). Тогда подгружаем этот месяц и перерисовываем список.
    const requestedReflectionMonths = new Set();
    function requestReflectionMonth(month) {
        if (requestedReflectionMonths.has(month)) return;
        requestedReflectionMonths.add(month);
        fetch(`reflections/${month}.json`).then(response => response.ok ? response.json() : null).then(data => {
            if (!data) return;
            currentReflectionsData = { ...data, ...(currentReflectionsData || {}) };
            renderNotificationCenter();
        }).catch(() => requestedReflectionMonths.delete(month));
    }

    // Линейные иконки вместо эмодзи: на всех телефонах выглядят одинаково.
    const NOTIFICATION_ICONS = {
        reflection: '<path d="M12 6.5c-1.8-1.3-4.3-2-7.5-2v13c3.2 0 5.7.7 7.5 2 1.8-1.3 4.3-2 7.5-2v-13c-3.2 0-5.7.7-7.5 2Z"/><path d="M12 6.5v13"/>',
        news: '<path d="M5 5h11v14H6.5A1.5 1.5 0 0 1 5 17.5Z"/><path d="M16 9h3v8.5a1.5 1.5 0 0 1-3 0M8 9h5M8 12.5h5M8 16h3"/>',
        today: '<path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5Z"/><path d="M4 10h16M8.5 3v4M15.5 3v4M9 14.5l2 2 4-4"/>',
        favorite: '<path d="m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8Z"/>',
        release: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
        bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'
    };
    function notificationIconSvg(item) {
        const path = NOTIFICATION_ICONS[item.type] || NOTIFICATION_ICONS.bell;
        return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
    }

    function renderNotificationCenter() {
        const list = document.getElementById('notification-list');
        if (!list) return;
        const items = getInternalNotifications();
        if (!items.length) { list.innerHTML = `<div class="notification-empty">${i18n[curLang].notificationEmpty}</div>`; return; }
        const fallbackTitles = { reflection: i18n[curLang].notifReflectionNew, news: i18n[curLang].notifNewsNew, today: i18n[curLang].notifTodayNew, favorite: i18n[curLang].notifFavoriteNew };
        list.innerHTML = items.map(item => {
            const localized = localizeNotification(item);
            const safeTitle = localized.title || fallbackTitles[item.type] || i18n[curLang].notificationCenter;
            const safeText = localized.text || '';
            return `<button class="notification-item${item.read ? '' : ' unread'}" type="button" data-notification-id="${escapeHtml(item.id)}"><span class="notification-icon">${notificationIconSvg(item)}</span><span><span class="notification-item-title">${item.read ? '' : '<span class="notification-dot"></span>'}${escapeHtml(safeTitle)}</span><span class="notification-item-text">${escapeHtml(safeText)}</span><span class="notification-time">${formatNotificationTime(item.createdAt)}</span></span></button>`;
        }).join('');
    }

    function openNotificationCenter() {
        renderNotificationCenter();
        document.getElementById('notification-panel').classList.add('open');
        document.getElementById('notification-panel').setAttribute('aria-hidden', 'false');
        document.body.classList.add('notifications-open');
        pushAppHistory('notification-panel');
    }

    function closeNotificationCenter(fromHistory = false) {
        document.getElementById('notification-panel').classList.remove('open');
        document.getElementById('notification-panel').setAttribute('aria-hidden', 'true');
        document.body.classList.remove('notifications-open');
        if (!fromHistory) closeHistoryEntry('notification-panel');
    }

    function markAllNotificationsRead() {
        const items = getInternalNotifications().map(item => ({ ...item, read: true }));
        saveInternalNotifications(items);
        renderNotificationCenter();
        updateNotificationBadge();
    }

    function openInternalNotification(id) {
        const items = getInternalNotifications();
        const current = items.find(item => item.id === id);
        saveInternalNotifications(items.map(item => item.id === id ? { ...item, read: true } : item));
        updateNotificationBadge();
        closeNotificationCenter();
        if (!current) return;
        if (current.tab) goTo(current.tab);
        if (current.type === 'reflection' && !document.getElementById('mot-content').classList.contains('open')) toggleMotivation();
        if (current.action === 'today' || current.action === 'favorites') {
            resetGroupsToRoot();
            setGroupFilterMode(current.action);
        }
    }


    function syncNotificationSettingsUI() {
        const settings = getNotificationSettings();
        ['master','reflection','news','today','favorites','browser'].forEach(key => {
            const input = document.getElementById(`notif-${key}`);
            if (input) input.checked = Boolean(settings[key]);
        });
        const before = document.getElementById('notif-before');
        if (before) before.value = String(settings.before || 60);
    }

    async function updateNotificationSetting(key, value) {
        const settings = getNotificationSettings();
        settings[key] = value;
        if (key === 'browser' && value && 'Notification' in window && Notification.permission !== 'granted') {
            const permission = await Notification.requestPermission();
            settings.browser = permission === 'granted';
            const input = document.getElementById('notif-browser');
            if (input) input.checked = settings.browser;
        }
        saveNotificationSettings(settings);
    }

    function checkReflectionNotification() {
        const settings = getNotificationSettings();
        if (!settings.master || !settings.reflection) return;
        const title = document.getElementById('mot-title')?.innerText?.trim();
        if (!title || title === 'Загрузка...' || title === 'Жүктелуде...' || title === i18n.en.reflectionLoading) return;
        const dateKey = new Date().toISOString().slice(0, 10);
        addInternalNotification({ key: `reflection:${dateKey}`, type: 'reflection', icon: '📖', title: i18n[curLang].notifReflectionNew, text: title, dateKey, tab: 'counter' });
    }

    function getNewsIdentity(item) {
        return String(item?.id || item?.date || item?.title || item?.n || JSON.stringify(item || '')).slice(0, 180);
    }

    function checkNewsNotification() {
        const settings = getNotificationSettings();
        if (!settings.master || !settings.news || !currentNewsData) return;
        const list = Array.isArray(currentNewsData) ? currentNewsData : (currentNewsData.news || currentNewsData.items || []);
        if (!Array.isArray(list) || !list.length) return;
        const latest = list[0];
        const identity = getNewsIdentity(latest);
        const previous = localStorage.getItem('aa_last_news_identity');
        localStorage.setItem('aa_last_news_identity', identity);
        if (!previous || previous === identity) return;
        const title = localizedNews(latest).title || latest.n || latest.name || i18n[curLang].notifNewsNew;
        addInternalNotification({ key: `news:${identity}`, type: 'news', icon: '📰', title: i18n[curLang].notifNewsNew, text: String(title), newsIdentity: identity, tab: 'news' });
    }

    function checkTodayGroupsNotification() {
        const settings = getNotificationSettings();
        if (!settings.master || !settings.today) return;
        const now = new Date();
        const day = schedule.clock(now).weekday;
        const dateKey = schedule.clock(now).dateKey;
        const userCity = getSavedUserCity();
        const groups = data.filter(group => Array.isArray(group.sc) && group.sc.some(slot => slot.d === day) && (!userCity || group.c === userCity || group.online));
        if (!groups.length) return;
        const cities = [...new Set(groups.map(group => group.c))];
        const text = curLang === 'kz'
            ? `${groups.length} жиналыс · ${cities.slice(0, 3).join(', ')}`
            : curLang === 'en'
                ? `${i18n.en.meetingCount(groups.length)} · ${cities.slice(0, 3).join(', ')}`
                : `${groups.length} собраний · ${cities.slice(0, 3).join(', ')}`;
        addInternalNotification({ key: `today:${dateKey}`, type: 'today', icon: '📅', title: i18n[curLang].notifTodayNew, text, count: groups.length, cities: cities.slice(0, 3), tab: 'groups', action: 'today' }, false);
    }

    function minutesFromSlot(value) { return Math.floor(value / 100) * 60 + (value % 100); }

    function checkFavoriteGroupReminders() {
        const settings = getNotificationSettings();
        if (!settings.master || !settings.favorites) return;
        const favorites = getFavoriteGroups();
        if (!favorites.size) return;
        const now = new Date();
        const day = schedule.clock(now).weekday;
        const currentMinutes = schedule.clock(now).minutes;
        const before = Number(settings.before || 60);
        const dateKey = schedule.clock(now).dateKey;
        data.forEach(group => {
            if (!favorites.has(getGroupId(group)) || !Array.isArray(group.sc)) return;
            group.sc.filter(slot => slot.d === day).forEach(slot => {
                const start = minutesFromSlot(slot.s);
                const remaining = start - currentMinutes;
                if (remaining < 0 || remaining > before) return;
                const time = `${String(Math.floor(slot.s / 100)).padStart(2,'0')}:${String(slot.s % 100).padStart(2,'0')}`;
                const text = `${group.n} · ${time}${group.online ? ` · ${i18n[curLang].onlineWord || 'онлайн'}` : group.a ? ` · ${group.a}` : ''}`;
                addInternalNotification({ key: `favorite:${dateKey}:${getGroupId(group)}:${slot.s}:${before}`, type: 'favorite', icon: '⭐', title: i18n[curLang].notifFavoriteNew, text, groupId: getGroupId(group), startTime: time, tab: 'groups', action: 'favorites' });
            });
        });
    }

    function runInternalNotificationChecks() {
        checkReflectionNotification();
        checkNewsNotification();
        checkTodayGroupsNotification();
        checkFavoriteGroupReminders();
    }

    function cleanPhone(phone) { return String(phone || '').replace(/[^\d+]/g, ''); }
    function escapeHtml(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;'); }
    function plural(n, t) { if (curLang === 'en') return t[n === 1 ? 0 : 2]; return t[(n%10===1 && n%100!==11)?0:n%10>=2 && n%10<=4 && (n%100<10||n%100>=20)?1:2]; }

    // Анонимная статистика через GoatCounter. В статистику уходит только название
    // действия и метка (например «call/sos_ru»). Номера телефонов, даты трезвости,
    // заметки и другие личные данные никогда не отправляются.
    const pendingAnalyticsEvents = [];
    function flushAnalyticsEvents() {
        const counter = window.goatcounter;
        if (!counter || typeof counter.count !== 'function') return false;
        while (pendingAnalyticsEvents.length) {
            try { counter.count(pendingAnalyticsEvents.shift()); } catch (error) {}
        }
        return true;
    }
    function trackEvent(action, label) {
        const safe = value => String(value || '').trim().toLowerCase()
            .replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60);
        const path = ['event', safe(action), safe(label)].filter(Boolean).join('/');
        pendingAnalyticsEvents.push({ path, title: `${action}${label ? ` · ${label}` : ''}`, event: true });
        if (pendingAnalyticsEvents.length > 50) pendingAnalyticsEvents.shift();
        if (!flushAnalyticsEvents()) {
            let attempts = 0;
            const timer = setInterval(() => { attempts += 1; if (flushAnalyticsEvents() || attempts > 20) clearInterval(timer); }, 1000);
        }
    }

    function getCachedReflections() {
        try {
            const raw = localStorage.getItem(REFLECTIONS_STORAGE_KEY);
            const cached = raw ? JSON.parse(raw) : null;
            return cached && cached.month === currentReflectionMonth() ? cached.items : null;
        } catch (error) {
            console.error('Ошибка чтения кэша размышлений:', error);
            return null;
        }
    }

    function saveCachedReflections(reflections) {
        try {
            localStorage.setItem(REFLECTIONS_STORAGE_KEY, JSON.stringify({ month: currentReflectionMonth(), items: reflections }));
        } catch (error) {
            console.error('Ошибка сохранения кэша размышлений:', error);
        }
    }

    function formatReflectionTitle(value) {
        const raw = String(value || '').trim().replace(/\s+-\s+/g, ' — ');
        if (!raw) return '';

        const lower = raw.toLocaleLowerCase('ru-RU');
        const sentenceCase = lower.replace(/\p{L}/u, letter => letter.toLocaleUpperCase(getLocale()));

        return sentenceCase
            .replace(/\bаа\b/gi, 'АА')
            .replace(/\bа\.\s*а\.\b/gi, 'А.А.');
    }

    function getReflectionLine(today, item) {
        const monthNames = {
            ru: ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'],
            kz: ['қаңтар','ақпан','наурыз','сәуір','мамыр','маусым','шілде','тамыз','қыркүйек','қазан','қараша','желтоқсан'],
            en: ['January','February','March','April','May','June','July','August','September','October','November','December']
        };

        const fallbackMonth = monthNames[curLang]?.[today.getMonth()] || monthNames.ru[today.getMonth()];
        const fallbackDate = `${today.getDate()} ${fallbackMonth}`;
        const dateText = curLang === 'ru' && item.date_ru ? item.date_ru : fallbackDate;
        const titleText = formatReflectionTitle(item.title);

        return titleText ? `${dateText}. ${titleText}` : dateText;
    }

    function localizedField(item, field) {
        if (!item) return '';
        if (curLang === 'ru') return item[field] ?? item[field + '_ru'] ?? '';
        return item[field + '_' + curLang] ?? item[curLang]?.[field] ?? item[field] ?? item[field + '_ru'] ?? '';
    }

    function localizedNews(post) {
        return {
            ...post,
            title: localizedField(post, 'title'),
            category: localizedField(post, 'category'),
            description: localizedField(post, 'description')
        };
    }

    function localizedBook(book) {
        if (!book) return book;
        return {
            ...book,
            n: localizedField(book, 'n'),
            d: localizedField(book, 'd')
        };
    }

    function renderMotivationFromData(reflections) {
        const titleEl = document.getElementById('mot-title');
        const quoteEl = document.getElementById('mot-quote');
        const sourceEl = document.getElementById('mot-source');
        const fullTextEl = document.getElementById('mot-full-text');

        if (!titleEl || !quoteEl || !sourceEl || !fullTextEl || !reflections) return false;

        currentReflectionsData = { ...(currentReflectionsData || {}), ...reflections };

        const today = new Date();
        const key = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const item = reflections[key];

        if (!item) {
            titleEl.innerText = curLang === 'kz'
                ? 'Бүгінге мәтін табылмады'
                : curLang === 'en' ? i18n.en.reflectionMissing : 'Размышление на сегодня не найдено';
            quoteEl.innerText = '';
            sourceEl.innerText = '';
            fullTextEl.innerText = '';
            return false;
        }

        const localized = {
            ...item,
            date_ru: localizedField(item, 'date') || item.date_ru,
            title: localizedField(item, 'title'),
            quote: localizedField(item, 'quote'),
            source: localizedField(item, 'source'),
            text: localizedField(item, 'text')
        };
        titleEl.innerText = getReflectionLine(today, localized);
        quoteEl.innerText = localized.quote || '';
        sourceEl.innerText = localized.source || '';
        fullTextEl.innerText = localized.text || '';
        renderNotificationCenter();
        return true;
    }

    function toggleMotivation() {
        const toggle = document.getElementById('mot-toggle');
        const content = document.getElementById('mot-content');
        if (!toggle || !content) return;

        const isOpening = !content.classList.contains('open');
        content.classList.toggle('open', isOpening);
        toggle.classList.toggle('open', isOpening);
        toggle.setAttribute('aria-expanded', String(isOpening));

        trackEvent(
            isOpening ? 'reflection_open' : 'reflection_close',
            document.getElementById('mot-title')?.innerText || 'daily_reflection'
        );
    }

    function formatRemainingMinutes(minutes) {
        const d = i18n[curLang];
        const hours = Math.floor(minutes / 60);
        const mins = minutes % 60;
        if (hours > 0) return `${hours} ${d.hoursShort} ${mins} ${d.minutesShort}`;
        return `${mins} ${d.minutesShort}`;
    }

    function build2GISLink(g) {
        if (!g || !g.a || g.online) return '';
        const rawAddress = String(g.a).trim();
        if (!rawAddress) return '';
        if (/^(инфо по тел\.?|уточнять по номеру)$/i.test(rawAddress)) return '';
        if (g.map) return g.map;
        return `https://2gis.kz/search/${encodeURIComponent(g.c + ', ' + rawAddress)}`;
    }

    function featureText() {
        const texts = {
            ru: {
                nearestFavorite:'Ближайшее избранное собрание', addFavoritePrompt:'Добавьте свою группу в избранное, чтобы ближайшее собрание появлялось здесь.', openGroups:'Выбрать группу', today:'Сегодня', tomorrow:'Завтра', inProgress:'Идёт сейчас', finished:'Завершилось', todaySchedule:'Сегодня', inCalendar:'В календарь', share:'Поделиться', shared:'Информация о группе скопирована', calendarOnce:'Ближайшее собрание', calendarWeekly:'Всё расписание — каждую неделю', calendarSaved:'Файл календаря подготовлен', searchPlaceholder:'Название, город, адрес, день или онлайн', emptyTitle:'Ничего не найдено', emptyText:'Измените запрос, город или выбранный фильтр.', clearFilters:'Сбросить', loadTitle:'Не удалось загрузить данные', loadText:'Проверьте подключение к интернету и попробуйте ещё раз.', retry:'Повторить', help:'Позвонить в АА', actions:'Действия с группой', favorite:'В избранное', unfavorite:'Убрать из избранного', call:'Позвонить', route:'Маршрут', online:'Открыть онлайн', formatOnline:'Онлайн', formatOffline:'Очно', formatKz:'Қазақша', formatRu:'Русский', formatWomen:'Женская', qrTitle:'Приложение АА Казахстана', qrNote:'Наведите камеру телефона на QR-код', qrSave:'Сохранить QR-код', whatsNew:'Что нового', understood:'Понятно', calendarTitle:'Добавить в календарь', swipeTip:'Проведите влево или вправо, чтобы перейти в соседний раздел.', favoriteTip:'Нажмите на звёздочку, чтобы сохранить группу. Удерживайте карточку для быстрых действий.'
            },
            kz: {
                nearestFavorite:'Ең жақын таңдаулы жиналыс', addFavoritePrompt:'Ең жақын жиналысты осы жерден көру үшін тобыңызды таңдаулыларға қосыңыз.', openGroups:'Топты таңдау', today:'Бүгін', tomorrow:'Ертең', inProgress:'Қазір өтіп жатыр', finished:'Бүгін аяқталды', todaySchedule:'Бүгін', inCalendar:'Күнтізбеге', share:'Бөлісу', shared:'Топ туралы ақпарат көшірілді', calendarOnce:'Ең жақын жиналыс', calendarWeekly:'Барлық жиналыстар — апта сайын', calendarSaved:'Күнтізбе файлы дайын', searchPlaceholder:'Атауы, қала, мекенжай, күн немесе онлайн', emptyTitle:'Ештеңе табылмады', emptyText:'Сұранысты, қаланы немесе сүзгіні өзгертіңіз.', clearFilters:'Қалпына келтіру', loadTitle:'Деректерді жүктеу мүмкін болмады', loadText:'Интернет байланысын тексеріп, қайталап көріңіз.', retry:'Қайталау', help:'АА-ға қоңырау шалу', actions:'Топ әрекеттері', favorite:'Таңдаулыларға', unfavorite:'Таңдаулылардан алып тастау', call:'Қоңырау шалу', route:'Бағыт', online:'Онлайн ашу', formatOnline:'Онлайн', formatOffline:'Бетпе-бет', formatKz:'Қазақша', formatRu:'Орысша', formatWomen:'Әйелдер', qrTitle:'Қазақстан АА қолданбасы', qrNote:'Телефон камерасын QR-кодқа бағыттаңыз', qrSave:'QR-кодты сақтау', whatsNew:'Не жаңалық', understood:'Түсінікті', calendarTitle:'Күнтізбеге қосу', swipeTip:'Көрші бөлімге өту үшін солға немесе оңға сырғытыңыз.', favoriteTip:'Топты сақтау үшін жұлдызшаны басыңыз. Жылдам әрекеттер үшін карточканы басып тұрыңыз.'
            },
            en: {
                nearestFavorite:'Next favorite meeting', addFavoritePrompt:'Add your group to Favorites to see its next meeting here.', openGroups:'Choose a group', today:'Today', tomorrow:'Tomorrow', inProgress:'In progress now', finished:'Finished', todaySchedule:'Today', inCalendar:'Add to calendar', share:'Share', shared:'Group information copied', calendarOnce:'Next meeting', calendarWeekly:'Full schedule — every week', calendarSaved:'Calendar file is ready', searchPlaceholder:'Name, city, address, day, or online', emptyTitle:'Nothing found', emptyText:'Change the query, city, or selected filter.', clearFilters:'Reset', loadTitle:'Could not load data', loadText:'Check your internet connection and try again.', retry:'Try again', help:'Call AA', actions:'Group actions', favorite:'Add to Favorites', unfavorite:'Remove from Favorites', call:'Call', route:'Directions', online:'Open online', formatOnline:'Online', formatOffline:'In person', formatKz:'Kazakh', formatRu:'Russian', formatWomen:'Women', qrTitle:'AA Kazakhstan app', qrNote:'Point your phone camera at the QR code', qrSave:'Save QR code', whatsNew:'What’s new', understood:'Got it', calendarTitle:'Add to calendar', swipeTip:'Swipe left or right to move to the next section.', favoriteTip:'Tap the star to save a group. Press and hold a card for quick actions.'
            }
        };
        return texts[curLang] || texts.ru;
    }

    function hhmm(value) {
        return `${String(Math.floor(value / 100)).padStart(2,'0')}:${String(value % 100).padStart(2,'0')}`;
    }

    function slotMinutes(value) {
        return Math.floor(value / 100) * 60 + value % 100;
    }

    function getTodayMeetingState(g) {
        const slots = Array.isArray(g.sc) ? g.sc.filter(slot => slot.d === schedule.clock().weekday).sort((a,b)=>a.s-b.s) : [];
        const nowMinutes = schedule.clock().minutes;
        const live = slots.find(slot => nowMinutes >= slotMinutes(slot.s) && nowMinutes < slotMinutes(slot.e));
        const next = slots.find(slot => nowMinutes < slotMinutes(slot.s));
        return { slots, live, next, past: slots.length > 0 && !live && !next };
    }

    function getNextMeeting(g, includeCurrent = true) {
        return schedule.nextMeeting(g, includeCurrent);
    }

    function formatNextMeeting(next) {
        if (!next) return '';
        const t = featureText();
        const day = next.offset === 0 ? t.today : next.offset === 1 ? t.tomorrow : (curLang === 'kz' ? formatKazakhDate(next.start, {weekday: true}) : new Intl.DateTimeFormat(getLocale(),{timeZone:schedule.timeZone,weekday:'long',day:'numeric',month:'long'}).format(next.start));
        return next.isLive ? t.inProgress : `${day}, ${next.start.toLocaleTimeString(getLocale(),{timeZone:schedule.timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}`;
    }

    function getGroupById(id) {
        const group=data.find(group => getGroupId(group) === id) || null;
        return group && getActiveTab()==='groups' && groupFilterMode==='remote' ? {...group,sc:schedule.remoteSlots(group)} : group;
    }

    function renderNearestFavorite() {
        const card = document.getElementById('nearest-favorite-card');
        if (!card) return;
        const t = featureText();
        const favorites = getFavoriteGroups();
        const candidates = data.map(group => ({group,next:getNextMeeting(group)})).filter(item => favorites.has(getGroupId(item.group)) && item.next).sort((a,b)=>a.next.start-b.next.start);
        if (!candidates.length) {
            card.className = 'card nearest-card is-empty';
            card.innerHTML = `<div class="nearest-label">${t.nearestFavorite}</div><div class="nearest-empty">${t.addFavoritePrompt}</div><div class="nearest-actions"><button class="nearest-action primary full" type="button" data-home-action="groups">${t.openGroups}</button></div>`;
            return;
        }
        const {group,next} = candidates[0];
        const phone = getPrimaryPhone(group);
        const map = build2GISLink(group);
        card.className = 'card nearest-card';
        card.innerHTML = `<div class="nearest-label">${t.nearestFavorite}</div><div class="nearest-name">${escapeHtml(group.n)}</div><div class="nearest-time">${escapeHtml(formatNextMeeting(next))}</div><div class="nearest-remaining">${escapeHtml(group.c)} · ${escapeHtml(group.online ? t.formatOnline : schedule.hasZoom(group) ? remoteLabel() : t.formatOffline)}</div><div class="nearest-actions">${phone?`<a class="nearest-action primary" href="tel:${cleanPhone(phone)}">${t.call}</a>`:''}${map?`<a class="nearest-action" href="${map}" target="_blank" rel="noopener noreferrer">${t.route}</a>`:''}<button class="nearest-action" type="button" data-group-action="calendar" data-group-id="${escapeHtml(getGroupId(group))}">${t.inCalendar}</button></div>`;
    }

    function groupFormatChips(g) {
        const t = featureText();
        const chips = g.online ? [t.formatOnline] : [t.formatOffline, ...(schedule.hasZoom(g) ? [remoteLabel()] : [])];
        chips.push(g.k ? t.formatKz : t.formatRu);
        if (g.f) chips.push(t.formatWomen);
        return `<div class="format-chips">${chips.map(chip=>`<span class="format-chip">${escapeHtml(chip)}</span>`).join('')}</div>`;
    }

    function todayScheduleHtml(g) {
        const state = getTodayMeetingState(g);
        if (!state.slots.length) return '';
        return `<div class="today-schedule"><strong>${featureText().todaySchedule}</strong>${state.slots.map(slot=>`${hhmm(slot.s)}–${hhmm(slot.e)}${slotMinutes(slot.e)<=schedule.clock().minutes ? ` (${featureText().finished})` : ''}`).join(' · ')}</div>`;
    }

    function localizedGroupNote(g) {
        if (!g?.note) return '';
        if (curLang === 'ru') return g.note;
        return g[`note_${curLang}`] || g.note;
    }

    function normalizedGroupSearch(g) {
        return [g.n,g.c,g.a,g.t,localizedGroupNote(g),(g.online||g.hybrid)?'online онлайн zoom чат':'',g.k?'қазақша казахский kazakh':'русский russian',g.f?'женская әйелдер women':''].filter(Boolean).join(' ').toLocaleLowerCase();
    }

    function matchesGroupSearch(g, query) {
        return schedule.matchesSearch(g, query);
    }

    const linkCopy={
        ru:['Ссылка скопирована','Скопируйте ссылку','Группа по этой ссылке недоступна','Новость по этой ссылке недоступна'],
        kz:['Сілтеме көшірілді','Сілтемені көшіріңіз','Бұл сілтемедегі топ қолжетімсіз','Бұл сілтемедегі жаңалық қолжетімсіз'],
        en:['Link copied','Copy this link','This group is unavailable','This post is unavailable']
    };
    let linkedCard=null;
    function publicGroupId(g){
        if(g.shareId)return g.shareId;
        // Older offline data and newly added records without a permanent ID.
        let h=2166136261;
        for(const ch of JSON.stringify([g.c,g.n]))h=Math.imul(h^ch.charCodeAt(0),16777619);
        return 'legacy-'+(h>>>0).toString(36);
    }
    const shareLabels={
        ru:['Поделиться ссылкой','Отправить картинку','Скачать картинку','Скопировать ссылку','Закрыть','Мессенджер может убрать ссылку у картинки. Её можно скопировать отдельно.','Картинка недоступна. Можно отправить ссылку.'],
        kz:['Сілтемемен бөлісу','Суретті жіберу','Суретті жүктеп алу','Сілтемені көшіру','Жабу','Мессенджер суретпен бірге сілтемені жібермеуі мүмкін. Оны бөлек көшіруге болады.','Сурет қолжетімсіз. Сілтемемен бөлісуге болады.'],
        en:['Share link','Share image','Download image','Copy link','Close','Some apps omit the link when sharing an image. You can copy it separately.','Image unavailable. You can still share the link.']
    };
    let shareGeneration=0;
    function shareCard(kind,id){
        const root='https://recovery-kz.github.io/aa-kazakhstan/';
        const code=window.AA_PREVIEWS?.[kind+'/'+id];
        const url=code?root+'p/'+code+(curLang==='ru'?'':'-'+curLang)+'.html':root+'#'+kind+'/'+encodeURIComponent(id);
        const generation=++shareGeneration;
        const modal=document.getElementById('share-modal'),find=s=>modal.querySelector(s);
        const [link,file,save,copy,close,note,failed]=shareLabels[curLang];
        const pic=find('img'),send=find('#share-file'),download=find('a'),status=find('small');
        const copyURL=async()=>{
            try{await navigator.clipboard.writeText(url);status.textContent=linkCopy[curLang][0]}
            catch{window.prompt(linkCopy[curLang][1],url)}
        };
        find('h2').textContent=featureText().share;
        find('.feature-close').setAttribute('aria-label',close);
        find('.feature-close').onclick=()=>closeFeatureModal('share-modal');
        find('#share-link').textContent=link;
        find('#share-link').hidden=!navigator.share;
        find('#share-link').onclick=async()=>{
            try{await navigator.share({url})}catch(e){if(e.name!=='AbortError')await copyURL()}
        };
        find('#copy-link').textContent=copy;
        find('#copy-link').onclick=copyURL;
        status.textContent='';
        pic.hidden=send.hidden=download.hidden=true;
        pic.removeAttribute('src');
        openFeatureModal('share-modal');
        if(!code)return;
        const src='p/'+code+'.jpg';
        pic.src=src;pic.hidden=false;
        download.href=src;download.download=code+'.jpg';download.textContent=save;download.hidden=false;
        fetch(src).then(r=>{
            if(!r.ok||!r.headers.get('Content-Type')?.startsWith('image/jpeg'))throw Error();
            return r.blob();
        }).then(blob=>{
            if(generation!==shareGeneration||!navigator.canShare||!navigator.share)return;
            const files=[new File([blob],code+'.jpg',{type:'image/jpeg'})];
            const payload={files,text:url};
            if(!navigator.canShare(payload))return;
            send.textContent=file;send.hidden=false;status.textContent=note;
            send.onclick=async()=>{
                try{await navigator.share(payload)}catch(e){if(e.name!=='AbortError')status.textContent=failed}
            };
        }).catch(()=>{
            if(generation===shareGeneration){pic.hidden=download.hidden=true;status.textContent=failed}
        });
    }
    function shareGroup(g){
        if(g)shareCard('group',publicGroupId(g));
    }
    function highlightLinked(tab,container){
        if(linkedCard?.tab!==tab)return;
        const matches=[...container.querySelectorAll('[data-link-id]')].filter(el=>el.dataset.linkId===linkedCard.id);
        if(matches.length===1){
            const card=matches[0];
            card.classList.add('linked-card');
            if(card!==container.firstElementChild){
                const divider=card.previousElementSibling;
                if(divider?.classList.contains('ornament-divider'))container.prepend(card,divider);
                else container.prepend(card);
            }
        }else{
            const error=document.createElement('div');
            error.className='card link-unavailable';
            error.setAttribute('role','status');
            error.textContent=linkCopy[curLang][tab==='groups'?2:3];
            container.prepend(error);
        }
    }
    function openCardLink(hash){
        const m=/^#(group|news)\/(.*)$/.exec(hash);
        if(!m)return false;
        let id='';
        try{id=decodeURIComponent(m[2])}catch{}
        const tab=m[1]==='group'?'groups':'news';
        if(tab==='groups'&&id.startsWith('legacy-')){
            const matched=data.filter(g=>publicGroupId({...g,shareId:null})===id);
            if(matched.length===1)id=publicGroupId(matched[0]);
        }
        linkedCard={tab,id};
        if(tab==='groups')resetGroupsToRoot();
        goTo(tab,null,true);
        history.replaceState({aaApp:true,tab,overlay:null},'',location.pathname+location.search);
        return true;
    }

    function openFeatureModal(id) {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.classList.add('open'); modal.setAttribute('aria-hidden','false'); document.body.classList.add('feature-open');
        pushAppHistory(id);
    }

    function closeFeatureModal(id, fromHistory = false) {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.classList.remove('open'); modal.setAttribute('aria-hidden','true');
        if (!document.querySelector('.feature-modal.open')) document.body.classList.remove('feature-open');
        if (!fromHistory) closeHistoryEntry(id);
    }

    function openQuickActions(g) {
        if (!g) return;
        const t = featureText();
        const id = getGroupId(g); activeQuickGroupId = id;
        const favorite = getFavoriteGroups().has(id);
        const phone = getPrimaryPhone(g); const map = build2GISLink(g); const online = g.online ? (g.a||g.z||'') : (g.z||'');
        document.getElementById('quick-action-title').textContent = g.n;
        document.getElementById('quick-action-grid').innerHTML = `${phone?`<a class="feature-secondary primary" href="tel:${cleanPhone(phone)}">${t.call}</a>`:''}${map?`<a class="feature-secondary" href="${map}" target="_blank" rel="noopener noreferrer">${t.route}</a>`:''}${online?`<a class="feature-secondary" href="${escapeHtml(online)}" target="_blank" rel="noopener noreferrer">${t.online}</a>`:''}<button class="feature-secondary" type="button" data-quick-action="favorite">${favorite?t.unfavorite:t.favorite}</button><button class="feature-secondary" type="button" data-quick-action="calendar">${t.inCalendar}</button><button class="feature-secondary" type="button" data-quick-action="share">${t.share}</button>`;
        openFeatureModal('quick-action-modal');
    }

    function openCalendar(g) {
        if (!g) return;
        const next = getNextMeeting(g,false);
        if (!next) { showAppStatus(i18n[curLang].noSchedule); return; }
        activeCalendarGroupId = getGroupId(g);
        document.getElementById('calendar-title').textContent = featureText().calendarTitle;
        document.getElementById('calendar-note').textContent = `${g.n} · ${formatNextMeeting(next)} · ${curLang==='kz'?'Қазақстан (UTC+5)':curLang==='en'?'Kazakhstan (UTC+5)':'Казахстан (UTC+5)'}`;
        document.querySelector('[data-calendar-mode="once"]').textContent = featureText().calendarOnce;
        document.querySelector('[data-calendar-mode="weekly"]').textContent = featureText().calendarWeekly;
        openFeatureModal('calendar-modal');
    }

    function icsDate(date) {
        return date.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
    }

    function icsEscape(value) {
        return String(value||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
    }

    function foldCalendarLine(line) {
        let result='',bytes=0;
        const encoder=new TextEncoder();
        for(const character of line) {
            const size=encoder.encode(character).length;
            if(bytes+size>75){result+='\r\n ';bytes=1;}
            result+=character;bytes+=size;
        }
        return result;
    }

    function calendarDescription(g) {
        const phone = Array.isArray(g.p) ? g.p.join(' · ') : getPrimaryPhone(g);
        const map = g.online ? '' : build2GISLink(g);
        const online = g.online ? (g.a||g.z||'') : (g.z||'');
        return [g.n,g.c,g.online?featureText().formatOnline:localizedGroupAddress(g),localizeSchedule(g.t),localizedGroupNote(g),phone,map,online,(curLang==='kz'?'Қазақстан АА':curLang==='en'?'AA Kazakhstan':'АА Казахстана')+': https://recovery-kz.github.io/aa-kazakhstan/',curLang==='kz'?'Жиналыстар уақыты: Қазақстан (UTC+5)':curLang==='en'?'Meeting times: Kazakhstan (UTC+5)':'Время собраний: Казахстан (UTC+5)'].filter(Boolean).join('\n');
    }
    function downloadCalendar(g, weekly) {
        const next = getNextMeeting(g,false);
        if (!next) return;
        const occurrences=weekly ? (g.sc||[]).map(slot=>schedule.nextMeeting({...g,sc:[slot]},false)) : [next];
        const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//AA Kazakhstan//App//RU','CALSCALE:GREGORIAN','X-WR-TIMEZONE:Asia/Almaty'];
        occurrences.filter(Boolean).forEach((meeting,index)=>{
            lines.push('BEGIN:VEVENT',`UID:${Date.now()}-${index}-${Math.random().toString(36).slice(2)}@aa-kazakhstan`,`DTSTAMP:${icsDate(new Date())}`,`DTSTART:${icsDate(meeting.start)}`,`DTEND:${icsDate(meeting.end)}`,`SUMMARY:${icsEscape(g.n)}`,`LOCATION:${icsEscape(g.a||g.z||'')}`,`DESCRIPTION:${icsEscape(calendarDescription(g)+'\n'+(curLang==='kz'?'Уақыт: Қазақстан (UTC+5)':curLang==='en'?'Time: Kazakhstan (UTC+5)':'Время: Казахстан (UTC+5)'))}`);
            if(weekly) lines.push('RRULE:FREQ=WEEKLY');
            lines.push('END:VEVENT');
        });
        lines.push('END:VCALENDAR');
        const blob = new Blob([lines.map(foldCalendarLine).join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'});
        const link = document.createElement('a'); link.href=URL.createObjectURL(blob); link.download=`aa-${g.n.replace(/[^a-zа-яё0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()}.ics`; link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),1000);
        showAppStatus(featureText().calendarSaved); closeFeatureModal('calendar-modal'); trackEvent('group_calendar',g.n,{repeat:weekly?'weekly':'once'});
    }

    function renderWhatsNewContent() {
        const cover=document.getElementById('release-cover');
        cover.onerror=()=>{cover.style.display='none'};
        if(!cover.hasAttribute('src'))cover.src=cover.dataset.src;
        const push=document.getElementById('release-push');
        const copy={
            ru:['Разрешить уведомления','Получать новости и сообщения о новых версиях','Уведомления включены','Не удалось включить. Проверьте разрешения в браузере и настройки телефона.'],
            kz:['Хабарландыруларға рұқсат беру','Жаңалықтар мен жаңа нұсқалар туралы хабар алу','Хабарландырулар қосылды','Қосу мүмкін болмады. Браузер мен телефон баптауларын тексеріңіз.'],
            en:['Allow notifications','Get news and app updates','Notifications enabled','Could not enable notifications. Check browser and phone permissions.']
        }[curLang];
        const note=document.getElementById('release-status');
        push.hidden=Background.subscribed();
        note.textContent=push.hidden?'':copy[1];
        push.textContent=copy[0];
        push.onclick=async()=>{
            push.disabled=true;
            note.textContent='…';
            try{
                push.hidden=!!(await Background.allowNews());
            }finally{
                push.disabled=false;
                note.textContent=push.hidden?copy[2]:copy[3];
            }
        };
        const t = featureText();
        document.querySelector('#whats-new-modal .feature-kicker').textContent = `${curLang === 'en' ? 'Version' : curLang === 'kz' ? 'Нұсқа' : 'Версия'} ${APP_VERSION}`;
        document.getElementById('whats-new-title').textContent = t.whatsNew;
        document.getElementById('whats-new-close').textContent = t.understood;
        document.getElementById('release-details').textContent = {ru:'Все изменения в 4.0',kz:'4.0 нұсқасындағы барлық өзгерістер',en:'Explore all changes in 4.0'}[curLang];
        document.getElementById('whats-new-list').innerHTML = releaseChanges[curLang].map(item => `<li>${escapeHtml(item)}</li>`).join('');
    }

    function showWhatsNew() {
        if (localStorage.getItem(WHATS_NEW_STORAGE_KEY) === '1') return false;
        renderWhatsNewContent();
        openFeatureModal('whats-new-modal');localStorage.setItem(WHATS_NEW_STORAGE_KEY,'1');
        return true;
    }

    function showCoachmark(kind='swipe') {
        let seen={}; try{seen=JSON.parse(localStorage.getItem(COACHMARK_STORAGE_KEY)||'{}');}catch(error){}
        if(seen[kind]) return;
        const box=document.getElementById('coachmark');
        box.dataset.kind=kind; document.getElementById('coachmark-text').textContent=kind==='favorite'?featureText().favoriteTip:featureText().swipeTip; document.getElementById('coachmark-close').textContent=featureText().understood; box.classList.add('show');
    }

    function dismissCoachmark() {
        const box=document.getElementById('coachmark'); const kind=box.dataset.kind||'swipe'; let seen={}; try{seen=JSON.parse(localStorage.getItem(COACHMARK_STORAGE_KEY)||'{}');}catch(error){} seen[kind]=true; localStorage.setItem(COACHMARK_STORAGE_KEY,JSON.stringify(seen)); box.classList.remove('show');
    }

    function renderDataLoadError() {
        const t=featureText(); const c=document.getElementById('list-container');
        if(c) c.innerHTML=`<div class="card error-state"><div class="state-icon">↻</div><div class="state-title">${t.loadTitle}</div><div class="state-text">${t.loadText}</div><div class="state-actions"><button class="group-action primary" type="button" data-retry-app>${t.retry}</button><a class="group-action" href="tel:+77072080553">${t.help}</a></div></div>`;
        const nearest=document.getElementById('nearest-favorite-card'); if(nearest) nearest.hidden=true;
    }

    function toggleTheme() {
        const isDark = document.body.classList.toggle('dark-mode');
        localStorage.setItem('aa_theme', isDark ? 'dark' : 'light');
        document.getElementById('theme-icon').innerHTML = isDark ? '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>' : '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>';
        const themeColor = isDark ? '#080A0D' : '#FAF0E6';
        document.querySelector('meta[name="theme-color"]').setAttribute('content', themeColor);
        const label=isDark?(curLang==='en'?'Enable light theme':curLang==='kz'?'Ашық тақырыпты қосу':'Включить светлую тему'):(curLang==='en'?'Enable dark theme':curLang==='kz'?'Қараңғы тақырыпты қосу':'Включить тёмную тему');
        document.getElementById('theme-icon').setAttribute('aria-label',label);
    }

    function toggleAcc(id, btn) {
        const el = document.getElementById(id);
        if (!el || !btn) return;
        const isOpen = el.style.display === 'block';

        // Вложенные комитеты раскрываются независимо и не закрывают общий раздел.
        if (btn.classList.contains('committee-btn')) {
            el.style.display = isOpen ? 'none' : 'block';
            btn.classList.toggle('open', !isOpen);
            btn.setAttribute('aria-expanded', String(!isOpen));
            return;
        }

        // Для верхнего уровня сохраняем поведение обычного аккордеона.
        document.querySelectorAll('.acc-content:not(.committee-content)').forEach(c => c.style.display = 'none');
        document.querySelectorAll('.acc-btn:not(.committee-btn)').forEach(b => {
            b.classList.remove('open');
            b.setAttribute('aria-expanded', 'false');
        });
        if (!isOpen) {
            el.style.display = 'block';
            btn.classList.add('open');
            btn.setAttribute('aria-expanded', 'true');
        }
    }

    function openStructureImage() {
        const modal = document.getElementById('structure-image-modal');
        if (!modal) return;
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('structure-image-open');
        pushAppHistory('structure-image-modal');
    }

    function closeStructureImage(fromHistory = false) {
        const modal = document.getElementById('structure-image-modal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('structure-image-open');
        if (!fromHistory) closeHistoryEntry('structure-image-modal');
    }


    function setTrustCallState(id, phone) {
        const link = document.getElementById(`call-${id}`);
        const clean = cleanPhone(phone || '');
        if (clean) {
            link.href = `tel:${clean}`;
            link.classList.remove('disabled');
        } else {
            link.href = '#';
            link.classList.add('disabled');
        }
    }

    function saveTrust(id) {
        const n = document.getElementById(`tr-n-${id}`).value;
        const p = document.getElementById(`tr-p-${id}`).value;
        localStorage.setItem(`aa_trust_n_${id}`, n);
        localStorage.setItem(`aa_trust_p_${id}`, p);
        setTrustCallState(id, p);
    }

    function saveNotes(val) {
        const status = document.getElementById('save-status');
        if (saveTimeout) clearTimeout(saveTimeout);
        try {
            localStorage.setItem('aa_user_notes', val);
            if (status) {
                status.innerText = i18n[curLang].saveDone;
                status.classList.add('show');
                saveTimeout = setTimeout(() => status.classList.remove('show'), 2000);
            }
        } catch (error) {
            if (status) { status.innerText = i18n[curLang].notesSaveError; status.classList.add('show'); }
        }
    }

    function updateMedalProgress(totalDays, startDateVal) {
        const now = new Date();
        const list = Awards.timeline(startDateVal, firstTime(), now);
        const i = list.findIndex(m => m.at > now);
        if(i<0)return;
        const targetDate = list[i].at;
        const lastMilestoneDate = i ? list[i-1].at : new Date(startDateVal+'T'+(firstTime()||'00:00'));
        const totalInterval = targetDate - lastMilestoneDate;
        const timePassed = now - lastMilestoneDate;
        const progress = totalInterval > 0 ? Math.min(100, Math.max(0, (timePassed / totalInterval) * 100)) : 100;
        document.getElementById('medal-fill-main').style.width = `${progress}%`;
        const daysLeft = Math.max(0, Math.ceil((targetDate - now) / 86400000));
        document.getElementById('medal-info-text').innerText = `${i18n[curLang].nextMedal}: ${i18n[curLang].left} ${daysLeft} ${plural(daysLeft, i18n[curLang].units[2])}`;
    }

    function saveSoberDate(v) {
        localStorage.setItem('aa_sober_v3', v);
        // Clean up old keys if they exist, to rely on a single source of truth
        localStorage.removeItem('aa_sober');
        localStorage.removeItem('sobriety_date');
        localStorage.removeItem('soberDate');
    }

    function getSavedSoberDate() {
        return localStorage.getItem('aa_sober_v3')
            || localStorage.getItem('aa_sober')
            || localStorage.getItem('sobriety_date')
            || localStorage.getItem('soberDate')
            || '';
    }

    function setCounterEmpty(isEmpty) {
        const card = document.querySelector('.counter-card');
        if (card) card.classList.toggle('is-empty', isEmpty);
        const empty = document.getElementById('counter-empty');
        if (empty) empty.hidden = !isEmpty;
    }

    function updateDate(v) {
        if (!v) { setCounterEmpty(true); if (newFeaturesReady) renderAnniversary(); return; }
        setCounterEmpty(false);
        const localToday=new Date();
        const maxDate=`${localToday.getFullYear()}-${String(localToday.getMonth()+1).padStart(2,'0')}-${String(localToday.getDate()).padStart(2,'0')}`;
        document.getElementById('date-input').max=maxDate;
        if(v>maxDate){v=maxDate;document.getElementById('date-input').value=v;}
        saveSoberDate(v);
        const s = new Date(v+'T'+(firstTime()||'00:00'));
        const n = new Date();
        let months=(n.getFullYear()-s.getFullYear())*12+n.getMonth()-s.getMonth();
        const anchor=i=>new Date(s.getFullYear(),s.getMonth()+i,
            Math.min(s.getDate(),new Date(s.getFullYear(),s.getMonth()+i+1,0).getDate()),s.getHours(),s.getMinutes());
        if(months>0 && anchor(months)>n)months--;
        const y=Math.floor(months/12), m=months%12;
        const d=Math.max(0,Math.floor((n-anchor(months))/86400000));
        const tD = Math.max(0, Math.floor((n - s) / 86400000));

        // Update complex display with separate ornamental units
        const units = [y, m, d];
        const baseLabels = i18n[curLang].soberUnitsShort;
        let yearLabel = baseLabels[0];
        if (curLang === 'ru') {
            yearLabel = plural(y, ['год','года','лет']);
        }
        const labels = curLang === 'en'
            ? [y === 1 ? 'year' : 'years', 'mo.', d === 1 ? 'day' : 'days']
            : [yearLabel, baseLabels[1], baseLabels[2]];
        const complexDisplay = document.getElementById('complex-sober-display');
        complexDisplay.innerHTML = units.map((val, i) => `
            <div class="sober-unit">
                <div class="sober-num">${val}</div>
                <div class="sober-label">${labels[i]}</div>
            </div>
        `).join('');

        document.getElementById('total-days-display').innerText = `${i18n[curLang].total} ${tD} ${plural(tD, i18n[curLang].units[2])}`;
        updateMedalProgress(tD, v);
        if (newFeaturesReady) {renderAnniversary();syncBackground();}
    }

    function setLang(lang) {
        if (!i18n[lang]) lang = 'ru';
        // Считаем только настоящую смену языка, а не установку языка при каждом запуске.
        if (lang !== curLang) trackEvent('language_switch', lang);
        curLang = lang;
        document.documentElement.lang = lang === 'kz' ? 'kk' : lang;
        localStorage.setItem('aa_lang', lang);
        document.querySelectorAll('.lang-btn').forEach(b => b.classList.remove('active'));
        document.getElementById(`l-${lang}`).classList.add('active');
        document.querySelectorAll('[data-first-lang]').forEach(button => button.classList.toggle('active', button.dataset.firstLang === lang));
        const d = i18n[lang];
        document.getElementById('t-head').innerText = d.head;
        document.getElementById('t-mot-lab').innerText = d.motLab;
        document.getElementById('t-kaspi').innerText = d.kaspi;
        document.getElementById('t-kaspi-note').innerText = d.kaspiNote;
        updateFreshnessDisplay();
        document.getElementById('todayFilter').innerText = d.todayBtn;
        // Тема «Степь»: без эмодзи и без крика заглавными — обычный регистр предложения.
        const sentenceCase = text => { const clean = String(text || '').replace(/^[^\p{L}\p{N}]+/u, '').trim(); const lower = clean.toLocaleLowerCase(lang === 'en' ? 'en' : 'ru'); return lower.charAt(0).toLocaleUpperCase() + lower.slice(1); };
        document.getElementById('btn-sos-main').innerText = sentenceCase(d.sosMain);
        document.getElementById('sos-ru-text').innerText = sentenceCase(d.sosRu);
        document.getElementById('sos-kz-text').innerText = sentenceCase(d.sosKz);
        const homeText = HOME_TEXT[lang] || HOME_TEXT.ru;
        document.getElementById('sos-main-note').innerText = homeText.sosNote;
        document.getElementById('counter-empty-title').innerText = homeText.counterTitle;
        document.getElementById('counter-empty-text').innerText = homeText.counterText;
        document.getElementById('date-input-label').innerText = homeText.dateLabel;
        document.getElementById('n-prof').innerText = d.nProf;
        document.getElementById('trust-head-text').innerText = d.trustHead;
        document.getElementById('prayer-head-text').innerText = d.prayerHead;
        document.getElementById('notes-head-text').innerText = d.notesHead;
        document.getElementById('notifications-head-text').innerText = d.notificationsHead;
        document.getElementById('notification-center-title').innerText = d.notificationCenter;
        document.getElementById('notification-read-all').innerText = d.notificationReadAll;
        document.getElementById('notif-master-title').innerText = d.notifMasterTitle;
        document.getElementById('notif-master-note').innerText = d.notifMasterNote;
        document.getElementById('notif-reflection-title').innerText = d.notifReflectionTitle;
        document.getElementById('notif-reflection-note').innerText = d.notifReflectionNote;
        document.getElementById('notif-news-title').innerText = d.notifNewsTitle;
        document.getElementById('notif-news-note').innerText = d.notifNewsNote;
        document.getElementById('notif-today-title').innerText = d.notifTodayTitle;
        document.getElementById('notif-today-note').innerText = d.notifTodayNote;
        document.getElementById('notif-favorites-title').innerText = d.notifFavoritesTitle;
        document.getElementById('notif-favorites-note').innerText = d.notifFavoritesNote;
        document.getElementById('notif-browser-title').innerText = d.notifBrowserTitle;
        document.getElementById('notif-browser-note').innerText = d.notifBrowserNote;
        document.getElementById('notif-before-title').innerText = d.notifBeforeTitle;
        document.getElementById('notification-button').setAttribute('aria-label', d.notificationCenter);
        document.getElementById('city-setting-title').innerText = d.citySettingTitle;
        document.getElementById('city-setting-note').innerText = d.citySettingNote;
        document.getElementById('city-setting-open').innerText = d.cityChange;
        document.getElementById('settings-head-text').innerText = d.settingsHead;
        document.getElementById('settings-version-label').innerText = d.versionLabel;
        document.getElementById('settings-update-label').innerText = d.updateLabel;
        renderEnglishProfile();
        renderPrinciples(lang);
        updateCitySettingDisplay();

        document.getElementById('quick-today-text').innerText = d.quickToday;
        document.getElementById('quick-favorites-text').innerText = d.quickFavorites;
        document.getElementById('group-filter-mycity').innerText = d.myCity;
        document.getElementById('todayFilter').innerText = d.todayBtn.replace('📅 ', '');
        document.getElementById('group-filter-favorites').innerText = d.favorites.replace('★ ', '');
        document.getElementById('group-filter-online').innerText = d.onlineFilter;
        document.getElementById('city-onboarding-title').innerText = d.chooseCityTitle;
        document.getElementById('city-onboarding-note').innerText = d.chooseCityNote;
        document.getElementById('city-onboarding-save').innerText = d.saveCity;
        document.getElementById('city-onboarding-all').innerText = d.showAllCities;
        document.getElementById('text-size-title').innerText = d.textSizeTitle;
        document.getElementById('text-size-normal').innerText = d.textSizeNormal;
        document.getElementById('text-size-large').innerText = d.textSizeLarge;
        const ft=featureText();
        document.getElementById('group-filter-remote').textContent=remoteLabel();
        document.getElementById('schedule-timezone').textContent=curLang==='kz'?'Жиналыстар уақыты: Қазақстан (UTC+5)':curLang==='en'?'Meeting times: Kazakhstan (UTC+5)':'Время собраний: Казахстан (UTC+5)';
        syncGroupFilters();
        document.getElementById('group-search').placeholder=ft.searchPlaceholder;
        document.getElementById('group-search').setAttribute('aria-label',ft.searchPlaceholder);
        document.getElementById('show-app-qr').textContent=ft.qrTitle;
        document.getElementById('app-qr-title').textContent=ft.qrTitle;
        document.getElementById('app-qr-note').textContent=ft.qrNote;
        document.getElementById('app-qr-save').textContent=ft.qrSave;
        document.getElementById('quick-action-title').textContent=ft.actions;
        document.getElementById('calendar-title').textContent=ft.calendarTitle;
        document.getElementById('settings-version-value').textContent=APP_VERSION;
        document.getElementById('theme-icon').setAttribute('aria-label',document.body.classList.contains('dark-mode')?(lang==='en'?'Enable light theme':lang==='kz'?'Ашық тақырыпты қосу':'Включить светлую тему'):(lang==='en'?'Enable dark theme':lang==='kz'?'Қараңғы тақырыпты қосу':'Включить тёмную тему'));
        [['ru','Русский'],['kz','Қазақша'],['en','English']].forEach(([code,label])=>{const button=document.getElementById(`l-${code}`);button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',code===lang?'true':'false');});

        const newsLanguageNote = document.getElementById('news-language-note');
        if (newsLanguageNote) {
            newsLanguageNote.hidden = true;
        }
        setEnglishOnlyText('backup-title', i18n.en.backupTitle);
        setEnglishOnlyText('export-data', i18n.en.exportData);
        setEnglishOnlyText('restore-data', i18n.en.restoreData);
        setEnglishOnlyText('install-banner-text', i18n.en.installText);
        setEnglishOnlyText('install-app', i18n.en.installAction);
        setEnglishOnlyText('first-run-title', i18n.en.firstRunLanguage);
        setEnglishOnlyText('first-run-note-1', i18n.en.firstRunLanguageNote);
        setEnglishOnlyText('first-run-city-title', i18n.en.firstRunCity);
        setEnglishOnlyText('first-run-note-2', i18n.en.firstRunCityNote);
        setEnglishOnlyText('first-run-group-title', i18n.en.firstRunGroup);
        setEnglishOnlyText('first-run-note-3', i18n.en.firstRunGroupNote);
        setEnglishOnlyText('first-run-back', i18n.en.firstRunBack);
        setEnglishOnlyText('schedule-updated-value', i18n.en.scheduleDate);
        if(lang==='kz') {
            const labels={'backup-title':'Сақтық көшірме','export-data':'Деректерімді экспорттау','restore-data':'Деректерді қалпына келтіру','install-banner-text':'Қазақстан АА қолданбасын телефонға орнатыңыз','install-app':'Орнату','first-run-back':'Артқа'};
            Object.entries(labels).forEach(([id,text])=>{const el=document.getElementById(id);if(el)el.textContent=text;});
        }
        document.getElementById('schedule-updated-value').textContent=lang==='kz'?'2026 жылғы 30 қыркүйек':lang==='en'?'September 30, 2026':'30 сентября 2026';
        for(let i=0;i<5;i++) {
            const labels=lang==='kz'?['Сенімді адамның аты','Сенімді адамның телефоны','Сенімді адамға қоңырау шалу']:lang==='en'?['Trusted contact name','Trusted contact phone','Call trusted contact']:['Имя доверенного лица','Телефон доверенного лица','Позвонить доверенному лицу'];
            ['tr-n-','tr-p-','call-'].forEach((prefix,j)=>document.getElementById(prefix+i).setAttribute('aria-label',`${labels[j]} ${i+1}`));
        }
        document.getElementById('install-close')?.setAttribute('aria-label', lang === 'en' ? i18n.en.closeAction : lang === 'kz' ? 'Жабу' : 'Закрыть');
        document.getElementById('book-modal-close')?.setAttribute('aria-label', lang === 'en' ? i18n.en.closeAction : lang === 'kz' ? 'Жабу' : 'Закрыть');
        document.getElementById('structure-image-close')?.setAttribute('aria-label', lang === 'en' ? i18n.en.closeAction : lang === 'kz' ? 'Жабу' : 'Закрыть');
        ['app-qr-close','quick-action-close','calendar-close','first-time-close','notification-close'].forEach(id => document.getElementById(id)?.setAttribute('aria-label', d.closeAction));
        document.getElementById('coachmark-close')?.setAttribute('aria-label', d.closeTip);
        document.getElementById('coachmark-close').textContent = ft.understood;
        const coachmark = document.getElementById('coachmark');
        if (coachmark.classList.contains('show')) document.getElementById('coachmark-text').textContent = coachmark.dataset.kind === 'favorite' ? ft.favoriteTip : ft.swipeTip;
        document.getElementById('group-search-clear').setAttribute('aria-label', d.clearSearch);
        document.querySelector('.bottom-nav').setAttribute('aria-label', d.mainNavigation);
        document.querySelector('.library-call').setAttribute('aria-label', d.literatureCall);
        document.querySelector('.app-qr-image').alt = d.qrAlt;
        document.querySelector('header img')?.setAttribute('alt', d.logoAlt);
        document.getElementById('user-notes').setAttribute('aria-label', d.notesHead);
        document.getElementById('date-input').setAttribute('aria-label', lang === 'en' ? 'Sobriety start date' : lang === 'kz' ? 'Байсалдылықтың басталу күні' : 'Дата начала трезвости');
        const minuteOptions = document.querySelectorAll('#notif-before option');
        minuteOptions.forEach((option, index) => {
            if (!option.dataset.defaultText) option.dataset.defaultText = option.textContent;
            option.textContent = d.minuteOptions[index];
        });
        document.querySelectorAll('.nav-item').forEach((button, index) => {
            const label = index < 4 ? d.nav[index] : d.nProf;
            button.setAttribute('aria-label', label);
        });
        const splash = document.getElementById('app-splash');
        if (splash) splash.setAttribute('aria-label', lang === 'en' ? 'App loading' : lang === 'kz' ? 'Қолданба жүктелуде' : 'Приложение загружается');
        const splashTitle = document.querySelector('.app-splash-title');
        const splashTagline = document.querySelector('.app-splash-tagline');
        [splashTitle, splashTagline].forEach(element => {
            if (element && !element.dataset.defaultText) element.dataset.defaultText = element.textContent;
        });
        if (splashTitle) splashTitle.textContent = lang === 'en' ? 'AA Kazakhstan' : splashTitle.dataset.defaultText;
        if (splashTagline) splashTagline.textContent = lang === 'en' ? 'There is a way out' : splashTagline.dataset.defaultText;
        document.title = lang === 'en' ? 'AA Kazakhstan' : lang === 'kz' ? 'Қазақстан АА' : 'АА Казахстана';

        document.getElementById('prayer-content').innerText = d.prayer;
        document.getElementById('user-notes').placeholder = d.placeholder;
        document.getElementById('save-status').innerText = d.saveDone;
        document.getElementById('t-lit-com').innerText = d.litCom;
        document.getElementById('t-lit-price').innerText = d.litPrice;
        const bookFilterButtons = document.querySelectorAll('.book-filter');
        if (bookFilterButtons.length === 3) {
            bookFilterButtons[0].innerText = d.bookAll;
            bookFilterButtons[1].innerText = d.bookRu;
            bookFilterButtons[2].innerText = d.bookKz;
        }
        document.querySelectorAll('.nav-txt').forEach((el, i) => { if (d.nav[i]) el.innerText = d.nav[i]; });
        for (let i = 0; i < 5; i++) {
            document.getElementById(`tr-n-${i}`).placeholder = d.trustName;
            document.getElementById(`tr-p-${i}`).placeholder = d.trustPhone;
        }
        rebuildCityOptions();
        renderNearestFavorite();
        updateDate(document.getElementById('date-input').value);
        if (currentReflectionsData) renderMotivationFromData(currentReflectionsData);
        if (currentNewsData) renderNews(currentNewsData);
        renderFirstRun();
        if (document.getElementById('tab-lit').classList.contains('active')) renderLit();
        if (activeBookIndex !== null) openBook(activeBookIndex, true);
        if (document.getElementById('tab-groups').classList.contains('active')) renderGroups();
        renderNotificationCenter();
        if (document.getElementById('whats-new-modal').classList.contains('open')) renderWhatsNewContent();
        if (newFeaturesReady) applyFeatureTexts();
        if (window.AAHoliday) window.AAHoliday.setLang(lang);
    }

    function renderPrinciples(lang) {
        const content = principles && principles[lang];
        if (!content) return;

        ['steps', 'traditions', 'concepts'].forEach(sectionName => {
            const section = content[sectionName];
            const title = document.getElementById(`${sectionName}-title`);
            const container = document.getElementById(`${sectionName}-content`);
            if (!section || !title || !container) return;

            title.innerText = section.title;
            container.innerHTML = `
                <p class="principles-intro">${escapeHtml(section.intro)}</p>
                <ol class="principles-list">
                    ${section.items.map(item => `<li class="principles-item"><span class="principles-text">${escapeHtml(item)}</span></li>`).join('')}
                </ol>
            `;
        });
    }

    let appStatusTimer = null;

    function showAppStatus(message, duration = 2600) {
        const el = document.getElementById('app-status');
        if (!el || !message) return;
        clearTimeout(appStatusTimer);
        el.textContent = message;
        el.classList.add('show');
        appStatusTimer = setTimeout(() => el.classList.remove('show'), duration);
    }

    function applyTextSize(size) {
        const large = size === 'large';
        document.body.classList.toggle('large-text', large);
        localStorage.setItem('aa_text_size', large ? 'large' : 'normal');
        document.querySelectorAll('[data-text-size]').forEach(button => {
            button.classList.toggle('active', button.dataset.textSize === (large ? 'large' : 'normal'));
            button.setAttribute('aria-pressed', button.classList.contains('active') ? 'true' : 'false');
        });
    }

    function getPrimaryPhone(g) {
        return g && Array.isArray(g.p) && g.p.length ? g.p[0] : '';
    }

    const GROUP_MORE_TEXT = { ru: 'Подробнее: телефоны, календарь', kz: 'Толығырақ: телефондар, күнтізбе', en: 'More: phones, calendar' };

    // part='main' — главные кнопки карточки (позвонить, маршрут, онлайн),
    // part='more' — второстепенные (календарь, поделиться) внутри «Подробнее».
    function buildGroupActions(g, part = 'all') {
        const d = i18n[curLang];
        const phone = getPrimaryPhone(g);
        const map = (!g.online && g.a) ? build2GISLink(g) : '';
        const online = g.online && g.a ? g.a : (g.z || '');
        const actions = [];
        if (phone) actions.push(`<a href="tel:${cleanPhone(phone)}" class="group-action primary" data-track="group_phone" data-phone="${escapeHtml(phone)}">${d.callAction}</a>`);
        if (map) actions.push(`<a href="${map}" target="_blank" rel="noopener noreferrer" class="group-action" data-track="map_open" data-group="${escapeHtml(g.n)}" data-city="${escapeHtml(g.c)}">${d.route}</a>`);
        if (online) actions.push(`<a href="${escapeHtml(online)}" target="_blank" rel="noopener noreferrer" class="group-action${actions.length % 2 === 0 ? ' full' : ''}" data-online-action="true" data-track="open_online" data-group="${escapeHtml(g.n)}" data-city="${escapeHtml(g.c)}">${g.chat ? d.openChat : d.openZoom}</a>`);
        if (part === 'more') actions.length = 0;
        if(part==='main')actions.push(`<button type="button" class="group-action share full" data-group-action="share" data-group-id="${escapeHtml(getGroupId(g))}">${featureText().share}</button>`);
        if (part === 'main') return actions.join('');
        const groupId=escapeHtml(getGroupId(g));
        actions.push(`<button type="button" class="group-action calendar" data-group-action="calendar" data-group-id="${groupId}">${featureText().inCalendar}</button>`);
        return actions.join('');
    }

    function goTo(tab, direction = null, fromHistory = false) {
        if (!TAB_ORDER.includes(tab)) return;
        const previousTab = getActiveTab();

        if(linkedCard?.tab!==tab)linkedCard=null;
        if(!linkedCard)trackEvent('open_tab', tab, direction ? { navigation_method: 'swipe', swipe_direction: direction } : {});
        document.querySelectorAll('.content-section').forEach(section => {
            section.classList.remove('active', 'swipe-from-right', 'swipe-from-left');
        });
        document.querySelectorAll('.nav-item').forEach(button => button.classList.remove('active-nav'));

        const targetSection = document.getElementById(`tab-${tab}`);
        targetSection.classList.add('active');
        if(tab==='news')updateNewsDot(currentNewsData);

        if (direction === 'left') targetSection.classList.add('swipe-from-right');
        if (direction === 'right') targetSection.classList.add('swipe-from-left');

        document.getElementById(`btn-${tab === 'profile' ? 'p' : tab[0]}`).classList.add('active-nav');

        if (tab === 'news') loadNews();
        if (tab === 'lit') renderLit();
        // Подсказка привязана к своему разделу и не должна «переезжать» на другие вкладки.
        const coachmark = document.getElementById('coachmark');
        if (coachmark?.classList.contains('show') && !(tab === 'groups' && coachmark.dataset.kind === 'favorite')) coachmark.classList.remove('show');
        if (tab === 'groups') { renderGroups(); setTimeout(()=>{ if (!linkedCard && getActiveTab() === 'groups') showCoachmark('favorite'); },500); }
        window.scrollTo(0, 0);
        if (!fromHistory && tab !== previousTab) pushAppHistory();
    }

    function getActiveTab() {
        const activeSection = document.querySelector('.content-section.active');
        return activeSection ? activeSection.id.replace('tab-', '') : 'counter';
    }

    function isSwipeBlockedTarget(target) {
        return Boolean(target.closest(
            'input, textarea, select, option, button, a, [contenteditable="true"], .book-item, .news-carousel'
        ));
    }

    function handleTouchStart(event) {
        if (event.touches.length !== 1) {
            swipeBlocked = true;
            return;
        }

        const touch = event.touches[0];
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        touchStartTime = Date.now();
        swipeBlocked = isSwipeBlockedTarget(event.target);
    }

    function handleTouchEnd(event) {
        if (swipeBlocked || !event.changedTouches.length) return;

        const touch = event.changedTouches[0];
        const deltaX = touch.clientX - touchStartX;
        const deltaY = touch.clientY - touchStartY;
        const elapsed = Date.now() - touchStartTime;

        const isHorizontalSwipe =
            Math.abs(deltaX) >= SWIPE_MIN_DISTANCE &&
            Math.abs(deltaX) > Math.abs(deltaY) * 1.25 &&
            Math.abs(deltaY) <= SWIPE_MAX_VERTICAL_DRIFT &&
            elapsed <= 800;

        if (!isHorizontalSwipe) return;

        const currentTab = getActiveTab();
        const currentIndex = TAB_ORDER.indexOf(currentTab);

        if (deltaX < 0 && currentIndex < TAB_ORDER.length - 1) {
            goTo(TAB_ORDER[currentIndex + 1], 'left');
        } else if (deltaX > 0 && currentIndex > 0) {
            goTo(TAB_ORDER[currentIndex - 1], 'right');
        }
    }

    function loadTrust() {
        for (let i = 0; i < 5; i++) {
            const n = localStorage.getItem(`aa_trust_n_${i}`) || '';
            const p = localStorage.getItem(`aa_trust_p_${i}`) || '';
            document.getElementById(`tr-n-${i}`).value = n;
            document.getElementById(`tr-p-${i}`).value = p;
            setTrustCallState(i, p);
        }
        for(let i=0;i<5;i++){document.getElementById(`tr-n-${i}`).setAttribute('aria-label',`Имя доверенного лица ${i+1}`);document.getElementById(`tr-p-${i}`).setAttribute('aria-label',`Телефон доверенного лица ${i+1}`);document.getElementById(`call-${i}`).setAttribute('aria-label',`Позвонить доверенному лицу ${i+1}`);}
        document.getElementById('user-notes').value = localStorage.getItem('aa_user_notes') || '';
    }

    function getBookCover(index, book, compact = false) {
        if (book.img) {
            return `
                <div class="book-cover book-cover-real">
                    <img class="book-cover-image" src="${escapeHtml(book.img)}" alt="${escapeHtml(book.n)}" loading="lazy" decoding="async">
                </div>
            `;
        }
        const language = book.l === 'рус' ? 'RU' : 'ҚАЗ';
        return `
            <div class="book-cover book-cover-${index % 25}">
                <div class="book-cover-mark">АА</div>
                <div class="book-cover-title">${escapeHtml(book.n)}</div>
                <div class="book-cover-mark" style="width:auto;height:auto;border:none;border-radius:0;justify-content:flex-start;font-size:9px;">${language}</div>
            </div>
        `;
    }

    function renderLit() {
        const c = document.getElementById('book-list');
        const filteredBooks = books
            .map((book, index) => ({ book: localizedBook(book), index }))
            .filter(item => currentBookFilter === 'all' || item.book.l === currentBookFilter);

        c.innerHTML = filteredBooks.map(({ book, index }) => `
            <button type="button" class="book-item" data-book-index="${index}" aria-label="${escapeHtml(book.n)}">
                ${getBookCover(index, book)}
                <div class="book-meta">
                    <div class="book-title">${escapeHtml(book.n)}</div>
                    <span class="lang-tag lang-${book.l === 'рус' ? 'ru' : 'kz'}">${escapeHtml(book.l === 'рус' ? i18n[curLang].bookRu : i18n[curLang].bookKz)}</span>
                </div>
            </button>
        `).join('');
    }

    function setBookFilter(filter) {
        currentBookFilter = filter;
        document.querySelectorAll('.book-filter').forEach(button => {
            button.classList.toggle('active', button.dataset.bookFilter === filter);
        });
        trackEvent('book_filter', filter);
        renderLit();
    }

    function openBook(index, refreshOnly = false) {
        const rawBook = books[Number(index)];
        if (!rawBook) return;
        const book = localizedBook(rawBook);
        activeBookIndex = Number(index);
        const d = i18n[curLang];
        const content = document.getElementById('book-modal-content');
        content.innerHTML = `
            <div class="book-modal-head">
                <div class="book-modal-cover">${getBookCover(activeBookIndex, book, true)}</div>
                <div class="book-modal-main">
                    <div class="book-modal-title" id="book-modal-title">${escapeHtml(book.n)}</div>
                    <span class="lang-tag lang-${book.l === 'рус' ? 'ru' : 'kz'}">${escapeHtml(book.l === 'рус' ? i18n[curLang].bookRu : i18n[curLang].bookKz)}</span>
                </div>
            </div>
            <div class="book-modal-desc">${escapeHtml(book.d)}</div>
            <div class="book-actions">
                <a href="tel:+77775567141" class="book-action primary" data-book-action="buy">🛒 ${d.bookBuy}</a>
                <a href="tel:+77775567141" class="book-action" data-book-action="call">📞 ${d.bookCall}</a>
                <button type="button" class="book-action share" data-book-action="share">↗ ${d.bookShare}</button>
            </div>
        `;
        const modal = document.getElementById('book-modal');
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('modal-open');
        if (!refreshOnly) pushAppHistory('book-modal');
        trackEvent('book_open', book.n);
    }

    function closeBook(fromHistory = false) {
        const modal = document.getElementById('book-modal');
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('modal-open');
        activeBookIndex = null;
        if (!fromHistory) closeHistoryEntry('book-modal');
    }

    async function shareBook() {
        const rawBook = books[activeBookIndex];
        if (!rawBook) return;
        const book = localizedBook(rawBook);
        const shareText = `${book.n}

${book.d}

${curLang === 'en' ? i18n.en.literatureShare : curLang === 'kz' ? 'Қазақстан АА Әдебиет комитеті' : 'Литературный комитет АА Казахстана'}: +7 (777) 556-71-41`;
        try {
            if (navigator.share) {
                await navigator.share({ title: book.n, text: shareText });
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(shareText);
                alert(curLang === 'kz' ? 'Кітап туралы ақпарат көшірілді' : curLang === 'en' ? i18n.en.bookCopied : 'Информация о книге скопирована');
            }
            trackEvent('book_share', book.n);
        } catch (error) {
            if (error && error.name !== 'AbortError') console.error('Ошибка отправки:', error);
        }
    }

    function getGroupStatus(g) {
        if (!g.sc || g.sc.length === 0) return `<div class="status-badge s-closed"><div class="status-dot"></div>${curLang==='kz'?'Уақытын нақтылаңыз':curLang==='en'?'Confirm meeting time':'Уточните время'}</div>`;
        const now = new Date();
        const d = schedule.clock(now).weekday;
        const curM = schedule.clock(now).minutes;
        const todaySlots = g.sc.filter(s => s.d === d).sort((a,b) => a.s - b.s);
        for (const slot of todaySlots) {
            const startM = Math.floor(slot.s / 100) * 60 + (slot.s % 100);
            const endM = Math.floor(slot.e / 100) * 60 + (slot.e % 100);
            if (curM >= startM && curM < endM) return `<div class="status-badge s-open"><div class="status-dot"></div>${i18n[curLang].sOpen} ${formatRemainingMinutes(endM - curM)}</div>`;
            if (curM < startM) return `<div class="status-badge s-soon"><div class="status-dot"></div>${i18n[curLang].sSoon} ${formatRemainingMinutes(startM - curM)}</div>`;
        }
        const next=getNextMeeting(g,false);
        if(next) return `<div class="status-badge s-closed"><div class="status-dot"></div>${escapeHtml(formatNextMeeting(next))}</div>`;
        return `<div class="status-badge s-closed"><div class="status-dot"></div>${i18n[curLang].sClosed}</div>`;
    }

    function renderPhones(arr, labels = []) {
        const title = arr.length > 1 ? i18n[curLang].phonesLabel : i18n[curLang].phoneLabel;
        return `
            <div class="info-row">
                <span class="info-row-icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h3.5l2 5-2.5 1.5a11 11 0 0 0 5.5 5.5L15 13.5l5 2V19a1.5 1.5 0 0 1-1.5 1.5A16 16 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4Z"/></svg></span>
                <div>
                    <div class="muted">${title}</div>
                    <div class="group-phones">${arr.map((phone, index) => `<div>${labels[index] ? `<div class="phone-contact-label">${escapeHtml(curLang === 'en' ? labels[index].replace('Координатор:', 'Coordinator:').replace('КОРГ:', 'Group development:') : curLang === 'kz' ? labels[index].replace('Координатор:', 'Үйлестіруші:').replace('КОРГ:', 'Топтарды дамыту:') : labels[index])}</div>` : ''}<a href="tel:${cleanPhone(phone)}" class="phone-link" data-track="group_phone" data-phone="${escapeHtml(phone)}">${escapeHtml(phone)}</a></div>`).join('')}</div>
                </div>
            </div>
        `;
    }

    function renderAddress(g) {
        if (!g.a || g.online) return '';
        const mapLink = build2GISLink(g);
        const linkHtml = mapLink ? `<br><a href="${mapLink}" target="_blank" rel="noopener noreferrer" class="inline-link" data-track="map_open" data-group="${escapeHtml(g.n)}" data-city="${escapeHtml(g.c)}">${i18n[curLang].openMap}</a>` : '';
        return `
            <div class="info-row">
                <span class="info-row-icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11Z"/><circle cx="12" cy="10" r="2.5"/></svg></span>
                <div>
                    <div class="muted">${i18n[curLang].addressLabel}</div>
                    <div>${escapeHtml(localizedGroupAddress(g))}${linkHtml}</div>
                </div>
            </div>
        `;
    }

    function renderOnlineLinks(g) {
        let html = '';
        if (g.online && g.a) {
            const label = g.chat ? i18n[curLang].chatLabel : i18n[curLang].zoomLabel;
            const text = g.chat ? i18n[curLang].openChat : i18n[curLang].openZoom;
            html += `
                <div class="info-row">
                    <span class="info-row-icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.3 3.6 5.2 3.6 8.5s-1.1 6.2-3.6 8.5c-2.5-2.3-3.6-5.2-3.6-8.5S9.5 5.8 12 3.5Z"/></svg></span>
                    <div>
                        <div class="muted">${label}</div>
                        <a href="${g.a}" target="_blank" rel="noopener noreferrer" class="inline-link" data-track="open_online" data-group="${escapeHtml(g.n)}" data-city="${escapeHtml(g.c)}" data-type="${g.chat ? 'chat' : 'zoom'}">${text}</a>
                    </div>
                </div>
            `;
        }
        if (g.z) {
            html += `
                <div class="info-row">
                    <span class="info-row-icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 6.5A2 2 0 0 1 6.5 4.5h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5v-3.5h0a2 2 0 0 1-1-1.7Z"/></svg></span>
                    <div>
                        <div class="muted">${i18n[curLang].zoomLabel}</div>
                        <a href="${g.z}" target="_blank" rel="noopener noreferrer" class="inline-link" data-track="open_online" data-group="${escapeHtml(g.n)}" data-city="${escapeHtml(g.c)}" data-type="zoom_extra">${i18n[curLang].openZoom}</a>
                    </div>
                </div>
            `;
        }
        return html;
    }

    function buildReportLink(g) {
        const text = curLang === 'kz'
            ? `Сәлеметсіз бе. Қазақстан АА қосымшасында «${g.n}» тобы туралы деректерден қате таптым.\n\nНақты емес ақпарат: `
            : curLang === 'en'
                ? i18n.en.reportGroupMessage(g.n)
                : `Здравствуйте. В приложении АА Казахстана обнаружена неточность в данных группы «${g.n}».\n\nЧто именно неверно: `;
        return `https://wa.me/77051871335?text=${encodeURIComponent(text)}`;
    }

    function formatCheckedTime(value) {
        if (!value) return '—';
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return '—';
        const today = new Date();
        const sameDay = d.toDateString() === today.toDateString();
        const time = d.toLocaleTimeString(getLocale(), {hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
        const todayWord = curLang === 'kz' ? 'бүгін' : curLang === 'en' ? i18n.en.checkedToday : 'сегодня';
        return sameDay ? `${todayWord}, ${time}` : curLang === 'kz' ? `${formatKazakhDate(d)}, ${time}` : d.toLocaleString(getLocale(), {day:'numeric', month:'long', hour:'2-digit', minute:'2-digit'});
    }

    function updateFreshnessDisplay() {
        const d=i18n[curLang];
        document.getElementById('schedule-updated-label').innerText=d.scheduleUpdated;
        document.getElementById('news-checked-label').innerText=d.newsChecked;
        document.getElementById('news-checked-value').innerText=formatCheckedTime(localStorage.getItem('aa_news_checked_at'));
    }

    let firstRunStep=1;
    function fillFirstRunGroups() {
        const city=document.getElementById('first-run-city').value;
        const select=document.getElementById('first-run-group');
        const empty=curLang==='kz'?'Қазір таңдамау':curLang==='en'?i18n.en.chooseLater:'Не выбирать сейчас';
        select.innerHTML=`<option value="">${empty}</option>`+data.filter(g=>!g.online&&g.c===city).map(g=>`<option value="${escapeHtml(getGroupId(g))}">${escapeHtml(g.n)}</option>`).join('');
    }
    function renderFirstRun() {
        document.querySelectorAll('[data-first-step]').forEach(el=>el.classList.toggle('active',Number(el.dataset.firstStep)===firstRunStep));
        document.getElementById('first-run-progress').innerText=curLang==='kz'?`${firstRunStep}/3 қадам`:curLang==='en'?i18n.en.firstRunProgress(firstRunStep):`Шаг ${firstRunStep} из 3`;
        document.getElementById('first-run-back').style.visibility=firstRunStep===1?'hidden':'visible';
        document.getElementById('first-run-next').innerText=firstRunStep===3?(curLang==='kz'?'Дайын':curLang==='en'?i18n.en.firstRunDone:'Готово'):(curLang==='kz'?'Әрі қарай':curLang==='en'?i18n.en.firstRunNext:'Далее');
    }
    function openFirstRun() {
        const cities=[...new Set(data.filter(g=>!g.online).map(g=>g.c))].sort((a,b)=>a.localeCompare(b,'ru'));
        const city=document.getElementById('first-run-city');
        city.innerHTML=cities.map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
        const saved=getSavedUserCity(); if(saved&&cities.includes(saved)) city.value=saved;
        fillFirstRunGroups(); firstRunStep=1; renderFirstRun();
        document.getElementById('first-run').classList.add('open'); document.getElementById('first-run').setAttribute('aria-hidden','false'); document.body.classList.add('first-run-open');
    }
    function finishFirstRun() {
        const city=document.getElementById('first-run-city').value;
        if(city) localStorage.setItem(USER_CITY_STORAGE_KEY,city);
        const groupId=document.getElementById('first-run-group').value;
        if(groupId){const fav=getFavoriteGroups();fav.add(groupId);saveFavoriteGroups(fav);}
        localStorage.setItem('aa_first_run_done_v1','1'); localStorage.setItem('aa_city_onboarding_done_v1','1');
        document.getElementById('first-run').classList.remove('open'); document.getElementById('first-run').setAttribute('aria-hidden','true'); document.body.classList.remove('first-run-open');
        rebuildCityOptions(); updateCitySettingDisplay(); renderGroups();
    }

    function getSavedUserCity() { return localStorage.getItem(USER_CITY_STORAGE_KEY) || ''; }

    function remoteLabel() { return curLang==='kz'?'Бетпе-бет + Zoom':curLang==='en'?'In person + Zoom':'Очно + Zoom'; }

    function syncGroupFilters() {
        document.querySelectorAll('[data-group-mode]').forEach(button => {
            const active=button.dataset.groupMode==='today'?onlyToday:button.dataset.groupMode===groupFilterMode;
            button.classList.toggle('active',active);
            button.setAttribute('aria-pressed',String(active));
        });
    }

    function setGroupFilterMode(mode, fromHistory = false) {
        if(mode==='today') onlyToday=!onlyToday;
        else {
            groupFilterMode=mode===groupFilterMode?'all':mode;
            if(mode==='all') onlyToday=false;
            const city=document.getElementById('citySelect');
            if(groupFilterMode==='mycity') {
                if(!getSavedUserCity()) { groupFilterMode='all'; openCityOnboarding(); syncGroupFilters(); return; }
                city.value=getSavedUserCity();
            } else if(groupFilterMode==='online') city.value='Онлайн';
            else if(groupFilterMode==='nearby') { city.value='all'; requestNearby(); }
            else if(city.value==='Онлайн') city.value='all';
        }
        syncGroupFilters();
        renderGroups();
        if(!fromHistory) pushAppHistory('groups:filters');
    }

    function localizeSchedule(schedule) {
        if (!schedule) return schedule;
        if(curLang==='kz') return String(schedule).replace(/По запросу/gi,'Келісім бойынша').replace(/Ежедневно/gi,'Күн сайын').replace(/Суббота/gi,'Сенбі').replace(/Пн/g,'Дс').replace(/Вт/g,'Сс').replace(/Ср/g,'Сәр').replace(/Чт/g,'Бс').replace(/Пт/g,'Жм').replace(/Сб/g,'Сен').replace(/Вс/g,'Жс').replace(/все группы открытые/gi,'барлық жиналыстар ашық').replace(/откр/gi,'ашық').replace(/очно и онлайн/gi,'бетпе-бет және онлайн').replace(/очно/gi,'бетпе-бет').replace(/Интервью с алкоголиком/gi,'Алкоголикпен сұхбат');
        if (curLang !== 'en') return schedule;
        const replacements = [
            [/По запросу/gi, 'On request'],
            [/Ежедневно/gi, 'Daily'],
            [/Суббота/gi, 'Saturday'],
            [/Пн/g, 'Mon'], [/Вт/g, 'Tue'], [/Ср/g, 'Wed'], [/Чт/g, 'Thu'], [/Пт/g, 'Fri'], [/Сб/g, 'Sat'], [/Вс/g, 'Sun'],
            [/все группы открытые/gi, 'all meetings open'],
            [/откр/gi, 'open'],
            [/Интервью с алкоголиком/gi, 'Interview with an alcoholic'],
            [/очно и онлайн/gi, 'in person and online'], [/очно/gi, 'in person'], [/онлайн/gi, 'online']
        ];
        return replacements.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), String(schedule));
    }

    function renderGroups() {
        const selected = document.getElementById('citySelect').value;
        const c = document.getElementById('list-container');
        const currentDay = schedule.clock().weekday;
        const favorites = getFavoriteGroups();
        const userCity = getSavedUserCity();
        let filtered = data.map(g => groupFilterMode==='remote' ? {...g, sc:schedule.remoteSlots(g)} : g).filter(g => {
            const matchesLocation = selected==='all' || (selected==='Онлайн' ? Boolean(g.online) : g.c===selected);
            const matchesMode = groupFilterMode==='favorites' ? favorites.has(getGroupId(g)) : groupFilterMode==='online' ? Boolean(g.online) : groupFilterMode==='remote' ? schedule.hasZoom(g)&&g.sc.length>0
                : groupFilterMode==='nearby' ? !g.online : groupFilterMode==='women' ? Boolean(g.f) : groupFilterMode==='kazakh' ? Boolean(g.k) : true;
            const matchesToday = !onlyToday || (g.sc||[]).some(s=>s.d===currentDay);
            return matchesLocation && matchesMode && matchesToday && matchesGroupSearch(g,groupSearchQuery);
        });
        if(onlyToday) filtered=filtered.sort((a,b)=>{
            const sa=getTodayMeetingState(a),sb=getTodayMeetingState(b);
            const av=sa.live?-1:sa.next?slotMinutes(sa.next.s):9999;
            const bv=sb.live?-1:sb.next?slotMinutes(sb.next.s):9999;
            return av-bv||a.n.localeCompare(b.n,'ru');
        });
        if (groupFilterMode === 'nearby' && !onlyToday) filtered = sortByDistance(filtered);
        const nearbyBanner = groupFilterMode === 'nearby' ? nearbyBannerHtml(filtered) : '';
        if (groupFilterMode === 'favorites' && filtered.length === 0) {
            c.innerHTML = `<div class="card groups-empty">${i18n[curLang].noFavorites}</div>`;
            return;
        }
        if (!filtered.length) {
            const t=featureText();
            c.innerHTML=`<div class="card empty-state"><div class="state-icon">⌕</div><div class="state-title">${t.emptyTitle}</div><div class="state-text">${t.emptyText}</div><button class="group-action primary full" type="button" data-clear-group-filters>${t.clearFilters}</button></div>`;
            return;
        }
        c.innerHTML = nearbyBanner + filtered.map(g => {
            const groupId = getGroupId(g);
            const isFavorite = favorites.has(groupId);
            const favoriteLabel = isFavorite ? i18n[curLang].removeFavorite : i18n[curLang].addFavorite;
            const meetingState=getTodayMeetingState(g);
            const stateClass=meetingState.live?' meeting-live':meetingState.past?' meeting-past':'';
            return `
                <div class="card group-card${isFavorite ? ' favorite' : ''}${stateClass}" data-link-id="${escapeHtml(publicGroupId(g))}" data-group-card-id="${escapeHtml(groupId)}">
                    <div class="group-card-head">
                        <div class="group-card-main">
                            ${getGroupStatus(g)}
                            <div class="city-tag">${escapeHtml(curLang === 'en' && g.c === 'Онлайн' ? i18n.en.onlineFilter : g.c)}</div>
                            <div class="group-name">${escapeHtml(g.n)}</div>
                            ${groupFormatChips(g).replace('</div>', `${distanceChipHtml(g)}</div>`)}
                        </div>
                        <button type="button" class="favorite-btn${isFavorite ? ' active' : ''}" data-favorite-id="${escapeHtml(groupId)}" aria-label="${escapeHtml(favoriteLabel)}" title="${escapeHtml(favoriteLabel)}">${isFavorite ? '★' : '☆'}</button>
                    </div>
                    ${todayScheduleHtml(g)}
                    <div class="group-info">
                        ${renderAddress(g)}
                        <div class="info-row"><span class="info-row-icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></span><div><div class="muted">${i18n[curLang].scheduleLabel}</div><div>${escapeHtml(localizeSchedule(g.t || i18n[curLang].noSchedule))}</div></div></div>
                    </div>
                    <div class="group-actions">${buildGroupActions(g, 'main')}</div>
                    <details class="group-more">
                        <summary>${GROUP_MORE_TEXT[curLang] || GROUP_MORE_TEXT.ru}</summary>
                        <div class="group-info">
                            ${g.p && g.p.length ? renderPhones(g.p, g.pl) : ''}
                            ${g.note ? `<div class="info-row"><span class="info-row-icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/></svg></span><div>${escapeHtml(localizedGroupNote(g))}</div></div>` : ''}
                        </div>
                        <div class="group-actions">${buildGroupActions(g, 'more')}<a class="report-error" href="${buildReportLink(g)}" target="_blank" rel="noopener noreferrer" data-track="report_error" data-group="${escapeHtml(g.n)}">${i18n[curLang].reportError}</a></div>
                    </details>
                </div>`;
        }).join('');
        highlightLinked('groups',c);
    }

    function rebuildCityOptions() {
        const s = document.getElementById('citySelect');
        const current = s.value || getSavedUserCity() || 'all';
        const cities = [...new Set(data.map(x => x.c).filter(city => city !== 'Онлайн'))].sort((a,b) => a.localeCompare(b, 'ru'));
        const ct = ['all', 'Онлайн', ...cities];
        s.innerHTML = '';
        ct.forEach(city => {
            const o = document.createElement('option');
            o.value = city;
            o.innerText = city === 'all' ? i18n[curLang].allCities : (curLang === 'en' && city === 'Онлайн' ? i18n.en.onlineFilter : city);
            s.appendChild(o);
        });
        s.value = [...s.options].some(opt => opt.value === current) ? current : 'all';
        buildCityOnboardingOptions();
    }

    function buildCityOnboardingOptions() {
        const select = document.getElementById('city-onboarding-select');
        if (!select) return;
        const current = getSavedUserCity();
        const cities = [...new Set(data.filter(group => !group.online).map(group => group.c))].sort((a,b) => a.localeCompare(b, 'ru'));
        select.innerHTML = cities.map(city => `<option value="${escapeHtml(city)}">${escapeHtml(city)}</option>`).join('');
        if (current && cities.includes(current)) select.value = current;
    }

    function updateCitySettingDisplay() {
        const el = document.getElementById('city-setting-current');
        if (!el) return;
        el.innerText = getSavedUserCity() || i18n[curLang].cityNotSelected;
    }

    function openCityOnboarding() {
        buildCityOnboardingOptions();
        const modal = document.getElementById('city-onboarding');
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('city-onboarding-open');
        pushAppHistory('city-onboarding');
    }

    function closeCityOnboarding(fromHistory = false) {
        const modal = document.getElementById('city-onboarding');
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('city-onboarding-open');
        if (!fromHistory) closeHistoryEntry('city-onboarding');
    }

    function saveUserCity(city) {
        localStorage.setItem('aa_city_onboarding_done_v1', '1');
        if (city) localStorage.setItem(USER_CITY_STORAGE_KEY, city);
        else localStorage.removeItem(USER_CITY_STORAGE_KEY);
        rebuildCityOptions();
        groupFilterMode='all';
        setGroupFilterMode(city ? 'mycity' : 'all', true);
        updateCitySettingDisplay();
        closeCityOnboarding();
    }


    function openFirstTimeInfo() {
    const d = i18n[curLang];
    document.getElementById('first-time-modal-title').innerText = d.firstTitle;
    document.getElementById('first-time-modal-text').innerText = d.firstText;
    const modal = document.getElementById('first-time-modal');
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    pushAppHistory('first-time-modal');
}

function closeFirstTimeInfo(fromHistory = false) {
    const modal = document.getElementById('first-time-modal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    if (!fromHistory) closeHistoryEntry('first-time-modal');
}

    function applySavedTheme() {
        const savedTheme = localStorage.getItem('aa_theme');
        const shouldDark = savedTheme !== 'light';
        if (shouldDark) {
            document.body.classList.add('dark-mode');
            document.getElementById('theme-icon').innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>';
            document.querySelector('meta[name="theme-color"]').setAttribute('content', '#080A0D');
        } else {
            document.body.classList.remove('dark-mode');
            document.getElementById('theme-icon').innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>';
            document.querySelector('meta[name="theme-color"]').setAttribute('content', '#FAF0E6');
        }
    }

    function formatNewsDate(dateString) {
        const parsed = new Date(`${dateString}T12:00:00`);
        if (Number.isNaN(parsed.getTime())) return dateString || '';

        if (curLang === 'kz') return formatKazakhDate(new Date(`${dateString}T12:00:00Z`), {year: true});
        return new Intl.DateTimeFormat(getLocale(), {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }).format(parsed);
    }

    function getCachedNews() {
        try {
            const cached = localStorage.getItem(NEWS_STORAGE_KEY);
            return cached ? JSON.parse(cached) : null;
        } catch (error) {
            console.warn('Не удалось прочитать кэш новостей:', error);
            return null;
        }
    }

    function saveCachedNews(posts) {
        try {
            localStorage.setItem(NEWS_STORAGE_KEY, JSON.stringify(posts));
        } catch (error) {
            console.warn('Не удалось сохранить кэш новостей:', error);
        }
    }

    function updateNewsCarousel(card, index) {
        const carousel = card.querySelector('.news-carousel');
        const counter = card.querySelector('.news-counter');
        const dots = card.querySelectorAll('.news-dot');
        if (!carousel) return;

        const total = dots.length || 1;
        const safeIndex = Math.max(0, Math.min(index, total - 1));

        if (counter) counter.textContent = i18n[curLang].newsCounter(safeIndex + 1, total);
        dots.forEach((dot, dotIndex) => {
            dot.classList.toggle('active', dotIndex === safeIndex);
            dot.setAttribute('aria-current', dotIndex === safeIndex ? 'true' : 'false');
        });
    }

    function attachNewsCarouselEvents() {
        document.querySelectorAll('.news-card').forEach(card => {
            const carousel = card.querySelector('.news-carousel');
            const dots = card.querySelectorAll('.news-dot');
            if (!carousel || carousel.dataset.ready === 'true') return;

            carousel.dataset.ready = 'true';
            let scrollTimer = null;

            carousel.addEventListener('scroll', () => {
                clearTimeout(scrollTimer);
                scrollTimer = setTimeout(() => {
                    const width = carousel.clientWidth || 1;
                    const index = Math.round(carousel.scrollLeft / width);
                    updateNewsCarousel(card, index);
                }, 60);
            }, { passive: true });

            dots.forEach((dot, index) => {
                dot.addEventListener('click', () => {
                    carousel.scrollTo({
                        left: carousel.clientWidth * index,
                        behavior: 'smooth'
                    });
                    updateNewsCarousel(card, index);
                });
            });

            updateNewsCarousel(card, 0);
        });
    }

    function newsDescription(value) {
        const pattern = /\[([^\]\r\n]+)\]\((https:\/\/[^\s<>()]+)\)|(https?:\/\/[^\s<>]+|\+7[\d ()-]{9,20}\d)/g;
        const source = String(value);
        let html = '';
        let last = 0;

        for (const match of source.matchAll(pattern)) {
            const [, linkText, linkUrl, plainLink] = match;
            const label = linkText ?? plainLink.replace(/[.,;!]$/, '');
            const href = linkUrl ?? (label.startsWith('+') ? 'tel:' + cleanPhone(label) : label);
            const trailing = plainLink?.slice(label.length) ?? '';
            html += escapeHtml(source.slice(last, match.index));
            html += '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' +
                escapeHtml(label) + '</a>' + escapeHtml(trailing);
            last = match.index + match[0].length;
        }

        return html + escapeHtml(source.slice(last));
    }

    function renderNewsActions(post) {
        const links = (Array.isArray(post.links) ? post.links : []).map(link => {
            const label = localizedField(link, 'label');
            if (!label || !/^https:\/\/[^\s<>]+$/i.test(link?.url ?? '')) return '';
            return `<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
        }).join('');
        const phone = cleanPhone(post.transferPhone);
        const copy = /^\+7\d{10}$/.test(phone)
            ? `<button type="button" data-news-copy-phone="${phone}">${escapeHtml(i18n[curLang].newsCopyPhone)}</button>`
            : '';

        return links || copy ? `<div class="news-actions">${links}${copy}</div>` : '';
    }

    function releaseGuide(post){
        if(post.id!=='2026-12-17-aa-4-0')return '';
        const sections=localizedField(post,'sections');
        if(!Array.isArray(sections))return '';
        return '<div class="release-guide">'+sections.map(([heading,body,action],i)=>
            '<details><summary>'+escapeHtml(heading)+'</summary><p>'+escapeHtml(body)+'</p>'+
            (action?'<button type="button" class="feature-secondary" data-release-open="'+i+'">'+escapeHtml(action)+'</button>':'')+
            '</details>').join('')+'</div>';
    }
    function openReleaseSection(index){
        if(index===2){goTo('groups');resetGroupsToRoot();renderGroups();return}
        const id=['open-newcomer','open-relatives',null,'awards-open',null,'btn-journal-head','btn-settings-head','btn-settings-head'][index];
        const target=id&&document.getElementById(id);
        if(!target)return;
        goTo(index<2?'counter':'profile');
        if(target.getAttribute('aria-expanded')!=='true')target.click();
        if(index>=5)requestAnimationFrame(()=>document.getElementById(index===7?'push-box':id).scrollIntoView({block:'center'}));
    }
    function renderNews(posts) {
        const container = document.getElementById('news-list');
        if (!container) return false;

        if (!Array.isArray(posts) || posts.length === 0) {
            container.innerHTML = `
                <div class="card news-empty">
                    ${curLang === 'kz' ? 'Әзірге жаңалықтар жоқ.' : curLang === 'en' ? i18n.en.newsEmpty : 'Пока новостей нет.'}
                </div>
            `;
            highlightLinked('news',container);
            return false;
        }

        currentNewsData = posts;
        updateNewsDot(posts);

        container.innerHTML = posts.map((rawPost, postIndex) => {
            const post = localizedNews(rawPost);
            const images = Array.isArray(post.images) ? post.images.filter(Boolean) : [];
            const total = images.length;

            const slides = images.map((image, imageIndex) => `
                <div class="news-slide">
                    <a href="${escapeHtml(image)}" target="_blank" rel="noopener noreferrer" aria-label="${curLang==='kz'?'Суретті толық ашу':curLang==='en'?'Open full-size image':'Открыть изображение целиком'} ${imageIndex+1}"><img
                        src="${escapeHtml(image)}"
                        alt="${escapeHtml(post.title || i18n[curLang].newsImageAlt)} — ${imageIndex + 1}"
                        loading="${postIndex === 0 && imageIndex === 0 ? 'eager' : 'lazy'}"
                        draggable="false"
                    ></a>
                </div>
            `).join('');

            const dots = total > 1
                ? `<div class="news-dots" aria-label="${i18n[curLang].newsCarouselLabel}">
                    ${images.map((_, imageIndex) => `
                        <button
                            type="button"
                            class="news-dot${imageIndex === 0 ? ' active' : ''}"
                            aria-label="${i18n[curLang].newsOpenCard(imageIndex + 1)}"
                        ></button>
                    `).join('')}
                   </div>`
                : '';

            return `
                <article class="card news-card" data-link-id="${escapeHtml(rawPost.id)}" data-news-id="${escapeHtml(post.id || '')}">
                    ${total ? `
                        <div class="news-carousel-wrap">
                            <div class="news-carousel">${slides}</div>
                            ${total > 1 && !post.imagesOnly ? `<div class="news-counter">${i18n[curLang].newsCounter(1, total)}</div>` : ''}
                        </div>
                        ${dots}
                    ` : ''}
                    ${post.imagesOnly ? '' : `
                        <div class="news-meta">
                            <div class="news-category">${escapeHtml(post.category || '')}</div>
                            <div class="news-date">${escapeHtml(formatNewsDate(post.date))}</div>
                            <div class="news-title">${escapeHtml(post.title || (curLang==='kz'?'АА хабарландыруы':curLang==='en'?'AA announcement':'Объявление АА'))}</div>
                            ${post.description
                                ? `<div class="news-description">${newsDescription(post.description)}</div>`
                                : ''}
                            ${releaseGuide(post)}
                            ${renderNewsActions(post)}
                        </div>`}
                    ${rawPost.id?`<div class="card-share"><button type="button" class="group-action share" data-share-news="${escapeHtml(rawPost.id)}">${featureText().share}</button></div>`:''}
                </article>
                ${postIndex < posts.length - 1 ? '<div class="ornament-divider"></div>' : ''}
            `;
        }).join('');

        attachNewsCarouselEvents();
        highlightLinked('news',container);
        return true;
    }

    async function loadNews(force = false) {
        if (newsLoaded && !force && currentNewsData) {
            renderNews(currentNewsData);
            return;
        }

        const container = document.getElementById('news-list');
        if (!container) return;

        if (!currentNewsData) {
            showAppStatus(i18n[curLang].statusUpdating);
            container.innerHTML = `
                <div class="card news-loading">
                    ${curLang === 'kz' ? 'Жаңалықтар жүктелуде...' : curLang === 'en' ? i18n.en.newsLoading : 'Загрузка новостей...'}
                </div>
            `;
        }

        const cachedNews = getCachedNews();

        if (!navigator.onLine && cachedNews) {
            showAppStatus(i18n[curLang].statusOffline, 3200);
            newsLoaded = true;
            renderNews(cachedNews);
            return;
        }

        try {
            const response = await fetch('news.json', { cache: 'no-cache' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const posts = await response.json();
            saveCachedNews(posts);
            localStorage.setItem('aa_news_checked_at', new Date().toISOString());
            updateFreshnessDisplay();
            showAppStatus(i18n[curLang].statusUpdated);
            newsLoaded = true;
            renderNews(posts);
        } catch (error) {
            console.error('Не удалось загрузить новости:', error);

            if (cachedNews && renderNews(cachedNews)) {
                newsLoaded = true;
                return;
            }

            container.innerHTML = `
                <div class="card news-error">
                    ${curLang === 'kz'
                        ? 'Жаңалықтарды жүктеу мүмкін болмады.'
                        : curLang === 'en' ? i18n.en.newsError : 'Не удалось загрузить новости.'}
                </div>
            `;
        }
    }

    async function setMotivation() {
        const titleEl = document.getElementById('mot-title');
        if (!titleEl) return;
        titleEl.innerText = curLang === 'kz' ? 'Жүктелуде...' : curLang === 'en' ? i18n.en.reflectionLoading : 'Загрузка...';

        const cachedReflections = getCachedReflections();

        if (!navigator.onLine && cachedReflections) {
            if (renderMotivationFromData(cachedReflections)) return;
        }

        try {
            const response = await fetch(`reflections/${currentReflectionMonth()}.json`, { cache: 'no-cache' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const reflections = await response.json();
            saveCachedReflections(reflections);
            renderMotivationFromData(reflections);
        } catch (error) {
            console.error('Не удалось загрузить полные ежедневные размышления:', error);

            if (cachedReflections && renderMotivationFromData(cachedReflections)) return;

            titleEl.innerText = curLang === 'kz'
                ? 'Күнделікті ойларды жүктеу мүмкін болмады'
                : curLang === 'en' ? i18n.en.reflectionError : 'Не удалось загрузить ежедневные размышления';
        }
    }

    function attachEvents() {
        document.querySelectorAll('[data-first-lang]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-first-lang]').forEach(b=>b.classList.remove('active'));button.classList.add('active');setLang(button.dataset.firstLang);renderFirstRun();}));
        document.getElementById('first-run-city').addEventListener('change',fillFirstRunGroups);
        document.getElementById('first-run-back').addEventListener('click',()=>{if(firstRunStep>1){firstRunStep--;renderFirstRun();}});
        document.getElementById('first-run-next').addEventListener('click',()=>{if(firstRunStep<3){firstRunStep++;if(firstRunStep===3)fillFirstRunGroups();renderFirstRun();}else finishFirstRun();});
        document.getElementById('theme-icon').addEventListener('click', () => {
            toggleTheme();
            trackEvent('theme_toggle', document.body.classList.contains('dark-mode') ? 'dark' : 'light');
        });
        document.getElementById('l-ru').addEventListener('click', () => setLang('ru'));
        document.getElementById('l-kz').addEventListener('click', () => setLang('kz'));
        document.getElementById('l-en').addEventListener('click', () => setLang('en'));
        document.getElementById('news-list').addEventListener('click', async event => {
            const shortcut=event.target.closest('[data-release-open]');
            if(shortcut){openReleaseSection(Number(shortcut.dataset.releaseOpen));return}
            const copy = event.target.closest('[data-news-copy-phone]');
            if (!copy) return;

            try {
                await navigator.clipboard.writeText(copy.dataset.newsCopyPhone);
                showAppStatus(i18n[curLang].newsPhoneCopied);
            } catch {
                showAppStatus(i18n[curLang].newsCopyPhoneFailed);
            }
        });
        document.getElementById('mot-toggle').addEventListener('click', toggleMotivation);
        document.getElementById('structure-image-trigger')?.addEventListener('click', openStructureImage);
        document.getElementById('structure-image-close')?.addEventListener('click', closeStructureImage);
        document.getElementById('structure-image-modal')?.addEventListener('click', event => {
            if (event.target.id === 'structure-image-modal') closeStructureImage();
        });
        document.getElementById('today-actions').addEventListener('click', event => {
            const action = event.target.closest('[data-today-action]');
            if (!action) return;
            if (action.dataset.todayAction === 'today') { goTo('groups'); resetGroupsToRoot(); setGroupFilterMode('today'); }
            if (action.dataset.todayAction === 'favorites') { goTo('groups'); resetGroupsToRoot(); setGroupFilterMode('favorites'); }
        });
        document.getElementById('group-quick-filters').addEventListener('click', event => {
            const button = event.target.closest('[data-group-mode]');
            if (button) setGroupFilterMode(button.dataset.groupMode);
        });
        document.getElementById('city-onboarding-save').addEventListener('click', () => saveUserCity(document.getElementById('city-onboarding-select').value));
        document.getElementById('city-onboarding-all').addEventListener('click', () => saveUserCity(''));
        document.getElementById('city-setting-open').addEventListener('click', event => { event.stopPropagation(); openCityOnboarding(); });

        document.getElementById('notification-button').addEventListener('click', openNotificationCenter);
        document.getElementById('notification-close').addEventListener('click', closeNotificationCenter);
        document.getElementById('notification-read-all').addEventListener('click', markAllNotificationsRead);
        document.getElementById('notification-panel').addEventListener('click', event => { if (event.target.id === 'notification-panel') closeNotificationCenter(); });
        document.getElementById('notification-list').addEventListener('click', event => { const item = event.target.closest('[data-notification-id]'); if (item) openInternalNotification(item.dataset.notificationId); });
        ['master','reflection','news','today','favorites','browser'].forEach(key => document.getElementById(`notif-${key}`).addEventListener('change', event => updateNotificationSetting(key, event.target.checked)));
        document.getElementById('notif-before').addEventListener('change', event => updateNotificationSetting('before', Number(event.target.value)));
        document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeNotificationCenter(); closeStructureImage(); document.querySelectorAll('.feature-modal.open').forEach(modal=>closeFeatureModal(modal.id)); dismissCoachmark(); } });

        document.getElementById('news-list').addEventListener('click',event=>{
            const button=event.target.closest('[data-share-news]');
            if(!button)return;
            const post=currentNewsData?.find(p=>p.id===button.dataset.shareNews);
            if(post)shareCard('news',post.id);
        });
        const groupList=document.getElementById('list-container');
        groupList.addEventListener('click', event => {
            if(longPressTriggered){longPressTriggered=false;event.preventDefault();return;}
            const favorite = event.target.closest('[data-favorite-id]');
            if (favorite) { toggleFavorite(favorite.dataset.favoriteId); return; }
            const action=event.target.closest('[data-group-action]');
            if(action){const group=getGroupById(action.dataset.groupId);if(action.dataset.groupAction==='share')shareGroup(group);if(action.dataset.groupAction==='calendar')openCalendar(group);return;}
            if(event.target.closest('[data-clear-group-filters]')){resetGroupsToRoot();return;}
            if(event.target.closest('[data-retry-app]')) location.reload();
        });
        groupList.addEventListener('pointerdown',event=>{
            if(event.target.closest('a,button,input,select,textarea'))return;
            const card=event.target.closest('[data-group-card-id]');if(!card)return;
            longPressTriggered=false;card.classList.add('pressed');
            longPressTimer=setTimeout(()=>{longPressTriggered=true;card.classList.remove('pressed');if(navigator.vibrate)navigator.vibrate(25);openQuickActions(getGroupById(card.dataset.groupCardId));},560);
        });
        ['pointerup','pointercancel','pointerleave'].forEach(type=>groupList.addEventListener(type,event=>{clearTimeout(longPressTimer);event.target.closest?.('.group-card')?.classList.remove('pressed');}));
        groupList.addEventListener('contextmenu',event=>{const card=event.target.closest('[data-group-card-id]');if(!card||event.target.closest('a,button'))return;event.preventDefault();openQuickActions(getGroupById(card.dataset.groupCardId));});

        document.getElementById('group-search').addEventListener('input',event=>{groupSearchQuery=event.target.value;event.target.closest('.group-search-wrap').classList.toggle('has-value',Boolean(groupSearchQuery));renderGroups();});
        document.getElementById('group-search-clear').addEventListener('click',()=>{groupSearchQuery='';const input=document.getElementById('group-search');input.value='';input.closest('.group-search-wrap').classList.remove('has-value');input.focus();renderGroups();});
        document.getElementById('citySelect').addEventListener('change', e => {
            trackEvent('city_filter', e.target.value);
            groupFilterMode = e.target.value==='Онлайн'?'online':'all';
            syncGroupFilters();
            renderGroups();
        });
        document.getElementById('nearest-favorite-card').addEventListener('click',event=>{const home=event.target.closest('[data-home-action="groups"]');if(home){goTo('groups');return;}const action=event.target.closest('[data-group-action="calendar"]');if(action)openCalendar(getGroupById(action.dataset.groupId));});
        document.getElementById('show-app-qr').addEventListener('click',()=>openFeatureModal('app-qr-modal'));
        document.getElementById('app-qr-close').addEventListener('click',()=>closeFeatureModal('app-qr-modal'));
        document.getElementById('quick-action-close').addEventListener('click',()=>closeFeatureModal('quick-action-modal'));
        document.getElementById('calendar-close').addEventListener('click',()=>closeFeatureModal('calendar-modal'));
        document.getElementById('release-details').addEventListener('click',()=>{
            localStorage.setItem(WHATS_NEW_STORAGE_KEY,'1');
            closeFeatureModal('whats-new-modal',true);
            goTo('news',null,true);
            history.replaceState({aaApp:true,tab:'news',overlay:null},'',location.href);
        });
        document.getElementById('whats-new-close').addEventListener('click',()=>{localStorage.setItem(WHATS_NEW_STORAGE_KEY,'1');closeFeatureModal('whats-new-modal');setTimeout(()=>showCoachmark('swipe'),350);});
        document.getElementById('coachmark-close').addEventListener('click',dismissCoachmark);
        document.querySelectorAll('.feature-modal').forEach(modal=>modal.addEventListener('click',event=>{if(event.target===modal){if(modal.id==='whats-new-modal')localStorage.setItem(WHATS_NEW_STORAGE_KEY,'1');closeFeatureModal(modal.id);}}));
        document.getElementById('quick-action-grid').addEventListener('click',event=>{const action=event.target.closest('[data-quick-action]');if(!action)return;const group=getGroupById(activeQuickGroupId);if(!group)return;if(action.dataset.quickAction==='favorite')toggleFavorite(activeQuickGroupId);if(action.dataset.quickAction==='calendar'){closeFeatureModal('quick-action-modal');setTimeout(()=>openCalendar(group),0);return;}closeFeatureModal('quick-action-modal');if(action.dataset.quickAction==='share')setTimeout(()=>shareGroup(group),0);});
        document.getElementById('calendar-modal').addEventListener('click',event=>{const option=event.target.closest('[data-calendar-mode]');if(option)downloadCalendar(getGroupById(activeCalendarGroupId),option.dataset.calendarMode==='weekly');});
        document.getElementById('date-input').addEventListener('change', e => { updateDate(e.target.value); if (e.target.value) trackEvent('sobriety_date_set', 'counter'); });
        document.getElementById('user-notes').addEventListener('input', e => saveNotes(e.target.value));
        document.querySelectorAll('.acc-btn').forEach(button => {
            button.addEventListener('click', () => {
                const target = button.getAttribute('data-acc-target');
                if (target) {
                    const isOpening = document.getElementById(target).style.display !== 'block';
                    toggleAcc(target, button);
                    if (isOpening) pushAppHistory(`accordion:${target}`);
                    else closeHistoryEntry(`accordion:${target}`);
                    trackEvent(isOpening ? 'accordion_open' : 'accordion_close', target);
                }
            });
        });
        document.querySelectorAll('.nav-item').forEach(button => {
            button.addEventListener('click', () => {
                const tab = button.getAttribute('data-tab');
                if (tab) goTo(tab);
            });
        });
        for (let i = 0; i < 5; i++) {
            document.getElementById(`tr-n-${i}`).addEventListener('input', () => saveTrust(i));
            document.getElementById(`tr-p-${i}`).addEventListener('input', () => saveTrust(i));
            document.getElementById(`call-${i}`).addEventListener('click', () => {
                const phone = document.getElementById(`tr-p-${i}`).value;
                if (cleanPhone(phone)) trackEvent('call', 'trusted_contact');
            });
        }
        document.getElementById('book-filters').addEventListener('click', e => {
            const button = e.target.closest('[data-book-filter]');
            if (button) setBookFilter(button.dataset.bookFilter);
        });
        document.getElementById('book-list').addEventListener('click', e => {
            const item = e.target.closest('.book-item');
            if (item) openBook(item.getAttribute('data-book-index'));
        });
        document.getElementById('book-modal-close').addEventListener('click', closeBook);
        document.getElementById('book-modal').addEventListener('click', e => {
            if (e.target.id === 'book-modal') closeBook();
            const action = e.target.closest('[data-book-action]');
            if (!action) return;
            const book = books[activeBookIndex];
            if (action.dataset.bookAction === 'share') shareBook();
            if (book && action.dataset.bookAction === 'buy') trackEvent('book_buy', book.n);
            if (book && action.dataset.bookAction === 'call') trackEvent('call', 'literature_committee', { book: book.n });
        });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && document.getElementById('book-modal').classList.contains('open')) closeBook();
        });

        document.getElementById('tab-counter').addEventListener('click', e => {
            const sosLink = e.target.closest('.sos-opt-link');
            if (sosLink) {
                trackEvent('call', sosLink.dataset.sos === 'kz' ? 'sos_kz' : 'sos_ru');
                return;
            }

            const donationLink = e.target.closest('a[href*="kaspi.kz/pay/FOAAK"]');
            if (donationLink) trackEvent('donation_click', 'kaspi');
        });

        document.getElementById('tab-lit').addEventListener('click', e => {
            const litCall = e.target.closest('a[href^="tel:+77775567141"]');
            if (litCall) trackEvent('call', 'literature_committee');
        });

        const swipeArea = document.querySelector('.main-container');
        swipeArea.addEventListener('touchstart', handleTouchStart, { passive: true });
        swipeArea.addEventListener('touchend', handleTouchEnd, { passive: true });
        swipeArea.addEventListener('touchcancel', () => {
            swipeBlocked = true;
        }, { passive: true });

        document.getElementById('tab-groups').addEventListener('click', e => {
            const phoneLink = e.target.closest('[data-track="group_phone"]');
            if (phoneLink) {
                const card = phoneLink.closest('.group-card');
                const groupName = card && card.querySelector('.group-name') ? card.querySelector('.group-name').innerText.trim() : 'group_phone';
                trackEvent('call', groupName);
                return;
            }

            const mapLink = e.target.closest('[data-track="map_open"]');
            if (mapLink) {
                trackEvent('map_open', mapLink.getAttribute('data-group') || 'group_map', { city: mapLink.getAttribute('data-city') || '' });
                return;
            }

            const reportLink = e.target.closest('[data-track="report_error"]');
            if (reportLink) { trackEvent('report_group_error', reportLink.getAttribute('data-group') || 'group'); return; }

            const onlineLink = e.target.closest('[data-track="open_online"]');
            if (onlineLink) {
                trackEvent('open_online', onlineLink.getAttribute('data-group') || 'online_group', {
                    city: onlineLink.getAttribute('data-city') || '',
                    meeting_type: onlineLink.getAttribute('data-type') || ''
                });
            }
        });
    }

    async function init() {
        try {
            const [groupsResponse, booksResponse] = await Promise.all([fetch('groups.json', {cache:'no-store'}), fetch('books.json', {cache:'no-store'})]);
            if (!groupsResponse.ok || !booksResponse.ok) throw new Error('data_load_failed');
            data = await groupsResponse.json();
            books = await booksResponse.json();
        } catch (error) {
            console.error('Не удалось загрузить данные приложения:', error);
            dataLoadFailed = true;
            showAppStatus(curLang === 'kz' ? 'Қолданба деректерін жүктеу мүмкін болмады' : curLang === 'en' ? 'Could not load app data' : 'Не удалось загрузить данные приложения', 4000);
        }
        trackEvent('app_loaded', IS_FIRST_LAUNCH ? 'first_launch' : 'return_launch');
        initNewFeatures(); newFeaturesReady = true;
        document.querySelectorAll('[data-text-size]').forEach(button => {
        button.addEventListener('click', () => applyTextSize(button.dataset.textSize));
    });

    document.addEventListener('click', event => {
        const noPhone = event.target.closest('[data-no-phone="true"]');
        if (noPhone) {
            event.preventDefault();
            showAppStatus(i18n[curLang].statusNoPhone);
            return;
        }
        const onlineAction = event.target.closest('[data-online-action="true"]');
        if (onlineAction && !onlineAction.getAttribute('href')) {
            event.preventDefault();
            showAppStatus(i18n[curLang].statusZoomFailed);
        }
    });

    window.addEventListener('offline', () => showAppStatus(i18n[curLang].statusOffline, 3200));
    window.addEventListener('online', () => showAppStatus(i18n[curLang].statusUpdated));

    applyTextSize(localStorage.getItem('aa_text_size') || 'normal');
    applySavedTheme();
        attachEvents();
        history.replaceState({ aaApp: true, tab: getActiveTab(), overlay: null }, '', location.href);
        window.addEventListener('popstate', event => {
            restoringNavigation = true;
            const closedLayer = closeOpenLayerFromHistory();
            if (!closedLayer) {
                const tab = event.state?.aaApp && TAB_ORDER.includes(event.state.tab) ? event.state.tab : 'counter';
                goTo(tab, null, true);
            }
            restoringNavigation = false;
        });
        rebuildCityOptions();
        // Новому пользователю дату не подставляем: иначе счётчик молча «начинается» с сегодняшнего дня.
        document.getElementById('date-input').value = getSavedSoberDate() || '';
        loadTrust();
        syncNotificationSettingsUI();
        updateCitySettingDisplay();
        updateNotificationBadge();
        setLang(curLang);
        setMotivation();
        loadNews();
        if(dataLoadFailed) renderDataLoadError(); else { renderGroups(); renderNearestFavorite(); }
        renderLit();
        updateFreshnessDisplay();
        const releaseNotificationKey = `release:${APP_VERSION}`;
        if (!notificationSeen(releaseNotificationKey)) {
            const releaseTitle = i18n[curLang].releaseTitleFor(APP_VERSION);
            const releaseText = releaseChanges[curLang][0];
            const releaseItems = getInternalNotifications();
            releaseItems.unshift({
                key: releaseNotificationKey,
                id: releaseNotificationKey,
                type: 'news',
                icon: '🎉',
                title: releaseTitle,
                text: releaseText,
                tab: 'news',
                createdAt: Date.now(),
                read: IS_FIRST_LAUNCH
            });
            saveInternalNotifications(releaseItems);
            markNotificationSeen(releaseNotificationKey);
            localStorage.setItem('aa_last_news_identity', 'release-2-2');
            updateNotificationBadge();
        }

        localStorage.setItem('aa_first_run_done_v1', '1');
        const firstRunModal = document.getElementById('first-run');
        if (firstRunModal) {
            firstRunModal.classList.remove('open');
            firstRunModal.setAttribute('aria-hidden', 'true');
        }
        document.body.classList.remove('first-run-open');
        if (Background.subscribed()) localStorage.setItem(WHATS_NEW_STORAGE_KEY, '1');
        setTimeout(() => {
            runInternalNotificationChecks();
            // На первом запуске не встречаем человека пачкой «непрочитанных».
            if (IS_FIRST_LAUNCH) markAllNotificationsRead();
        }, 1800);
        notificationTimer = setInterval(runInternalNotificationChecks, 60000);
        setInterval(()=>{
            renderAnniversary();
            const saved=getSavedSoberDate();
            if(saved)updateMedalProgress(0,saved);
            syncBackground();
            renderNearestFavorite();if(document.getElementById('tab-groups').classList.contains('active'))renderGroups();},60000);
        function openReminder(kind){
            if(kind==='version'){renderWhatsNewContent();openFeatureModal('whats-new-modal');localStorage.setItem(WHATS_NEW_STORAGE_KEY,'1');return true}
            if(kind==='news'||kind==='event'){goTo('news');loadNews();return true}
            if(kind==='morning'||kind==='evening'||kind==='award'){
                goTo(kind==='morning'?'counter':'profile');
                const btn=document.getElementById(kind==='morning'?'mot-toggle':kind==='award'?'awards-open':'btn-journal-head');
                if(btn.getAttribute('aria-expanded')!=='true')btn.click();
                btn.scrollIntoView({block:'center'});
                return true;
            }
            return false;
        }
        navigator.serviceWorker?.addEventListener('message',e=>{
            if(e.data?.type==='open-reminder')openReminder(e.data.kind);
        });
        const startURL=new URL(location.href);
        const reminder=startURL.searchParams.get('reminder');
        if(reminder){startURL.searchParams.delete('reminder');history.replaceState(history.state,'',startURL.href)}
        window.addEventListener('hashchange',()=>openCardLink(location.hash));
        if(reminder||!openCardLink(window.initialCardHash||location.hash))setTimeout(()=>{if(!linkedCard&&!openReminder(reminder)&&!showWhatsNew())showCoachmark('swipe');},900);
        window.dispatchEvent(new Event('aa-app-ready'));
    }

    // ===================================================================
    // Новые функции (декабрь 2026): «Я здесь впервые», «Я родственник»,
    // «Рядом», PIN-код, вечерний итог дня (10-й шаг) и годовщины.
    // Тексты — в features-text.js.
    // ===================================================================
    const FT_ALL = window.AA_FEATURE_TEXT || {};
    const ft2 = () => FT_ALL[curLang] || FT_ALL.ru || {};
    const ALANON = window.AA_ALANON_CONTACTS || {};
    const SELF_TEST = window.AA_SELF_TEST || {};
    // Порог как в тесте АА: 4 и больше ответов «да» — вероятно, есть проблема с алкоголем.
    const SELF_TEST_THRESHOLD = 4;
    const telHref = phone => `tel:+${String(phone).replace(/\D/g, '')}`;

    // ---------- «Я здесь впервые» и «Я родственник» ----------
    function renderNewcomer() {
        const t = ft2();
        document.getElementById('newcomer-kicker').textContent = t.newcomerKicker || '';
        document.getElementById('newcomer-title').textContent = t.newcomerTitle || '';
        const questions = (SELF_TEST[curLang] && SELF_TEST[curLang].length ? SELF_TEST[curLang] : SELF_TEST.ru) || [];
        const selfTest = questions.length ? `
            <section class="newcomer-block self-test" id="self-test">
                <h3>${escapeHtml(t.selfTestTitle)}</h3>
                <p class="newcomer-muted">${escapeHtml(t.selfTestNote)}</p>
                <div id="self-test-stage"></div>
            </section>` : '';
        document.getElementById('newcomer-body').innerHTML = `
            <p class="newcomer-intro">${escapeHtml(t.newcomerIntro)}</p>
            ${(t.newcomerSections || []).map(section => `<section class="newcomer-block"><h3>${escapeHtml(section.title)}</h3><p>${escapeHtml(section.text)}</p></section>`).join('')}
            ${selfTest}
            <section class="newcomer-block newcomer-next">
                <h3>${escapeHtml(t.newcomerNextTitle)}</h3>
                <div class="newcomer-buttons">
                    <a class="feature-primary newcomer-btn" href="tel:+77072080553" data-sos="ru">📞 ${escapeHtml(t.newcomerCall)} · RU</a>
                    <a class="feature-primary newcomer-btn" href="tel:+77074337408" data-sos="kz">📞 ${escapeHtml(t.newcomerCall)} · KZ</a>
                    <button type="button" class="feature-secondary newcomer-btn" data-newcomer-go="today">${escapeHtml(t.newcomerFindToday)}</button>
                    <button type="button" class="feature-secondary newcomer-btn" data-newcomer-go="online">${escapeHtml(t.newcomerOnline)}</button>
                </div>
            </section>`;
        if (questions.length) renderSelfTest();
    }

    // Самопроверка: по одному вопросу на экране, «ДА» / «НЕТ», «Назад» / «Далее» и итог.
    // Ответы живут только в памяти и никуда не отправляются.
    let selfTest = { step: -1, answers: [] };
    const selfTestQuestions = () => (SELF_TEST[curLang] && SELF_TEST[curLang].length ? SELF_TEST[curLang] : SELF_TEST.ru) || [];

    function renderSelfTest() {
        const stage = document.getElementById('self-test-stage');
        if (!stage) return;
        const t = ft2();
        const questions = selfTestQuestions();
        const total = questions.length;
        if (selfTest.step < 0) {
            stage.innerHTML = `<button type="button" class="feature-primary newcomer-btn" data-test="start">${escapeHtml(t.selfTestStart)}</button>`;
            return;
        }
        if (selfTest.step >= total) {
            const yes = selfTest.answers.filter(answer => answer === true).length;
            const likely = yes >= SELF_TEST_THRESHOLD;
            stage.innerHTML = `
                <div class="test-result ${likely ? 'likely' : ''}">
                    <div class="test-result-score">${escapeHtml(t.selfTestScore(yes, total))}</div>
                    <p>${escapeHtml(likely ? t.selfTestLikely : t.selfTestUnlikely)}</p>
                </div>
                <button type="button" class="pin-link test-restart" data-test="restart">↻ ${escapeHtml(t.selfTestRestart)}</button>`;
            // Звонок и поиск собрания — один раз, в блоке «Что сделать сейчас» сразу под тестом.
            return;
        }
        const answer = selfTest.answers[selfTest.step];
        const isLast = selfTest.step === total - 1;
        stage.innerHTML = `
            <div class="test-progress" aria-hidden="true"><span style="width:${Math.round((selfTest.step + 1) / total * 100)}%"></span></div>
            <div class="test-counter">${escapeHtml(isLast ? t.selfTestLast : t.selfTestCounter(selfTest.step + 1, total))}</div>
            <div class="test-question" aria-live="polite">${escapeHtml(questions[selfTest.step])}</div>
            <div class="test-answers" role="group">
                <button type="button" class="test-answer ${answer === true ? 'active' : ''}" data-test="yes" aria-pressed="${answer === true}">${escapeHtml(t.selfTestYes)}</button>
                <button type="button" class="test-answer ${answer === false ? 'active' : ''}" data-test="no" aria-pressed="${answer === false}">${escapeHtml(t.selfTestNo)}</button>
            </div>
            <div class="test-nav">
                <button type="button" class="pin-link" data-test="back" ${selfTest.step === 0 ? 'disabled' : ''}>← ${escapeHtml(t.selfTestBack)}</button>
                <button type="button" class="pin-link" data-test="next" ${answer === undefined ? 'disabled' : ''}>${escapeHtml(isLast ? t.selfTestFinish : t.selfTestNext)} →</button>
            </div>`;
    }

    function handleSelfTest(action) {
        const total = selfTestQuestions().length;
        if (action === 'start' || action === 'restart') { selfTest = { step: 0, answers: [] }; if (action === 'start') trackEvent('self_test', 'start'); }
        if (action === 'yes' || action === 'no') {
            if (selfTest.pending) return;
            selfTest.pending = true;
            selfTest.answers[selfTest.step] = action === 'yes';
            // Ответ сразу ведёт к следующему вопросу, как в тесте на aarussia.ru; «Назад» позволяет исправить.
            setTimeout(() => { selfTest.pending = false; if (selfTest.step < total) { selfTest.step += 1; if (selfTest.step === total) trackEvent('self_test', 'finished'); renderSelfTest(); } }, 180);
        }
        if (action === 'back' && selfTest.step > 0) selfTest.step -= 1;
        if (action === 'next' && selfTest.answers[selfTest.step] !== undefined) { selfTest.step += 1; if (selfTest.step === total) trackEvent('self_test', 'finished'); }
        renderSelfTest();
        document.getElementById('self-test')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function renderRelatives() {
        const t = ft2();
        document.getElementById('relatives-kicker').textContent = t.relativesKicker || '';
        document.getElementById('relatives-title').textContent = t.relativesTitle || '';
        const wa = String(ALANON.whatsapp || '').replace(/\D/g, '');
        document.getElementById('relatives-body').innerHTML = `
            <p class="newcomer-intro">${escapeHtml(t.relativesText)}</p>
            <section class="newcomer-block alanon-card">
                <h3>${escapeHtml(t.alanonOffice)}</h3>
                <div class="newcomer-buttons">
                    ${wa ? `<a class="feature-primary newcomer-btn" href="https://wa.me/${wa}" target="_blank" rel="noopener noreferrer" data-track="alanon_whatsapp">💬 ${escapeHtml(t.alanonWhatsapp)} · ${escapeHtml(ALANON.whatsapp)}</a>` : ''}
                    ${ALANON.phone ? `<a class="feature-primary newcomer-btn" href="${telHref(ALANON.phone)}" data-track="alanon_call">📞 ${escapeHtml(t.alanonCall)} · ${escapeHtml(ALANON.phone)}</a>` : ''}
                    ${ALANON.email ? `<a class="feature-secondary newcomer-btn" href="mailto:${escapeHtml(ALANON.email)}" data-track="alanon_email">✉️ ${escapeHtml(ALANON.email)}</a>` : ''}
                    ${ALANON.site ? `<a class="feature-secondary newcomer-btn" href="${escapeHtml(ALANON.site)}" target="_blank" rel="noopener noreferrer" data-track="alanon_site">🌐 ${escapeHtml(t.alanonSite)}</a>` : ''}
                </div>
            </section>
            <section class="newcomer-block">
                <p>${escapeHtml(t.relativesOpenMeeting)}</p>
                <button type="button" class="feature-secondary newcomer-btn" data-newcomer-go="groups">${escapeHtml(t.relativesFindOpen)}</button>
            </section>`;
    }

    function openNewcomer() { selfTest = { step: -1, answers: [] }; renderNewcomer(); openFeatureModal('newcomer-modal'); trackEvent('open_newcomer', 'home'); }
    function openRelatives() { renderRelatives(); openFeatureModal('relatives-modal'); trackEvent('open_relatives', 'home'); }

    function handleNewcomerClick(event) {
        const go = event.target.closest('[data-newcomer-go]');
        if (go) {
            const target = go.dataset.newcomerGo;
            closeFeatureModal('newcomer-modal'); closeFeatureModal('relatives-modal');
            goTo('groups');
            setTimeout(() => {
                if (target === 'today' && !onlyToday) setGroupFilterMode('today');
                if (target === 'online' && groupFilterMode !== 'online') setGroupFilterMode('online');
            }, 0);
            return;
        }
        const testAction = event.target.closest('[data-test]');
        if (testAction) { handleSelfTest(testAction.dataset.test); return; }
        const sos = event.target.closest('[data-sos]');
        if (sos) { trackEvent('call', `sos_${sos.dataset.sos}_newcomer`); return; }
        const tracked = event.target.closest('[data-track]');
        if (tracked) trackEvent('contact', tracked.dataset.track);
    }

    // ---------- «Рядом»: сортировка по расстоянию ----------
    // Местоположение живёт только в памяти этой вкладки: не сохраняется и не отправляется.
    let userPosition = null;
    let nearbyStatus = '';

    function distanceKm(a, b) {
        const rad = x => x * Math.PI / 180;
        const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
        return 6371 * 2 * Math.asin(Math.sqrt(h));
    }

    function formatDistance(km) {
        const t = ft2();
        if (km < 1) return `${Math.max(50, Math.round(km * 1000 / 50) * 50)} ${t.m}`;
        return `${km < 10 ? km.toFixed(1).replace('.', curLang === 'en' ? '.' : ',') : Math.round(km)} ${t.km}`;
    }

    function groupDistance(g) {
        return userPosition && Array.isArray(g.ll) ? distanceKm(userPosition, g.ll) : null;
    }

    function requestNearby() {
        if (userPosition) return true;
        if (!navigator.geolocation) { nearbyStatus = 'unavailable'; return false; }
        nearbyStatus = 'locating';
        navigator.geolocation.getCurrentPosition(position => {
            userPosition = [position.coords.latitude, position.coords.longitude];
            nearbyStatus = '';
            trackEvent('nearby', 'located');
            if (groupFilterMode === 'nearby') renderGroups();
        }, error => {
            nearbyStatus = error && error.code === 1 ? 'denied' : 'unavailable';
            trackEvent('nearby', nearbyStatus);
            if (groupFilterMode === 'nearby') renderGroups();
        }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 });
        return false;
    }

    function nearbyBannerHtml(list) {
        const t = ft2();
        if (nearbyStatus === 'locating') return `<div class="card nearby-banner"><span class="nearby-spinner" aria-hidden="true"></span>${escapeHtml(t.nearbyLocating)}</div>`;
        if (nearbyStatus === 'denied' || nearbyStatus === 'unavailable') return `<div class="card nearby-banner warn">${escapeHtml(nearbyStatus === 'denied' ? t.nearbyDenied : t.nearbyUnavailable)}</div>`;
        if (!userPosition) return '';
        const known = list.filter(g => Array.isArray(g.ll)).length;
        return `<div class="card nearby-banner">${escapeHtml(t.nearbyNote(known, list.length))}<div class="nearby-privacy">${escapeHtml(t.nearbyPrivacy)}</div></div>`;
    }

    function sortByDistance(list) {
        if (!userPosition) return list;
        return list.map((g, index) => ({ g, index, d: groupDistance(g) }))
            .sort((a, b) => (a.d === null) - (b.d === null) || (a.d ?? 0) - (b.d ?? 0) || a.index - b.index)
            .map(item => item.g);
    }

    function distanceChipHtml(g) {
        if (groupFilterMode !== 'nearby') return '';
        const d = groupDistance(g);
        return d === null ? '' : `<span class="format-chip distance-chip">📍 ${escapeHtml(formatDistance(d))}</span>`;
    }

    // ---------- PIN-код и вход по отпечатку ----------
    const PIN_KEY = 'aa_pin_v1';
    const PIN_BIO_KEY = 'aa_pin_bio_v1';
    const PRIVATE_ACCORDIONS = ['btn-tr-head', 'btn-nt-head', 'btn-journal-head'];
    let privacyUnlocked = false;
    let hiddenAt = 0;
    let pinFlow = null; // { mode: 'set'|'repeat'|'unlock', first, onSuccess }
    let pinEntry = '';

    const hasPin = () => { try { return Boolean(JSON.parse(localStorage.getItem(PIN_KEY) || 'null')?.hash); } catch (e) { return false; } };
    const isLocked = () => hasPin() && !privacyUnlocked;

    async function hashPin(pin, salt) {
        const bytes = new TextEncoder().encode(`${salt}:${pin}`);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    const randomHex = n => Array.from(crypto.getRandomValues(new Uint8Array(n))).map(b => b.toString(16).padStart(2, '0')).join('');
    const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
    const fromB64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));

    async function bioAvailable() {
        try { return Boolean(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
    }

    async function enableBio() {
        try {
            const credential = await navigator.credentials.create({ publicKey: {
                challenge: crypto.getRandomValues(new Uint8Array(32)),
                rp: { name: 'Личные данные' },
                user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'personal', displayName: 'Личные данные' },
                pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
                authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
                timeout: 60000
            } });
            if (!credential) throw new Error('no credential');
            localStorage.setItem(PIN_BIO_KEY, toB64(credential.rawId));
            return true;
        } catch (e) {
            showPrivacyToast(ft2().pinBioFailed);
            return false;
        }
    }

    async function unlockWithBio() {
        const id = localStorage.getItem(PIN_BIO_KEY);
        if (!id) return false;
        try {
            const assertion = await navigator.credentials.get({ publicKey: {
                challenge: crypto.getRandomValues(new Uint8Array(32)),
                allowCredentials: [{ type: 'public-key', id: fromB64(id) }],
                userVerification: 'required', timeout: 60000
            } });
            return Boolean(assertion);
        } catch (e) { return false; }
    }

    function showPrivacyToast(text) {
        let toast = document.getElementById('privacy-toast');
        if (!toast) { toast = document.createElement('div'); toast.id = 'privacy-toast'; toast.className = 'privacy-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast); }
        toast.textContent = text; toast.classList.add('show');
        clearTimeout(showPrivacyToast.timer);
        showPrivacyToast.timer = setTimeout(() => toast.classList.remove('show'), 2600);
    }

    function renderPinPad() {
        const keys = ['1','2','3','4','5','6','7','8','9','','0','⌫'];
        document.getElementById('pin-pad').innerHTML = keys.map(k => k === '' ? '<span></span>' : `<button type="button" class="pin-key" data-pin-key="${k}" aria-label="${k === '⌫' ? 'Удалить' : k}">${k}</button>`).join('');
    }

    function updatePinDots() {
        document.querySelectorAll('#pin-dots span').forEach((dot, i) => dot.classList.toggle('filled', i < pinEntry.length));
    }

    async function openPin(mode, onSuccess) {
        const t = ft2();
        pinFlow = { mode, onSuccess, first: '' };
        pinEntry = '';
        renderPinPad(); updatePinDots();
        document.getElementById('pin-title').textContent = mode === 'unlock' ? t.pinEnterTitle : t.pinSetTitle;
        document.getElementById('pin-error').textContent = mode === 'unlock' ? '' : t.pinHint;
        document.getElementById('pin-reset').hidden = true;
        document.getElementById('pin-pad').hidden = false;
        const bio = document.getElementById('pin-bio');
        const showBio = mode === 'unlock' && localStorage.getItem(PIN_BIO_KEY) && await bioAvailable();
        bio.hidden = !showBio; bio.textContent = t.pinUseBio;
        const forgot = document.getElementById('pin-forgot');
        forgot.hidden = mode !== 'unlock'; forgot.textContent = t.pinForgot;
        openFeatureModal('pin-modal');
        if (showBio) setTimeout(tryBioUnlock, 250);
    }

    async function tryBioUnlock() {
        if (await unlockWithBio()) finishUnlock();
    }

    function finishUnlock() {
        privacyUnlocked = true;
        const done = pinFlow?.onSuccess;
        pinFlow = null;
        closeFeatureModal('pin-modal');
        applyPrivacyState();
        if (typeof done === 'function') done();
    }

    async function handlePinDigit(key) {
        if (!pinFlow) return;
        if (key === '⌫') { pinEntry = pinEntry.slice(0, -1); updatePinDots(); return; }
        if (pinEntry.length >= 4) return;
        pinEntry += key; updatePinDots();
        if (pinEntry.length < 4) return;
        const t = ft2();
        const value = pinEntry;
        await new Promise(r => setTimeout(r, 120));
        pinEntry = ''; updatePinDots();
        if (pinFlow.mode === 'set') {
            pinFlow.first = value; pinFlow.mode = 'repeat';
            document.getElementById('pin-title').textContent = t.pinRepeatTitle;
            document.getElementById('pin-error').textContent = '';
        } else if (pinFlow.mode === 'repeat') {
            if (value !== pinFlow.first) {
                pinFlow.mode = 'set'; pinFlow.first = '';
                document.getElementById('pin-title').textContent = t.pinSetTitle;
                document.getElementById('pin-error').textContent = t.pinMismatch;
                return;
            }
            const salt = randomHex(16);
            localStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash: await hashPin(value, salt) }));
            localStorage.removeItem(PIN_BIO_KEY);
            trackEvent('privacy', 'pin_set');
            showPrivacyToast(t.pinSaved);
            finishUnlock();
        } else if (pinFlow.mode === 'unlock') {
            const stored = JSON.parse(localStorage.getItem(PIN_KEY) || 'null');
            if (stored && await hashPin(value, stored.salt) === stored.hash) finishUnlock();
            else {
                document.getElementById('pin-error').textContent = t.pinWrong;
                const dots = document.getElementById('pin-dots');
                dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
            }
        }
    }

    function showPinReset(show) {
        const t = ft2();
        document.getElementById('pin-reset').hidden = !show;
        document.getElementById('pin-pad').hidden = show;
        document.getElementById('pin-reset-title').textContent = t.pinResetTitle;
        document.getElementById('pin-reset-text').textContent = t.pinResetText;
        document.getElementById('pin-reset-confirm').textContent = t.pinResetConfirm;
        document.getElementById('pin-reset-cancel').textContent = t.pinCancel;
    }

    function resetPinAndPersonalData() {
        Object.keys(localStorage).forEach(key => {
            if (/^aa_(sober|sober_v3|user_notes|journal_v1|pin_v1|pin_bio_v1|trust_[np]_\d+)$/.test(key)) localStorage.removeItem(key);
        });
        document.getElementById('date-input').value = '';
        document.getElementById('user-notes').value = '';
        document.querySelectorAll('[id^="tr-n-"],[id^="tr-p-"]').forEach(input => { input.value = ''; });
        updateDate('');
        privacyUnlocked = false;
        pinFlow = null;
        closeFeatureModal('pin-modal');
        trackEvent('privacy', 'pin_reset');
        applyPrivacyState();
        renderJournalHistory();
        showPrivacyToast(ft2().pinRemoved);
    }

    function lockPrivacy() {
        if (!hasPin()) return;
        privacyUnlocked = false;
        PRIVATE_ACCORDIONS.forEach(id => {
            const button = document.getElementById(id);
            const target = button?.getAttribute('data-acc-target');
            const content = target && document.getElementById(target);
            if (content && content.style.display === 'block') toggleAcc(target, button);
        });
        applyPrivacyState();
    }

    function applyPrivacyState() {
        const t = ft2();
        const locked = isLocked();
        if(locked)document.querySelectorAll('dialog.award-view').forEach(d=>d.close());
        const card = document.querySelector('.counter-card');
        card?.classList.toggle('is-locked', locked);
        const lock = document.getElementById('counter-lock');
        if (lock) {
            lock.hidden = !locked;
            document.getElementById('counter-lock-title').textContent = t.pinLockedCounter;
            document.getElementById('counter-lock-tap').textContent = t.pinLockedTap;
        }
        PRIVATE_ACCORDIONS.forEach(id => document.getElementById(id)?.classList.toggle('is-locked', locked));
        renderAnniversary();
        renderPrivacySettings();
    }

    async function renderPrivacySettings() {
        const t = ft2();
        const box = document.getElementById('privacy-actions');
        if (!box) return;
        document.getElementById('privacy-title').textContent = t.privacyTitle;
        document.getElementById('privacy-note').textContent = t.privacyNote;
        if (!hasPin()) {
            box.innerHTML = `<button type="button" class="backup-btn" data-privacy="enable">🔒 ${escapeHtml(t.pinEnable)}</button>`;
            return;
        }
        const bioOn = Boolean(localStorage.getItem(PIN_BIO_KEY));
        const canBio = !bioOn && await bioAvailable();
        box.innerHTML = [
            `<button type="button" class="backup-btn" data-privacy="change">${escapeHtml(t.pinChange)}</button>`,
            `<button type="button" class="backup-btn" data-privacy="disable">${escapeHtml(t.pinDisable)}</button>`,
            canBio ? `<button type="button" class="backup-btn" data-privacy="bio">👆 ${escapeHtml(t.pinBioEnable)}</button>` : '',
            bioOn ? `<div class="privacy-bio-on">✓ ${escapeHtml(t.pinBioOn)}</div>` : ''
        ].join('');
    }

    function requireUnlock(action) {
        if (!isLocked()) { action(); return; }
        openPin('unlock', action);
    }

    function handlePrivacyAction(kind) {
        if (kind === 'enable') openPin('set');
        if (kind === 'change') requireUnlock(() => openPin('set'));
        if (kind === 'disable') requireUnlock(() => {
            localStorage.removeItem(PIN_KEY); localStorage.removeItem(PIN_BIO_KEY);
            trackEvent('privacy', 'pin_off');
            showPrivacyToast(ft2().pinRemoved);
            applyPrivacyState();
        });
        if (kind === 'bio') requireUnlock(async () => { if (await enableBio()) { trackEvent('privacy', 'bio_on'); renderPrivacySettings(); } });
    }

    // ---------- Вечерний итог дня (10-й шаг) ----------
    const JOURNAL_KEY = 'aa_journal_v1';
    const getJournal = () => { try { const list = JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]'); return Array.isArray(list) ? list : []; } catch (e) { return []; } };
    const localDateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

    function renderJournalForm() {
        const t = ft2();
        document.getElementById('journal-head-text').textContent = String(t.journalHead || '').toUpperCase();
        document.getElementById('journal-intro').textContent = t.journalIntro;
        const today = getJournal().find(entry => entry.date === localDateKey());
        document.getElementById('journal-form').innerHTML = (t.journalQuestions || []).map((q, i) => `
            <label class="journal-question"><span>${escapeHtml(q)}</span><textarea class="notes-area journal-answer" data-journal-q="${i}" rows="2">${escapeHtml(today?.answers?.[i] || '')}</textarea></label>`).join('');
        document.getElementById('journal-save').textContent = t.journalSave;
        document.getElementById('journal-reminder-title').textContent = t.journalReminder;
        document.getElementById('journal-reminder-note').textContent = t.journalReminderNote;
        document.getElementById('journal-reminder-time-label').textContent = t.journalReminderTime;
        document.getElementById('journal-reminder-add').textContent = t.journalReminderAdd;
        document.getElementById('journal-history-title').textContent = t.journalHistory;
        renderJournalHistory();
    }

    function renderJournalHistory() {
        const t = ft2();
        const box = document.getElementById('journal-history');
        if (!box) return;
        const entries = getJournal().filter(entry => entry.date !== localDateKey()).slice(0, 30);
        if (!entries.length) { box.innerHTML = `<p class="newcomer-muted">${escapeHtml(t.journalEmpty)}</p>`; return; }
        box.innerHTML = entries.map(entry => {
            const date = new Date(`${entry.date}T12:00:00`).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', weekday: 'short' });
            const body = (entry.answers || []).map((a, i) => a ? `<p><strong>${escapeHtml((t.journalQuestions || [])[i] || '')}</strong><br>${escapeHtml(a)}</p>` : '').join('');
            return `<details class="journal-entry"><summary>${escapeHtml(date)}</summary>${body}<button type="button" class="pin-link" data-journal-delete="${escapeHtml(entry.date)}">${escapeHtml(t.journalDelete)}</button></details>`;
        }).join('');
    }

    function saveJournal() {
        const answers = Array.from(document.querySelectorAll('[data-journal-q]')).map(el => el.value.trim());
        const list = getJournal().filter(entry => entry.date !== localDateKey());
        if (answers.some(Boolean)) list.unshift({ date: localDateKey(), answers, savedAt: Date.now() });
        localStorage.setItem(JOURNAL_KEY, JSON.stringify(list.slice(0, 365)));
        const status = document.getElementById('journal-status');
        status.textContent = `✓ ${ft2().journalSaved}`;
        setTimeout(() => { status.textContent = ''; }, 2500);
        trackEvent('journal', 'saved');
        renderJournalHistory();
    }

    function downloadReviewReminder() {
        const t = ft2();
        const [hh, mm] = (document.getElementById('journal-reminder-time').value || '21:30').split(':').map(Number);
        const start = new Date(); start.setHours(hh || 21, mm || 0, 0, 0);
        if (start < new Date()) start.setDate(start.getDate() + 1);
        const pad = n => String(n).padStart(2, '0');
        const local = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
        const end = new Date(start.getTime() + 10 * 60000);
        // Нейтральное название без слова «АА» — на случай, если календарь видят другие.
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AA Kazakhstan//Review//RU', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
            `UID:${Date.now()}-review@aa-kazakhstan`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${local(start)}`, `DTEND:${local(end)}`,
            'RRULE:FREQ=DAILY', `SUMMARY:${icsEscape(t.journalReminderEvent)}`, `DESCRIPTION:${icsEscape(t.journalReminderEventText)}`,
            'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(t.journalReminderEvent)}`, 'TRIGGER:PT0M', 'END:VALARM',
            'END:VEVENT', 'END:VCALENDAR'];
        const blob = new Blob([lines.map(foldCalendarLine).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
        const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'daily-review.ics'; link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        trackEvent('journal', 'reminder_added');
    }

    // ---------- Годовщины ----------
    function firstTime() {
        try {
            const [date,time]=JSON.parse(localStorage.getItem('aa_first_time')||'[]');
            return date===getSavedSoberDate() && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)?time:'';
        } catch {return '';}
    }

    function getTodayMilestone(date,now=new Date()) {
        return Awards.timeline(date,firstTime(),now).find(m=>m.at<=now && m.at.toDateString()===now.toDateString());
    }

    function milestoneLabel(m) {
        const words=Awards.labels[curLang];
        if(m.unit==='hours')return '24 '+words[17];
        if(m.unit==='days')return m.value+' '+plural(m.value,words[16].split('|'));
        const t = ft2();
        const forms = m.unit === 'years' ? t.years : t.months;
        return `${m.value} ${plural(m.value, forms)}`;
    }

    function renderAnniversary() {
        const card = document.getElementById('anniversary-card');
        if (!card) return;
        const t = ft2();
        const date = getSavedSoberDate();
        const m = getTodayMilestone(date);
        const seenKey = `aa_anniversary_seen_${localDateKey()}`;
        Object.keys(localStorage).forEach(key => { if (key.startsWith('aa_anniversary_seen_') && key !== seenKey) localStorage.removeItem(key); });
        if (!m || isLocked() || localStorage.getItem(seenKey)) { card.hidden = true; card.innerHTML = ''; return; }
        card.hidden = false;
        card.innerHTML = `
            <div class="anniversary-confetti" aria-hidden="true">✨</div>
            <div class="feature-kicker">${escapeHtml(t.anniversaryKicker)}</div>
            <div class="anniversary-title">${escapeHtml(t.anniversaryTitle(milestoneLabel(m)))}</div>
            <p class="anniversary-text">${escapeHtml(t.anniversaryText)}</p>
            <div class="anniversary-actions">
                <button type="button" class="feature-primary" data-anniversary="share">${escapeHtml(t.anniversaryShare)}</button>
                <button type="button" class="feature-secondary" data-anniversary="close">${escapeHtml(t.anniversaryClose)}</button>
            </div>`;
    }

    function shareAnniversary() {
        requireUnlock(()=>Awards.openGallery({
            lang:curLang, date:getSavedSoberDate(),time:firstTime(), name:milestoneLabel,
            refresh:()=>{updateDate(getSavedSoberDate());syncBackground();},reopen:shareAnniversary
        }));
    }

    function syncBackground() {
        if(dataLoadFailed && data.length===0)return;
        const settings=getNotificationSettings(),fav=getFavoriteGroups();
        const slots=data.filter(g=>fav.has(getGroupId(g))).flatMap(g=>g.sc||[]);
        Background.update(curLang,slots,Number(settings.before||60),Awards.timeline(getSavedSoberDate(),firstTime()));
    }

    const feedbackCopy={
        ru:['Обратная связь','Нравится ли вам приложение?','Комментарий (по желанию)','Что вам нравится? Что можно улучшить?','Откроется черновик в WhatsApp. Если вы отправите сообщение, разработчик увидит ваш номер телефона.','Написать разработчику','Сбросить оценку','Здравствуйте! Хочу оставить отзыв о приложении','Моя оценка','Настроить уведомления','Есть непрочитанная новость'],
        kz:['Кері байланыс','Қолданба сізге ұнай ма?','Пікір (міндетті емес)','Сізге не ұнайды? Нені жақсартуға болады?','WhatsApp-та хабарлама жобасы ашылады. Оны жіберсеңіз, әзірлеуші телефон нөміріңізді көреді.','Әзірлеушіге жазу','Бағаны алып тастау','Сәлеметсіз бе! Қолданба туралы пікір қалдырғым келеді','Менің бағам','Хабарландыруларды баптау','Оқылмаған жаңалық бар'],
        en:['Feedback','Do you like the app?','Comment (optional)','What do you like? What could we improve?','A draft opens in WhatsApp. If you send it, the developer will see your phone number.','Message the developer','Clear rating','Hello! I have feedback on the app','My rating','Set up notifications','Unread news']
    };
    function feedbackLabels(){
        const t=feedbackCopy[curLang];
        ['heading','question','label',null,'note','send','reset'].forEach((key,i)=>{
            if(key)document.getElementById('feedback-'+key).textContent=t[i];
        });
        document.getElementById('feedback-text').placeholder=t[3];
        document.getElementById('btn-n').title=document.getElementById('btn-n').classList.contains('unread-post')?t[10]:'';
    }
    function setupFeedback(){
        const panel=document.querySelector('.feedback-panel');
        const stars=[...panel.querySelectorAll('input')];
        const reset=document.getElementById('feedback-reset');
        const rating=()=>Number(stars.find(input=>input.checked)?.value||0);
        function paint(){
            const value=rating();
            stars.forEach(input=>input.closest('label').classList.toggle('chosen',Number(input.value)<=value));
            reset.hidden=!value;
        }
        stars.forEach(input=>input.addEventListener('change',paint));
        reset.onclick=()=>{stars.forEach(input=>input.checked=false);paint();stars[0].focus()};
        paint();
        document.getElementById('feedback-send').onclick=()=>{
            const t=feedbackCopy[curLang],value=rating();
            const comment=document.getElementById('feedback-text').value.trim();
            const message=[t[7]+' '+APP_VERSION+'.',value?t[8]+' — '+value+'/5':'',comment].filter(Boolean).join('\n\n');
            window.open('https://wa.me/77051871335?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
        };
    }
    function updateNewsDot(posts){
        if(!Array.isArray(posts)||!posts.length)return;
        const id=getNewsIdentity(posts[0]),key='aa_news_opened_id';
        if(getActiveTab()==='news')localStorage.setItem(key,id);
        const unread=localStorage.getItem(key)!==id;
        const button=document.getElementById('btn-n');
        button.classList.toggle('unread-post',unread);
        button.title=unread?feedbackCopy[curLang][10]:'';
    }
    function applyFeatureTexts() {
        feedbackLabels();
        const awardsButton=document.getElementById('awards-open');
        awardsButton.textContent=Awards.labels[curLang][0];
        awardsButton.onclick=shareAnniversary;
        syncBackground();
        const t = ft2();
        const set = (id, value) => { const el = document.getElementById(id); if (el && value) el.textContent = value; };
        set('newcomer-tile-text', t.newcomerTile);
        set('relatives-tile-text', t.relativesTile);
        set('group-filter-nearby', t.filterNearby);
        set('group-filter-women', t.filterWomen);
        set('group-filter-kazakh', t.filterKazakh);
        ['newcomer-close', 'relatives-close', 'pin-close'].forEach(id => document.getElementById(id)?.setAttribute('aria-label', i18n[curLang].closeAction || 'Закрыть'));
        renderJournalForm();
        applyPrivacyState();
        if (document.getElementById('newcomer-modal')?.classList.contains('open')) renderNewcomer();
        if (document.getElementById('relatives-modal')?.classList.contains('open')) renderRelatives();
    }

    function initNewFeatures() {
        setupFeedback();
        document.getElementById('open-newcomer')?.addEventListener('click', openNewcomer);
        document.getElementById('open-relatives')?.addEventListener('click', openRelatives);
        ['newcomer', 'relatives', 'pin'].forEach(name => document.getElementById(`${name}-close`)?.addEventListener('click', () => { if (name === 'pin') pinFlow = null; closeFeatureModal(`${name}-modal`); }));
        document.getElementById('newcomer-body')?.addEventListener('click', handleNewcomerClick);
        document.getElementById('relatives-body')?.addEventListener('click', handleNewcomerClick);
        document.getElementById('pin-pad')?.addEventListener('click', event => { const key = event.target.closest('[data-pin-key]'); if (key) handlePinDigit(key.dataset.pinKey); });
        document.addEventListener('keydown', event => {
            if (!document.getElementById('pin-modal')?.classList.contains('open')) return;
            if (/^\d$/.test(event.key)) handlePinDigit(event.key);
            if (event.key === 'Backspace') handlePinDigit('⌫');
        });
        document.getElementById('pin-bio')?.addEventListener('click', tryBioUnlock);
        document.getElementById('pin-forgot')?.addEventListener('click', () => showPinReset(true));
        document.getElementById('pin-reset-cancel')?.addEventListener('click', () => showPinReset(false));
        document.getElementById('pin-reset-confirm')?.addEventListener('click', resetPinAndPersonalData);
        document.getElementById('privacy-actions')?.addEventListener('click', event => { const b = event.target.closest('[data-privacy]'); if (b) handlePrivacyAction(b.dataset.privacy); });
        document.getElementById('counter-lock')?.addEventListener('click', () => openPin('unlock'));
        // Личные разделы «Мой путь» и резервная копия открываются только после PIN-кода.
        document.addEventListener('click', event => {
            const guarded = event.target.closest(PRIVATE_ACCORDIONS.map(id => `#${id}`).concat('#export-data').join(','));
            if (!guarded || !isLocked()) return;
            event.preventDefault(); event.stopImmediatePropagation();
            openPin('unlock', () => guarded.click());
        }, true);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) hiddenAt = Date.now();
            else if (hiddenAt && Date.now() - hiddenAt > 60000) lockPrivacy();
        });
        document.getElementById('journal-save')?.addEventListener('click', saveJournal);
        document.getElementById('journal-reminder-add')?.addEventListener('click', downloadReviewReminder);
        document.getElementById('journal-history')?.addEventListener('click', event => {
            const del = event.target.closest('[data-journal-delete]');
            if (!del) return;
            localStorage.setItem(JOURNAL_KEY, JSON.stringify(getJournal().filter(entry => entry.date !== del.dataset.journalDelete)));
            renderJournalHistory();
        });
        document.getElementById('anniversary-card')?.addEventListener('click', event => {
            const b = event.target.closest('[data-anniversary]');
            if (!b) return;
            if (b.dataset.anniversary === 'share') shareAnniversary();
            else { localStorage.setItem(`aa_anniversary_seen_${localDateKey()}`, '1'); renderAnniversary(); }
        });
        applyFeatureTexts();
    }

    window.addEventListener('online', () => {
        trackEvent('network_status', 'online');
        setMotivation();
        loadNews(true);
        setTimeout(runInternalNotificationChecks, 1800);
    });

    window.addEventListener('offline', () => {
        trackEvent('network_status', 'offline');
    });

    window.addEventListener('load', init);
})();

(() => {
    'use strict';
    const BACKUP_PREFIXES = ['aa_'];
    const backupKeys = () => Object.keys(localStorage).filter(k => k!=='aa_push_enabled' && BACKUP_PREFIXES.some(p => k.startsWith(p)));
    function exportData(){
        const payload={format:'aa-kazakhstan-backup',version:1,createdAt:new Date().toISOString(),data:{}};
        backupKeys().forEach(k=>payload.data[k]=localStorage.getItem(k));
        const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
        const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`aa-kazakhstan-backup-${new Date().toISOString().slice(0,10)}.json`; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    }
    async function restoreData(file){
        const language = localStorage.getItem('aa_lang') || 'ru';
        try{const payload=JSON.parse(await file.text()); if(payload?.format!=='aa-kazakhstan-backup'||!payload.data) throw new Error('invalid'); Object.entries(payload.data).forEach(([k,v])=>{if(k!=='aa_push_enabled' && k.startsWith('aa_')) localStorage.setItem(k,String(v));}); alert(language==='kz'?'Деректер қалпына келтірілді. Қолданба қайта жүктеледі.':language==='en'?window.AA_I18N.en.backupRestored:'Данные восстановлены. Приложение будет перезапущено.'); location.reload();}catch(e){alert(language==='kz'?'Файлды қалпына келтіру мүмкін болмады.':language==='en'?window.AA_I18N.en.backupRestoreFailed:'Не удалось восстановить данные из файла.');}
    }
    let installEvent=null;
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;document.getElementById('install-banner')?.classList.add('show');});
    window.addEventListener('appinstalled',()=>{installEvent=null;document.getElementById('install-banner')?.classList.remove('show');localStorage.setItem('aa_pwa_installed','1');});
    window.addEventListener('load',()=>{
        document.getElementById('export-data')?.addEventListener('click',exportData);
        document.getElementById('restore-data')?.addEventListener('click',()=>document.getElementById('restore-file')?.click());
        document.getElementById('restore-file')?.addEventListener('change',e=>{const f=e.target.files?.[0];if(f)restoreData(f);});
        document.getElementById('install-app')?.addEventListener('click',async()=>{if(!installEvent)return;installEvent.prompt();await installEvent.userChoice;installEvent=null;document.getElementById('install-banner')?.classList.remove('show');});
        document.getElementById('install-close')?.addEventListener('click',()=>document.getElementById('install-banner')?.classList.remove('show'));
    });
})();
