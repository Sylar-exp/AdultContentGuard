// Run alongside interceptor.test.cjs. The fixture reflects Jellyfin Web v12.4's
// stable settings page ID and Playback link class. UI and API behavior are mocked.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../web/adult-content-guard.js'), 'utf8');

async function fixture({ failDelete = false, failLoad = false, otherUser = false, skipped = false, allowed = true, enabled = true, failPreference = false, failPreferenceWrite = false } = {}) {
    const origin = 'https://jf.example.test/base/';
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
        url: origin + 'web/index.html#/mypreferencesmenu?userId=' + (otherUser ? 'other-user' : 'my-user'),
        runScripts: 'outside-only'
    });
    const w = dom.window;
    let userId = 'my-user', token = 'my-token';
    const saved = [
        { seriesId:'a', seriesName:'A & <script>Test</script>', available:true, approvedUtc:'2026-01-01T00:00:00Z' },
        { seriesId:'b', available:false, approvedUtc:'2026-02-01T00:00:00Z' }
    ];
    const calls = [];
    let skip = skipped;
    const client = {
        accessToken: () => token,
        getCurrentUserId: () => userId,
        getUrl: route => origin + route
    };
    w.fetch = async (url, options) => {
        const endpoint = new URL(url).pathname;
        const method = options.method || 'GET';
        calls.push({ url, method, auth: options.headers.Authorization, body: options.body });
        if (endpoint.endsWith('/Preference')) {
            if (method === 'GET' && failPreference) return {ok:false,status:503};
            if (method === 'PUT') {
                if (failPreferenceWrite) return {ok:false,status:503};
                skip = JSON.parse(options.body).skipAllWarnings;
                if (skip && (!allowed || !enabled)) throw new Error('Attempted disallowed opt-out');
            }
            return {ok:true,json:async()=>({skipAllWarnings:skip,canSkipAllWarnings:allowed && enabled,
                guardEnabled:enabled,effectiveGuardEnabled:enabled && !(allowed && skip)})};
        }
        if (method === 'GET' && endpoint.endsWith('/Approval/Details')) {
            return failLoad ? {ok:false,status:404} : {ok:true,json:async()=>saved.map(x=>({...x}))};
        }
        if (method === 'DELETE' && failDelete) return {ok:false,status:500};
        if (method === 'DELETE' && endpoint.endsWith('/Approval/All')) {
            const revokedCount = saved.length;
            saved.splice(0);
            return {ok:true,json:async()=>({revokedCount})};
        }
        if (method === 'DELETE' && endpoint.endsWith('/Approval')) {
            const seriesId = new URL(url).searchParams.get('seriesId');
            const index = saved.findIndex(x=>x.seriesId===seriesId);
            if(index >=0) saved.splice(index,1);
            return {ok:true,json:async()=>({saved:false,seriesId})};
        }
        throw new Error('Unexpected request: ' + url);
    };
    w.eval(script);
    const Plugin = await w.AdultContentGuardWebPlugin();
    new Plugin({ServerConnections:{currentApiClient:()=>client}});
    const attachSettings = () => {
        const page=w.document.createElement('div'); page.id='myPreferencesMenuPage';
        page.innerHTML='<div class="verticalSection"><a class="lnkPlaybackPreferences" href="#">Playback</a></div>';
        w.document.body.append(page);
        return page;
    };
    const wait = async (predicate) => {
        for(let i=0;i<100;i++) {
            const result=predicate();
            if(result) return result;
            await new Promise(r=>setTimeout(r,10));
        }
        throw new Error('Timed out waiting for UI');
    };
    const select = selector => w.document.querySelector(selector);
    const button = label => [...w.document.querySelectorAll('.acg-manager button')].find(x=>x.textContent===label);
    const open = async () => {
        attachSettings();
        (await wait(()=>select('[data-acg-settings-entry]'))).click();
        await wait(()=>select('.acg-manager-status') && !select('.acg-manager-status').textContent.startsWith('Loading'));
        await wait(()=>!select('#acg-preference-status').textContent.startsWith('Loading'));
    };
    return {dom,w,saved,calls,attachSettings,wait,select,button,open,get skip(){return skip;},
        switchUser(){userId='other-user';token='other-token';}};
}

