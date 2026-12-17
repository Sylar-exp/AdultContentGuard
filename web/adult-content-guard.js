/* Adult Content Guard 1.6.1 — Jellyfin Web 12.4 PreplayIntercept.
   Loaded synchronously by index.html before the app. The config.json plugins list
   names the window factory below. Playback uses the native interceptor; approval management adds a settings entry. */
(function (root) {
    'use strict';
    const key = 'AdultContentGuardWebPlugin';
    if (root[key]) return;

    async function request(client, route, options = {}) {
        const token = client.accessToken();
        if (!token) throw new Error('Missing Jellyfin user token');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch(client.getUrl('AdultContentGuard/' + route), {
                ...options,
                headers: { Authorization: 'MediaBrowser Token="' + encodeURIComponent(token) + '"', Accept: 'application/json',
                    ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
                cache: 'no-store',
                signal: controller.signal
            });
            if (!response.ok) throw new Error('Adult Content Guard HTTP ' + response.status);
            return await response.json();
        } finally {
            clearTimeout(timeout);
        }
    }

    const normalId = value => String(value || '').replace(/-/g, '').toLowerCase();

    function currentSession(deps) {
        try {
            const client = deps.ServerConnections.currentApiClient();
            const userId = normalId(client?.getCurrentUserId?.());
            const token = client?.accessToken?.();
            if (!userId || !token) return null;
            return { client, userId, token, server: client.getUrl('AdultContentGuard/Approval') };
        } catch {
            return null;
        }
    }

    function sameSession(deps, original) {
        const now = currentSession(deps);
        return !!now && now.userId === original.userId && now.token === original.token &&
            now.server === original.server;
    }

    function makeButton(label, className = '') {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        if (className) button.className = className;
        return button;
    }

    function validPreference(value) {
        return value && ['skipAllWarnings', 'canSkipAllWarnings', 'guardEnabled', 'effectiveGuardEnabled']
            .every(key => typeof value[key] === 'boolean');
    }

    function openApprovalManager(deps) {
        // Do not stack management dialogs or open one over a playback-warning modal.
        if (document.querySelector('.acg-overlay')) return;
        const session = currentSession(deps);
        if (!session) {
            deps.toast?.('Sign in to manage your saved approvals.');
            return;
        }
        const previousFocus = document.activeElement;
        const overlay = document.createElement('div');
        overlay.className = 'acg-overlay acg-manager-overlay';
        const dialog = document.createElement('section');
        dialog.className = 'acg-dialog acg-manager';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', 'acg-manager-title');

        const heading = document.createElement('h2');
        heading.id = 'acg-manager-title';
        heading.textContent = 'Content approvals';
        const closeButton = makeButton('Close', 'acg-close');
        const header = document.createElement('div');
        header.className = 'acg-manager-header';
        header.append(heading, closeButton);
        const summary = document.createElement('p');
        summary.textContent = 'Manage series you have approved for your account.';
        const preferencePanel = document.createElement('div');
        preferencePanel.className = 'acg-preference-panel';
        const prefHeading = document.createElement('h3');
        prefHeading.textContent = 'Playback warnings';
        const prefLabel = document.createElement('label');
        prefLabel.className = 'acg-remember';
        const prefToggle = document.createElement('input');
        prefToggle.type = 'checkbox';
        prefToggle.id = 'acg-show-warnings';
        prefToggle.checked = true;
        prefToggle.disabled = true;
        prefToggle.setAttribute('aria-describedby', 'acg-preference-status acg-preference-note');
        prefLabel.append(prefToggle, document.createTextNode('Show adult-content warnings for my account'));
        const prefStatus = document.createElement('p');
        prefStatus.id = 'acg-preference-status';
        prefStatus.className = 'acg-preference-status';
        prefStatus.setAttribute('role', 'status');
        prefStatus.setAttribute('aria-live', 'polite');
        prefStatus.textContent = 'Loading warning preference…';
        const prefNote = document.createElement('p');
        prefNote.id = 'acg-preference-note';
        prefNote.className = 'acg-preference-note';
        prefNote.textContent = 'Changes save immediately for your account on every compatible device. Individual series approvals are kept.';
        preferencePanel.append(prefHeading, prefLabel, prefStatus, prefNote);
        const status = document.createElement('p');
        status.className = 'acg-manager-status';
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        const list = document.createElement('div');
        list.className = 'acg-approval-list';
        const confirmPanel = document.createElement('div');
        confirmPanel.className = 'acg-confirm-panel';
        confirmPanel.hidden = true;
        const confirmationText = document.createElement('p');
        confirmationText.textContent = 'Revoke every saved series approval for your account? This does not change your account-wide warning preference.';
        const confirmActions = document.createElement('div');
        confirmActions.className = 'acg-actions';
        const cancelAll = makeButton('Cancel');
        const confirmAll = makeButton('Confirm revoke all', 'acg-danger');
        confirmActions.append(cancelAll, confirmAll);
        confirmPanel.append(confirmationText, confirmActions);
        const footer = document.createElement('div');
        footer.className = 'acg-actions acg-manager-footer';
        const reload = makeButton('Refresh');
        const all = makeButton('Revoke all approvals', 'acg-danger');
        footer.append(reload, all);
        dialog.append(header, preferencePanel, summary, status, list, confirmPanel, footer);
        overlay.append(dialog);
        document.body.append(overlay);

        let rows = [];
        let loaded = false;
        let busy = false;
        let closed = false;
        let confirmingAll = false;
        let preference = null;
        let preferenceBusy = false;

        const close = () => {
            if (closed) return;
            closed = true;
            document.removeEventListener('keydown', keydown, true);
            root.removeEventListener('hashchange', close);
            overlay.remove();
            if (previousFocus?.isConnected) previousFocus.focus();
        };
        const keydown = event => {
            if (event.key === 'Escape') {
                event.preventDefault(); event.stopImmediatePropagation(); close();
            } else if (event.key === 'Tab') {
                const controls = [...dialog.querySelectorAll('button:not([disabled]), input:not([disabled])')]
                    .filter(button => !button.closest('[hidden]'));
                const index = controls.indexOf(document.activeElement);
                if (event.shiftKey && index <= 0) {
                    event.preventDefault(); controls.at(-1)?.focus();
                } else if (!event.shiftKey && (index < 0 || index === controls.length - 1)) {
                    event.preventDefault(); controls[0]?.focus();
                }
                event.stopPropagation();
            }
        };
        const sessionValid = () => {
            if (closed) return false;
            if (!sameSession(deps, session)) {
                close();
                return false;
            }
            return true;
        };
        const scopedRequest = async (route, options) => {
            if (!sessionValid()) throw new Error('Account changed');
            // Use the actual authenticated client, with no userId from the settings URL.
            const result = await request(session.client, route, options);
            if (!sessionValid()) throw new Error('Account changed');
            return result;
        };
        function preferenceMessage() {
            if (!preference) return '';
            if (!preference.guardEnabled)
                return 'The guard is disabled server-wide by your administrator.';
            if (preference.skipAllWarnings && preference.effectiveGuardEnabled)
                return 'Warnings are on because the administrator disallows account-wide opt-out. You can clear your saved opt-out.';
            if (preference.skipAllWarnings)
                return 'All warnings are off for your account. Check this box to turn them back on.';
            if (!preference.canSkipAllWarnings)
                return 'Warnings are on. Your administrator does not allow account-wide opt-out.';
            return 'Warnings are on; saved series approvals still apply.';
        }
        function renderPreference() {
            if (!sessionValid()) return;
            // An unknown or failed read is not shown as a saved disabled preference.
            prefToggle.indeterminate = !preference;
            prefToggle.checked = preference ? !preference.skipAllWarnings : true;
            prefToggle.disabled = busy || confirmingAll || preferenceBusy || !preference ||
                (!preference.skipAllWarnings && !preference.canSkipAllWarnings);
            reload.disabled = busy || confirmingAll || preferenceBusy;
        }
        function setPreferenceStatus(message, error = false) {
            if (closed) return;
            prefStatus.textContent = message;
            prefStatus.classList.toggle('acg-error', error);
        }
        async function loadPreference() {
            if (preferenceBusy || !sessionValid()) return;
            preferenceBusy = true;
            preference = null;
            setPreferenceStatus('Loading warning preference…');
            renderPreference();
            try {
                const value = await scopedRequest('Preference');
                if (!validPreference(value)) throw new Error('Invalid warning preference');
                preference = value;
                setPreferenceStatus(preferenceMessage());
            } catch (error) {
                setPreferenceStatus('Could not load warning preference. Use Refresh to retry. (' + error.message + ')', true);
            } finally {
                preferenceBusy = false;
                renderPreference();
            }
        }
        prefToggle.addEventListener('change', async () => {
            if (!sessionValid()) return;
            if (busy || confirmingAll || preferenceBusy || !preference) {
                renderPreference();
                return;
            }
            const desired = !prefToggle.checked;
            if (desired && !preference.canSkipAllWarnings) {
                renderPreference();
                return;
            }
            preferenceBusy = true;
            setPreferenceStatus('Saving warning preference…');
            renderPreference();
            try {
                const value = await scopedRequest('Preference', {
                    method: 'PUT', body: JSON.stringify({ skipAllWarnings: desired })
                });
                if (!validPreference(value) || value.skipAllWarnings !== desired)
                    throw new Error('Unexpected preference response');
                preference = value;
                setPreferenceStatus(preferenceMessage());
            } catch (error) {
                // A timeout may have reached the server; require a fresh read before retrying.
                preference = null;
                setPreferenceStatus('Could not confirm the change. Refresh to verify. (' + error.message + ')', true);
            } finally {
                preferenceBusy = false;
                renderPreference();
            }
        });
        function dateLabel(value) {
            if (!value) return '';
            const date = new Date(value);
            return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined,
                { year: 'numeric', month: 'short', day: 'numeric' }) : '';
        }
        function render() {
            if (!sessionValid()) return;
            const focused = document.activeElement;
            const focusedRow = focused?.dataset?.acgSeries;
            list.replaceChildren();
            if (loaded && !rows.length && !busy) {
                const empty = document.createElement('p');
                empty.className = 'acg-empty';
                empty.textContent = 'No saved series approvals.';
                list.append(empty);
            }
            for (const entry of rows) {
                const row = document.createElement('div');
                row.className = 'acg-approval-row';
                const info = document.createElement('div');
                info.className = 'acg-approval-info';
                const name = document.createElement('strong');
                name.textContent = entry.available && entry.seriesName ? entry.seriesName : 'Unavailable series';
                const meta = document.createElement('small');
                const date = dateLabel(entry.approvedUtc);
                meta.textContent = (date ? 'Approved ' + date : 'Saved approval') +
                    (!entry.available ? ' · No longer accessible' : '');
                info.append(name, meta);
                const revoke = makeButton('Revoke', 'acg-revoke');
                revoke.dataset.acgSeries = entry.seriesId;
                revoke.setAttribute('aria-label', 'Revoke approval for ' + name.textContent);
                revoke.disabled = busy || confirmingAll;
                revoke.addEventListener('click', () => void performRevoke(entry));
                row.append(info, revoke);
                list.append(row);
            }
            renderPreference();
            all.disabled = busy || confirmingAll || !rows.length;
            confirmAll.disabled = busy;
            cancelAll.disabled = busy;
            confirmPanel.hidden = !confirmingAll;
            dialog.setAttribute('aria-busy', String(busy));
            // Preserve keyboard focus as the list is rebuilt.
            if (focusedRow) {
                const matching = [...list.querySelectorAll('button')].find(b => b.dataset.acgSeries === focusedRow);
                if (matching && !matching.disabled) matching.focus();
                else closeButton.focus();
            }
        }
        function setStatus(message, error = false) {
            if (closed) return;
            status.textContent = message;
            status.classList.toggle('acg-error', error);
        }
        function countLabel() {
            return rows.length + ' saved series';
        }
        async function load() {
            if (busy || !sessionValid()) return;
            confirmingAll = false;
            busy = true;
            setStatus('Loading saved approvals…');
            render();
            void loadPreference();
            try {
                const result = await scopedRequest('Approval/Details');
                if (!Array.isArray(result) || result.some(entry => !entry || typeof entry.seriesId !== 'string'))
                    throw new Error('Invalid approval list');
                rows = result;
                loaded = true;
                setStatus(countLabel());
            } catch (error) {
                if (!closed) setStatus('Could not load approvals. Use Refresh to retry. (' + error.message + ')', true);
            } finally {
                busy = false;
                render();
            }
        }
        async function performRevoke(entry) {
            if (busy || confirmingAll || !sessionValid()) return;
            busy = true;
            setStatus('Revoking approval…');
            render();
            try {
                const response = await scopedRequest('Approval?seriesId=' + encodeURIComponent(entry.seriesId), { method: 'DELETE' });
                if (response?.saved !== false || normalId(response.seriesId) !== normalId(entry.seriesId))
                    throw new Error('Invalid revoke response');
                rows = rows.filter(row => row.seriesId !== entry.seriesId);
                setStatus('Approval revoked. ' + countLabel() + '.');
            } catch (error) {
                if (!closed) setStatus('Could not revoke approval. Try again. (' + error.message + ')', true);
            } finally {
                busy = false;
                render();
            }
        }
        async function performRevokeAll() {
            if (busy || !confirmingAll || !sessionValid()) return;
            busy = true;
            setStatus('Revoking all approvals…');
            render();
            try {
                const response = await scopedRequest('Approval/All', { method: 'DELETE' });
                if (!Number.isInteger(response?.revokedCount) || response.revokedCount < 0)
                    throw new Error('Invalid bulk revoke response');
                rows = [];
                setStatus('All saved approvals revoked.');
            } catch (error) {
                if (!closed) setStatus('Could not revoke all approvals. Try again. (' + error.message + ')', true);
            } finally {
                busy = false;
                confirmingAll = false;
                render();
                if (!closed) closeButton.focus();
            }
        }
        closeButton.addEventListener('click', close);
        reload.addEventListener('click', () => void load());
        all.addEventListener('click', () => {
            if (busy || !rows.length || !sessionValid()) return;
            confirmingAll = true;
            render();
            cancelAll.focus();
        });
        cancelAll.addEventListener('click', () => {
            confirmingAll = false;
            render();
            all.focus();
        });
        confirmAll.addEventListener('click', () => void performRevokeAll());
        overlay.addEventListener('click', event => {
            if (event.target === overlay) close();
            event.stopPropagation();
        });
        document.addEventListener('keydown', keydown, true);
        root.addEventListener('hashchange', close);
        closeButton.focus();
        void load();
    }

    function installSettingsEntry(deps) {
        // Jellyfin Web v12.4: the account Settings component has this fixed page ID
        // and a Playback preferences link. Re-insert on client-side navigation.
        // The new UI is isolated from the native playback interceptor.
        let scheduled = false;
        function sync() {
            scheduled = false;
            const page = document.getElementById('myPreferencesMenuPage');
            const anchor = page?.querySelector('.lnkPlaybackPreferences');
            const existing = page?.querySelector('[data-acg-settings-entry]');
            const session = currentSession(deps);
            const locationPart = root.location.hash.slice(1);
            const query = locationPart.includes('?') ? locationPart.split('?')[1] : root.location.search;
            const viewedUser = new URLSearchParams(query).get('userId');
            // Do not display a 'my approvals' action while an administrator is
            // inspecting another user's settings. The API itself also ignores URL user IDs.
            if (!anchor || !session || (viewedUser && normalId(viewedUser) !== session.userId)) {
                existing?.remove();
                return;
            }
            if (existing) return;
            const button = makeButton('Content approvals', 'acg-settings-entry');
            button.setAttribute('data-acg-settings-entry', '');
            button.addEventListener('click', () => {
                const now = currentSession(deps);
                const hashQuery = root.location.hash.split('?')[1] ?? root.location.search;
                const requestedUser = new URLSearchParams(hashQuery).get('userId');
                if (!now || (requestedUser && normalId(requestedUser) !== now.userId)) return;
                openApprovalManager(deps);
            });
            anchor.insertAdjacentElement('afterend', button);
        }
        function schedule() {
            if (scheduled) return;
            scheduled = true;
            root.setTimeout(sync, 40);
        }
        const observer = new MutationObserver(schedule);
        observer.observe(document.documentElement, { childList: true, subtree: true });
        root.addEventListener('hashchange', schedule);
        schedule();
    }

    // Jellyfin Web 12.4 supplies no context-menu extension API. Bind only to
    // the menu opened from an item details More button or a verified series card.
    // The server verifies the actual item type and library access before we add a row.
    function installSeriesMenu(deps) {
        let pending = null;
        const knownCommands = new Set(['addtocollection', 'addtoplaylist', 'downloadall',
            'edit', 'editimages', 'refresh', 'share', 'queue', 'queuenext', 'shuffle',
            'delete', 'copy-stream', 'multiSelect', 'moremediainfo']);
        const sheets = () => [...document.querySelectorAll('.actionSheet')];

        function sync() {
            const context = pending;
            if (!context || !context.state || Date.now() > context.deadline ||
                !sameSession(deps, context.session) || root.location.hash !== context.hash) return;
            const sheet = sheets().find(s => !context.existing.has(s) &&
                [...s.querySelectorAll('.actionSheetMenuItem[data-id]')]
                    .some(b => knownCommands.has(b.dataset.id)));
            const list = sheet?.querySelector('.actionSheetScroller');
            if (!list || list.querySelector('[data-acg-series-menu]') || !sheet.classList.contains('opened')) return;
            pending = null;
            // A native menu item with NO data-id causes the native action sheet to
            // close without choosing a Jellyfin command. Wait for its close event
            // (including history/focus cleanup) before opening our own modal.
            const row = makeButton('', 'listItem listItem-button actionSheetMenuItem acg-series-menu');
            row.setAttribute('data-acg-series-menu', '');
            const text = document.createElement('span');
            text.className = 'listItemBody actionSheetItemText';
            text.textContent = 'Content approval';
            row.append(text);
            row.addEventListener('click', () => {
                sheet.addEventListener('close', () => {
                    if (sameSession(deps, context.session) && root.location.hash === context.hash)
                        root.setTimeout(() => {
                            if (sameSession(deps, context.session) && root.location.hash === context.hash)
                                openSeriesApproval(deps, context.id);
                        }, 0);
                }, { once: true });
            }, { once: true });
            list.append(row);
        }
        document.addEventListener('click', event => {
            if (!(event.target instanceof Element)) return;
            // Subsequent clicks invalidate any unclaimed asynchronous menu context.
            pending = null;
            const detail = event.target.closest('#itemDetailPage .btnMoreCommands');
            const cardButton = event.target.closest('[data-action="menu"]');
            const card = cardButton?.closest('[data-type="Series"][data-id]');
            const session = currentSession(deps);
            if ((!detail && !card) || !session) return;
            const params = new URLSearchParams(root.location.hash.split('?')[1] ?? root.location.search);
            const id = detail ? params.get('id') : card.dataset.id;
            const serverId = detail ? params.get('serverId') : card.dataset.serverid;
            if (!/^[0-9a-f]{32}$/i.test(normalId(id))) return;
            // Do not bind a card from a different connected server to the current account.
            if (serverId && normalId(session.client.serverInfo?.()?.Id) !== normalId(serverId)) return;
            const context = { id, session, hash: root.location.hash, existing: new Set(sheets()),
                deadline: Date.now() + 8000, state: null };
            pending = context;
            request(session.client, 'Approval/Series?seriesId=' + encodeURIComponent(id))
                .then(state => {
                    if (pending !== context || normalId(state?.seriesId) !== normalId(id)) return;
                    context.state = state;
                    sync();
                }).catch(() => { if (pending === context) pending = null; });
        }, true);
        const observer = new MutationObserver(sync);
        observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true,
            attributeFilter: ['class'] });
        root.addEventListener('hashchange', () => { pending = null; });
    }

    function openSeriesApproval(deps, seriesId) {
        if (document.querySelector('.acg-overlay')) return;
        const session = currentSession(deps);
        if (!session) return;
        const priorFocus = document.activeElement;
        const overlay = document.createElement('div');
        overlay.className = 'acg-overlay acg-series-overlay';
        const dialog = document.createElement('section');
        dialog.className = 'acg-dialog acg-manager acg-series-dialog';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', 'acg-series-heading');
        const title = document.createElement('h2');
        title.id = 'acg-series-heading';
        title.textContent = 'Content approval';
        const name = document.createElement('p');
        name.className = 'acg-title';
        const status = document.createElement('p');
        status.className = 'acg-manager-status';
        status.setAttribute('role', 'status');
        const desc = document.createElement('p');
        desc.textContent = 'Saved approval skips future adult-content warnings for this entire series, for your account only.';
        const actions = document.createElement('div');
        actions.className = 'acg-actions';
        const closeButton = makeButton('Close');
        const refresh = makeButton('Refresh');
        const change = makeButton('Save approval', 'acg-yes');
        change.hidden = true;
        actions.append(closeButton, refresh, change);
        dialog.append(title, name, desc, status, actions);
        overlay.append(dialog);
        document.body.append(overlay);
        let state, busy = false, closed = false;
        const close = () => {
            if (closed) return;
            closed = true;
            document.removeEventListener('keydown', keydown, true);
            root.removeEventListener('hashchange', close);
            overlay.remove();
            if (priorFocus?.isConnected) priorFocus.focus();
        };
        const valid = () => {
            if (!sameSession(deps, session)) close();
            return !closed;
        };
        const keydown = event => {
            if (event.key === 'Escape') {
                event.preventDefault(); event.stopImmediatePropagation(); close();
            } else if (event.key === 'Tab') {
                const buttons = [...dialog.querySelectorAll('button:not([disabled]):not([hidden])')];
                const i = buttons.indexOf(document.activeElement);
                if (event.shiftKey && i <= 0) { event.preventDefault(); buttons.at(-1)?.focus(); }
                else if (!event.shiftKey && (i < 0 || i === buttons.length - 1)) {
                    event.preventDefault(); buttons[0]?.focus();
                }
                event.stopPropagation();
            }
        };
        function render(message, error = false) {
            if (!valid()) return;
            name.textContent = state?.seriesName || '';
            if (message) status.textContent = message;
            status.classList.toggle('acg-error', error);
            refresh.disabled = busy;
            change.hidden = !state || (!state.canSave && !state.approved);
            change.disabled = busy;
            change.textContent = state?.approved ? 'Revoke approval' : 'Save approval';
            change.className = state?.approved ? 'acg-danger' : 'acg-yes';
            dialog.setAttribute('aria-busy', String(busy));
        }
        async function load() {
            if (busy || !valid()) return;
            busy = true;
            state = undefined;
            render('Loading approval…');
            try {
                const result = await request(session.client,
                    'Approval/Series?seriesId=' + encodeURIComponent(seriesId));
                if (!valid()) return;
                if (normalId(result?.seriesId) !== normalId(seriesId) ||
                    typeof result.approved !== 'boolean' || typeof result.canSave !== 'boolean')
                    throw new Error('Invalid approval state');
                state = result;
                render(state.approved ? (state.canSave ? 'Approval saved.' :
                    'Approval saved, but remembered approvals are currently disabled.') :
                    (state.canSave ? 'No saved approval.' : 'Remembered approvals are disabled.'));
            } catch (error) {
                render('Could not load approval. Refresh to retry. (' + error.message + ')', true);
            } finally { busy = false; if (valid()) { refresh.disabled = false; change.disabled = false; dialog.setAttribute('aria-busy', 'false'); } }
        }
        change.addEventListener('click', async () => {
            if (busy || !valid() || !state || (!state.approved && !state.canSave)) return;
            const desired = !state.approved;
            busy = true;
            render(desired ? 'Saving approval…' : 'Revoking approval…');
            try {
                const result = desired ? await request(session.client, 'Approval', {
                    method: 'POST', body: JSON.stringify({ seriesId, approved: true })
                }) : await request(session.client, 'Approval?seriesId=' + encodeURIComponent(seriesId),
                    { method: 'DELETE' });
                if (!valid()) return;
                if (normalId(result?.seriesId) !== normalId(seriesId) || result.saved !== desired)
                    throw new Error('Unexpected approval response');
                state.approved = desired;
                render(desired ? 'Approval saved.' : 'Approval revoked. Future flagged playback will ask again when your guard is enabled.');
            } catch (error) {
                // Uncertain result: require a fresh read before another write.
                state = undefined;
                render('Could not update approval. Refresh to verify. (' + error.message + ')', true);
            } finally { busy = false; if (valid()) { refresh.disabled = false; change.disabled = false; dialog.setAttribute('aria-busy', 'false'); } }
        });
        closeButton.addEventListener('click', close);
        refresh.addEventListener('click', () => void load());
        overlay.addEventListener('click', event => { if (event.target === overlay) close(); event.stopPropagation(); });
        root.addEventListener('hashchange', close);
        document.addEventListener('keydown', keydown, true);
        closeButton.focus();
        void load();
    }

    function showDialog(check, seriesName) {
        return new Promise(resolve => {
            const previousFocus = document.activeElement;
            const overlay = document.createElement('div');
            overlay.className = 'acg-overlay';
            const dialog = document.createElement('section');
            dialog.className = 'acg-dialog';
            dialog.setAttribute('role', 'alertdialog');
            dialog.setAttribute('aria-modal', 'true');
            dialog.setAttribute('aria-labelledby', 'acg-title');
            dialog.setAttribute('aria-describedby', 'acg-message');
            const heading = document.createElement('h2');
            heading.id = 'acg-title';
            heading.textContent = 'Adult content warning';
            const title = document.createElement('p');
            title.className = 'acg-title';
            title.textContent = check.itemName || 'This title';
            const message = document.createElement('p');
            message.id = 'acg-message';
            message.textContent = check.warningText || 'This title may contain adult content. Continue?';
            dialog.append(heading, title, message);
            if (Array.isArray(check.matchedReasons) && check.matchedReasons.length) {
                const list = document.createElement('ul');
                for (const reason of check.matchedReasons) {
                    const li = document.createElement('li');
                    li.textContent = reason;
                    list.append(li);
                }
                dialog.append(list);
            }
            let remember = null;
            if (check.canRememberSeries && check.seriesId) {
                const label = document.createElement('label');
                label.className = 'acg-remember';
                remember = document.createElement('input');
                remember.type = 'checkbox';
                remember.id = 'acg-remember-series';
                label.append(remember, document.createTextNode(
                    'Save approval for this series' + (seriesName ? ' (' + seriesName + ')' : '') +
                    ' — skip future warnings for my account.'));
                dialog.append(label);
            }
            let skipAll = null;
            if (check.canSkipAllWarnings === true) {
                const label = document.createElement('label');
                label.className = 'acg-remember acg-all-warnings';
                skipAll = document.createElement('input');
                skipAll.type = 'checkbox';
                skipAll.id = 'acg-skip-all-warnings';
                const wording = document.createElement('span');
                wording.append(document.createTextNode('Skip all future adult-content warnings for my account'));
                const detail = document.createElement('small');
                detail.textContent = 'All movies and shows. Turn warnings back on in Settings → Content approvals.';
                wording.append(detail);
                label.append(skipAll, wording);
                dialog.append(label);
                // Choices are mutually exclusive: all content or only this series.
                skipAll.addEventListener('change', () => { if (skipAll.checked && remember) remember.checked = false; });
                remember?.addEventListener('change', () => { if (remember.checked) skipAll.checked = false; });
            }
            const actions = document.createElement('div');
            actions.className = 'acg-actions';
            const no = document.createElement('button');
            no.type = 'button';
            no.textContent = 'No, go back';
            const yes = document.createElement('button');
            yes.type = 'button';
            yes.className = 'acg-yes';
            yes.textContent = 'Yes, play';
            actions.append(no, yes);
            dialog.append(actions);
            overlay.append(dialog);
            const full = document.fullscreenElement || document.webkitFullscreenElement;
            // A video element cannot display arbitrary overlay children.
            (full && full.tagName !== 'VIDEO' ? full : document.body).append(overlay);
            let settled = false;
            const finish = accepted => {
                if (settled) return;
                settled = true;
                document.removeEventListener('keydown', keydown, true);
                overlay.remove();
                if (previousFocus && previousFocus.isConnected) previousFocus.focus();
                resolve({ accepted, remember: accepted && !skipAll?.checked && Boolean(remember?.checked),
                    skipAll: accepted && Boolean(skipAll?.checked) });
            };
            const keydown = event => {
                if (event.key === 'Escape') {
                    event.preventDefault(); event.stopImmediatePropagation(); finish(false);
                } else if (event.key === 'Tab') {
                    const controls = [remember, skipAll, no, yes].filter(Boolean);
                    const index = controls.indexOf(document.activeElement);
                    if (event.shiftKey && index <= 0) {
                        event.preventDefault(); controls.at(-1).focus();
                    } else if (!event.shiftKey && (index === controls.length - 1 || index === -1)) {
                        event.preventDefault(); controls[0].focus();
                    }
                    event.stopPropagation();
                }
            };
            no.addEventListener('click', () => finish(false));
            yes.addEventListener('click', () => finish(true));
            overlay.addEventListener('click', event => {
                if (event.target === overlay) finish(false);
                event.stopPropagation();
            });
            document.addEventListener('keydown', keydown, true);
            no.focus();
        });
    }

    function addStyle() {
        if (document.getElementById('acg-style')) return;
        const style = document.createElement('style');
        style.id = 'acg-style';
        style.textContent = `
          .acg-overlay{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box}
          .acg-dialog{box-sizing:border-box;width:min(100%,520px);max-height:85vh;overflow:auto;background:#242424;color:#fff;border:1px solid #555;border-radius:14px;padding:24px;box-shadow:0 12px 60px #000a;text-align:left}
          .acg-dialog h2{font-size:1.4em;margin:0 0 12px}
          .acg-title{font-size:1.2em;font-weight:600}
          .acg-dialog p,.acg-dialog ul{line-height:1.5;margin:0 0 14px}
          .acg-dialog ul{padding-left:24px}
          .acg-remember{display:flex;gap:10px;align-items:flex-start;padding:14px 0;line-height:1.4}
          .acg-remember input{flex-shrink:0;width:22px;height:22px;margin:0}
          .acg-all-warnings{border-top:1px solid #484848}
          .acg-all-warnings small{display:block;color:#c7c7c7;padding-top:5px;font-size:.88em}
          .acg-preference-panel{border:1px solid #555;border-radius:8px;padding:12px;margin:0 0 16px}
          .acg-preference-panel h3{font-size:1.08em;margin:0}
          .acg-preference-panel .acg-remember{padding:10px 0}
          .acg-preference-panel .acg-preference-status{color:#d9d9d9;font-size:.92em;margin:0 0 8px;overflow-wrap:anywhere}
          .acg-preference-panel .acg-preference-status.acg-error{color:#ffb2ad}
          .acg-preference-panel .acg-preference-note{color:#bcbcbc;font-size:.86em;margin:0}
          .acg-actions{display:flex;justify-content:flex-end;gap:12px;flex-wrap:wrap;margin-top:16px}
          .acg-actions button{padding:12px 20px;min-height:44px;background:#555;color:white;border:0;border-radius:7px;font:inherit;cursor:pointer}
          .acg-actions .acg-yes{background:#167ab5}
          .acg-dialog :focus-visible{outline:3px solid #9edbff;outline-offset:3px}
          .acg-settings-entry{box-sizing:border-box;display:block;width:100%;margin:0;padding:14px 18px;text-align:left;color:inherit;background:transparent;border:0;border-bottom:1px solid rgba(128,128,128,.35);font:inherit;cursor:pointer;min-height:48px}
          .acg-settings-entry:hover,.acg-settings-entry:focus-visible{background:rgba(128,128,128,.15)}
          .acg-manager{width:min(100%,620px);max-height:min(85vh,85dvh);-webkit-overflow-scrolling:touch}
          .acg-manager-header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:14px}
          .acg-manager-header h2{margin:0}
          .acg-manager button{min-height:44px;padding:10px 14px;background:#555;color:#fff;border:0;border-radius:7px;font:inherit;cursor:pointer}
          .acg-manager .acg-danger{background:#962f39}
          .acg-manager .acg-yes{background:#167ab5}
          .acg-manager button[hidden]{display:none!important}
          .acg-manager button:disabled{opacity:.5;cursor:default}
          .acg-manager-status{font-size:.9em;color:#bcbcbc;overflow-wrap:anywhere}
          .acg-manager-status.acg-error{color:#ffb2ad}
          .acg-approval-list{border-top:1px solid #484848;margin-bottom:12px}
          .acg-approval-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 0;border-bottom:1px solid #484848}
          .acg-approval-info{min-width:0;overflow-wrap:anywhere}
          .acg-approval-info strong{display:block;line-height:1.4}
          .acg-approval-info small{display:block;color:#bcbcbc;padding-top:4px}
          .acg-revoke{flex-shrink:0}
          .acg-empty{padding:18px 0 4px}
          .acg-confirm-panel{padding:12px;background:#383030;border:1px solid #87545a;border-radius:8px;margin:12px 0}
          .acg-confirm-panel[hidden]{display:none!important}
          @media(max-width:480px){.acg-dialog{padding:18px}.acg-actions button{flex:1}.acg-manager-header{gap:8px}.acg-manager-header h2{font-size:1.25em}}
        `;
        document.head.append(style);
    }

    root[key] = async () => class AdultContentGuardWebPlugin {
        constructor(deps) {
            this.id = 'a0a4f982-1d2d-4f47-8e21-bc0e55b2a190-web';
            this.name = 'Adult Content Guard';
            this.type = 'preplayintercept';
            this.priority = -100;
            this.deps = deps;
            this.pending = false;
            addStyle();
            root.AdultContentGuard = {
                version: '1.6.1',
                registered: true,
                async getPreference() {
                    return request(deps.ServerConnections.currentApiClient(), 'Preference');
                },
                async listApprovals() {
                    return request(deps.ServerConnections.currentApiClient(), 'Approval');
                },
                async listApprovalDetails() {
                    return request(deps.ServerConnections.currentApiClient(), 'Approval/Details');
                },
                async revokeAll() {
                    return request(deps.ServerConnections.currentApiClient(), 'Approval/All', { method: 'DELETE' });
                },
                openSeriesApproval(seriesId) { openSeriesApproval(deps, seriesId); },
                openManager() {
                    openApprovalManager(deps);
                },
                async revoke(seriesId) {
                    return request(deps.ServerConnections.currentApiClient(),
                        'Approval?seriesId=' + encodeURIComponent(seriesId), { method: 'DELETE' });
                },
                async check(itemId) {
                    return request(deps.ServerConnections.currentApiClient(),
                        'Check?itemId=' + encodeURIComponent(itemId));
                }
            };
            installSettingsEntry(deps);
            installSeriesMenu(deps);
            console.info('[Adult Content Guard] 1.6.1 registered');
        }

        async intercept(options) {
            const item = options?.item;
            if (!item?.Id || (options.mediaType || item.MediaType) !== 'Video') return;
            const client = item.ServerId ? this.deps.ServerConnections.getApiClient(item.ServerId)
                : this.deps.ServerConnections.currentApiClient();
            if (!client) throw new Error('Adult Content Guard: no API client');
            // Reject overlapping requests rather than allow a second play behind the dialog.
            if (this.pending) throw new Error('An adult content check is already in progress');
            this.pending = true;
            const playbackToken = client.accessToken();
            const playbackUser = client.getCurrentUserId?.();
            const uiSession = currentSession(this.deps);
            const identityChanged = () => client.accessToken() !== playbackToken ||
                client.getCurrentUserId?.() !== playbackUser || (uiSession && !sameSession(this.deps, uiSession));
            try {
                let check;
                try {
                    check = await request(client, 'Check?itemId=' + encodeURIComponent(item.Id));
                    if (typeof check.requiresConfirmation !== 'boolean')
                        throw new Error('Invalid check response');
                } catch (error) {
                    // Fail open deliberately: unavailable API must not disable the movie library.
                    // This is a personal warning, NOT parental-control enforcement.
                    console.warn('[Adult Content Guard] Check failed; playback allowed', error);
                    return;
                }
                if (identityChanged()) throw new Error('Adult Content Guard: account changed');
                if (!check.requiresConfirmation) return;
                this.deps.loading?.hide?.();
                const decision = await showDialog(check, item.SeriesName);
                if (identityChanged()) throw new Error('Adult Content Guard: account changed');
                if (!decision.accepted) throw new Error('Adult Content Guard: playback declined');
                if (decision.skipAll) {
                    try {
                        const state = await request(client, 'Preference', {
                            method: 'PUT', body: JSON.stringify({ skipAllWarnings: true })
                        });
                        if (!validPreference(state) || state.skipAllWarnings !== true || state.effectiveGuardEnabled !== false)
                            throw new Error('Unexpected preference response');
                    } catch (error) {
                        console.error('[Adult Content Guard] Could not save warning preference', error);
                        try { this.deps.toast?.('Could not save the account-wide preference. This playback is allowed; check Settings to verify.'); }
                        catch (toastError) { console.warn('[Adult Content Guard] Toast unavailable', toastError); }
                    }
                } else if (decision.remember) {
                    try {
                        await request(client, 'Approval', {
                            method: 'POST',
                            body: JSON.stringify({ seriesId: check.seriesId, approved: true })
                        });
                    } catch (error) {
                        console.error('[Adult Content Guard] Could not save approval', error);
                        try { this.deps.toast?.('Could not save series approval. This playback is allowed.'); }
                        catch (toastError) { console.warn('[Adult Content Guard] Toast unavailable', toastError); }
                    }
                }
                if (identityChanged()) throw new Error('Adult Content Guard: account changed');
            } finally {
                this.pending = false;
            }
        }
    };
})(window);
