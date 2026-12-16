/* Adult Content Guard 1.1 — Jellyfin Web 12.4 PreplayIntercept.
   Loaded synchronously by index.html before the app. The config.json plugins list
   names the window factory below. No wrapping fetch, scraping buttons or browser extension. */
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
                label.append(remember, document.createTextNode(
                    'Save approval for this series' + (seriesName ? ' (' + seriesName + ')' : '') +
                    ' — skip future warnings for my account.'));
                dialog.append(label);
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
                resolve({ accepted, remember: accepted && Boolean(remember?.checked) });
            };
            const keydown = event => {
                if (event.key === 'Escape') {
                    event.preventDefault(); event.stopImmediatePropagation(); finish(false);
                } else if (event.key === 'Tab') {
                    const controls = [remember, no, yes].filter(Boolean);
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
          .acg-actions{display:flex;justify-content:flex-end;gap:12px;flex-wrap:wrap;margin-top:16px}
          .acg-actions button{padding:12px 20px;min-height:44px;background:#555;color:white;border:0;border-radius:7px;font:inherit;cursor:pointer}
          .acg-actions .acg-yes{background:#167ab5}
          .acg-dialog :focus-visible{outline:3px solid #9edbff;outline-offset:3px}
          @media(max-width:480px){.acg-dialog{padding:18px}.acg-actions button{flex:1}}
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
                version: '1.1.0',
                registered: true,
                async listApprovals() {
                    return request(deps.ServerConnections.currentApiClient(), 'Approval');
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
            console.info('[Adult Content Guard] 1.1 registered');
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
                if (!check.requiresConfirmation) return;
                this.deps.loading?.hide?.();
                const decision = await showDialog(check, item.SeriesName);
                if (!decision.accepted) throw new Error('Adult Content Guard: playback declined');
                if (decision.remember) {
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
            } finally {
                this.pending = false;
            }
        }
    };
})(window);