test('settings action appears after navigation and has no duplicate after rerender', async t=>{
    const x=await fixture(); t.after(()=>x.dom.window.close());
    assert.equal(x.select('[data-acg-settings-entry]'),null);
    let page=x.attachSettings();
    const button=await x.wait(()=>x.select('[data-acg-settings-entry]'));
    assert.equal(button.previousElementSibling.className,'lnkPlaybackPreferences');
    page.remove();
    page=x.attachSettings();
    await x.wait(()=>x.select('[data-acg-settings-entry]'));
    assert.equal(page.querySelectorAll('[data-acg-settings-entry]').length,1);
});

test('other user settings page never displays my approval action', async t=>{
    const x=await fixture({otherUser:true}); t.after(()=>x.dom.window.close());
    x.attachSettings();
    await new Promise(r=>setTimeout(r,150));
    assert.equal(x.select('[data-acg-settings-entry]'),null);
    assert.equal(x.calls.length,0);
});

test('named and unavailable approvals use text content; single revoke updates list', async t=>{
    const x=await fixture(); t.after(()=>x.dom.window.close());
    await x.open();
    assert.equal(x.w.document.querySelectorAll('.acg-approval-row').length,2);
    assert.match(x.select('.acg-approval-row').textContent,/A & <script>Test<\/script>/);
    assert.equal(x.select('.acg-approval-row script'),null);
    assert.match(x.select('.acg-approval-list').textContent,/Unavailable series/);
    x.select('[data-acg-series="a"]').click();
    await x.wait(()=>x.saved.length===1 && x.w.document.querySelectorAll('.acg-approval-row').length===1);
    assert.equal(x.calls.at(-1).method,'DELETE');
    assert.equal(x.calls.at(-1).auth,'MediaBrowser Token="my-token"');
    assert.match(x.select('.acg-manager-status').textContent,/Approval revoked/);
    x.button('Refresh').click();
    await x.wait(()=>x.select('.acg-manager-status').textContent==='1 saved series');
    assert.equal(x.w.document.querySelectorAll('.acg-approval-row').length,1);
});

test('bulk revoke requires explicit confirmation, cancel does nothing, confirms all', async t=>{
    const x=await fixture(); t.after(()=>x.dom.window.close());
    await x.open();
    x.button('Revoke all approvals').click();
    assert.equal(x.select('.acg-confirm-panel').hidden,false);
    assert.equal(x.saved.length,2);
    x.button('Cancel').click();
    assert.equal(x.select('.acg-confirm-panel').hidden,true);
    assert.equal(x.calls.filter(c=>c.method==='DELETE').length,0);
    x.button('Revoke all approvals').click();
    x.button('Confirm revoke all').click();
    await x.wait(()=>x.select('.acg-empty')?.textContent==='No saved series approvals.');
    assert.equal(x.saved.length,0);
    assert.equal(x.calls.filter(c=>c.method==='DELETE').length,1);
    assert.match(x.calls.at(-1).url,/Approval\/All$/);
});

test('failed revoke leaves the row available and displays failure', async t=>{
    const x=await fixture({failDelete:true}); t.after(()=>x.dom.window.close());
    await x.open();
    x.select('[data-acg-series="a"]').click();
    await x.wait(()=>x.select('.acg-manager-status').classList.contains('acg-error'));
    assert.equal(x.saved.length,2);
    assert.equal(x.w.document.querySelectorAll('.acg-approval-row').length,2);
    assert.equal(x.select('[data-acg-series="a"]').disabled,false);
});

test('failed initial load displays an error and does not claim empty saved list', async t=>{
    const x=await fixture({failLoad:true}); t.after(()=>x.dom.window.close());
    await x.open();
    assert.match(x.select('.acg-manager-status').textContent,/Could not load/);
    assert.equal(x.select('.acg-empty'),null);
    assert.equal(x.button('Revoke all approvals').disabled,true);
    assert.equal(x.button('Refresh').disabled,false);
});

test('account switch closes stale dialog without sending revocation for the new account', async t=>{
    const x=await fixture(); t.after(()=>x.dom.window.close());
    await x.open();
    x.switchUser();
    x.select('[data-acg-series="a"]').click();
    assert.equal(x.select('.acg-manager'),null);
    assert.equal(x.saved.length,2);
    assert.equal(x.calls.filter(c=>c.method==='DELETE').length,0);
});

test('close and reopen refetch live server list', async t=>{
    const x=await fixture(); t.after(()=>x.dom.window.close());
    await x.open();
    x.button('Close').click();
    assert.equal(x.select('.acg-manager'),null);
    x.saved.pop();
    x.select('[data-acg-settings-entry]').click();
    await x.wait(()=>x.select('.acg-manager-status').textContent==='1 saved series');
    assert.equal(x.calls.filter(c=>c.method==='GET' && c.url.endsWith('/Approval/Details')).length,2);
});

test('personal settings re-enable guard and retain all series approvals',async t=>{
    const x=await fixture({skipped:true});t.after(()=>x.dom.window.close());
    await x.open();
    const toggle=x.select('#acg-show-warnings');
    assert.equal(toggle.checked,false);
    assert.match(x.select('#acg-preference-status').textContent,/All warnings are off/);
    toggle.click();
    await x.wait(()=>x.skip===false && toggle.checked && !toggle.disabled);
    assert.match(x.select('#acg-preference-status').textContent,/Warnings are on/);
    assert.deepEqual(JSON.parse(x.calls.find(c=>c.method==='PUT').body),{skipAllWarnings:false});
    assert.equal(x.saved.length,2);
    toggle.click();
    await x.wait(()=>x.skip===true && !toggle.checked && !toggle.disabled);
    assert.equal(x.saved.length,2);
});
test('administrator policy disables opt-out but permits clearing retained choice',async t=>{
    const x=await fixture({skipped:true,allowed:false});t.after(()=>x.dom.window.close());
    await x.open();
    const toggle=x.select('#acg-show-warnings');
    assert.match(x.select('#acg-preference-status').textContent,/administrator disallows/);
    assert.equal(toggle.disabled,false);
    toggle.click();
    await x.wait(()=>x.skip===false && toggle.checked && toggle.disabled);
    assert.match(x.select('#acg-preference-status').textContent,/does not allow/);
});
test('server-wide disabled guard is clearly distinguished from account preference',async t=>{
    const x=await fixture({enabled:false});t.after(()=>x.dom.window.close());
    await x.open();
    const toggle=x.select('#acg-show-warnings');
    assert.equal(toggle.checked,true);
    assert.equal(toggle.disabled,true);
    assert.match(x.select('#acg-preference-status').textContent,/disabled server-wide/);
});
test('failed preference read does not block series revocation or falsely show a saved opt-out',async t=>{
    const x=await fixture({failPreference:true});t.after(()=>x.dom.window.close());
    await x.open();
    assert.equal(x.select('#acg-show-warnings').indeterminate,true);
    assert.equal(x.select('#acg-show-warnings').disabled,true);
    x.select('[data-acg-series="a"]').click();
    await x.wait(()=>x.saved.length===1);
});
test('failed preference write reports uncertain state and allows refresh',async t=>{
    const x=await fixture({skipped:true,failPreferenceWrite:true});t.after(()=>x.dom.window.close());
    await x.open();
    const toggle=x.select('#acg-show-warnings');
    toggle.click();
    await x.wait(()=>x.select('#acg-preference-status').classList.contains('acg-error'));
    assert.equal(toggle.indeterminate,true);
    assert.equal(toggle.disabled,true);
    x.button('Refresh').click();
    await x.wait(()=>!toggle.indeterminate && !toggle.disabled);
    assert.equal(toggle.checked,false);
});
test('account switch prevents preference write in stale personal settings',async t=>{
    const x=await fixture({skipped:true});t.after(()=>x.dom.window.close());
    await x.open();
    x.switchUser();
    x.select('#acg-show-warnings').click();
    assert.equal(x.select('.acg-manager'),null);
    assert.equal(x.calls.filter(c=>c.method==='PUT').length,0);
});
