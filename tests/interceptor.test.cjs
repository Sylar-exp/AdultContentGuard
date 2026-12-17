// Run npm install --no-save jsdom and node --test tests/interceptor.test.cjs.
// These tests mock Jellyfin's documented/source-verified client interfaces; not a real server/device.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../web/adult-content-guard.js'), 'utf8');

async function setup({ flagged = true, canRemember = true, checkError = false, saveError = false, canSkipAll = false, preferenceError = false } = {}) {
    const dom = new JSDOM('<!doctype html><html><head></head><body><button id="play">Play</button></body></html>', {
        url: 'https://jf.example.test/base/web/index.html', runScripts: 'outside-only'
    });
    const w = dom.window;
    const saved = [];
    let skip = false, token = "test-token";
    const toasts = [];
    const calls = [];
    const client = { accessToken: ()=>token, getUrl: route=>'https://jf.example.test/base/'+route };
    w.AbortController = AbortController;
    w.fetch = async (url, options) => {
        calls.push({ url, options });
        if (url.includes('Check?')) {
            if (checkError) return { ok: false, status: 503 };
            return { ok: true, json: async ()=>({
                requiresConfirmation: flagged && !skip && !saved.includes('s'), canRememberSeries: canRemember,
                canSkipAllWarnings: canSkipAll,
                itemName:'Test episode', seriesId:canRemember?'s':null, matchedReasons:['Series tag: adult'],
                warningText:'Continue?'
            }) };
        }
        if (options.method === 'PUT' && url.endsWith('/Preference')) {
            if (preferenceError) return {ok:false,status:503};
            skip = JSON.parse(options.body).skipAllWarnings;
            return {ok:true,json:async()=>({skipAllWarnings:skip,canSkipAllWarnings:canSkipAll,
                guardEnabled:true,effectiveGuardEnabled:!skip})};
        }
        if (options.method === 'POST') {
            if (saveError) return { ok:false, status:500 };
            saved.push(JSON.parse(options.body).seriesId);
        }
        if (options.method === 'DELETE') saved.splice(0);
        return { ok:true, json: async ()=> saved };
    };
    w.eval(script);
    const Plugin = await w.AdultContentGuardWebPlugin();
    const plugin = new Plugin({ServerConnections:{getApiClient:()=>client,currentApiClient:()=>client},loading:{hide(){}},toast(value){toasts.push(value)}});
    const options={item:{Id:'item',ServerId:'server',MediaType:'Video',SeriesName:'Test series'},mediaType:'Video'};
    const waitDialog=async()=>{
        for(let i=0;i<30;i++){
            const dialog=w.document.querySelector('.acg-dialog');
            if(dialog) return dialog;
            await new Promise(r=>setTimeout(r,5));
        }
        throw new Error('No dialog appeared');
    };
    return {dom,w,plugin,options,waitDialog,saved,calls,toasts, get skip(){return skip;}, switchUser(){token="other-token";}};
}

test('registered factory has native hook; No rejects playback and never saves',async()=>{
    const x=await setup();
    assert.equal(x.plugin.type,'preplayintercept');
    assert.equal(x.w.AdultContentGuard.registered,true);
    const promise=x.plugin.intercept(x.options);
    const rejected=assert.rejects(promise,/declined/);
    const dialog=await x.waitDialog();
    dialog.querySelector('input').checked=true;
    dialog.querySelector('button').click();
    await rejected;
    assert.equal(x.saved.length,0);
    x.dom.window.close();
});

test('Yes without checkbox plays once and prompts again',async()=>{
    const x=await setup();
    for(let i=0;i<2;i++){
        const promise=x.plugin.intercept(x.options);
        (await x.waitDialog()).querySelector('.acg-yes').click();
        await promise;
    }
    assert.equal(x.saved.length,0);
    x.dom.window.close();
});

test('Yes with checkbox saves server series ID, skips next check, can revoke',async()=>{
    const x=await setup();
    const p=x.plugin.intercept(x.options);
    const dialog=await x.waitDialog();
    dialog.querySelector('input').checked=true;
    dialog.querySelector('.acg-yes').click();
    await p;
    assert.deepEqual(x.saved,['s']);
    assert.equal(x.calls[0].options.headers.Authorization,'MediaBrowser Token="test-token"');
    await x.plugin.intercept(x.options);
    assert.equal(x.w.document.querySelector('.acg-dialog'),null);
    await x.w.AdultContentGuard.revoke('s');
    assert.equal(x.saved.length,0);
    const p2=x.plugin.intercept(x.options);
    (await x.waitDialog()).querySelector('.acg-yes').click();
    await p2;
    x.dom.window.close();
});

test('ordinary video and nonvideo are not prompted',async()=>{
    const x=await setup({flagged:false});
    await x.plugin.intercept(x.options);
    const n=x.calls.length;
    await x.plugin.intercept({...x.options,mediaType:'Audio'});
    assert.equal(x.calls.length,n);
    assert.equal(x.w.document.querySelector('.acg-dialog'),null);
    x.dom.window.close();
});

test('movie without series has no checkbox when account-wide opt-out is disabled',async()=>{
    const x=await setup({canRemember:false});
    const p=x.plugin.intercept(x.options);
    const dialog=await x.waitDialog();
    assert.equal(dialog.querySelector('input'),null);
    dialog.querySelector('.acg-yes').click();
    await p;
    x.dom.window.close();
});

test('API check failure deliberately allows playback',async()=>{
    const x=await setup({checkError:true});
    await x.plugin.intercept(x.options);
    assert.equal(x.w.document.querySelector('.acg-dialog'),null);
    x.dom.window.close();
});

test('failed save does not cancel approved playback',async()=>{
    const x=await setup({saveError:true});
    const p=x.plugin.intercept(x.options);
    const dialog=await x.waitDialog();
    dialog.querySelector('input').checked=true;
    dialog.querySelector('.acg-yes').click();
    await p;
    assert.equal(x.saved.length,0);
    x.dom.window.close();
});

test('account-wide opt-out is explicit, unchecked and skips next movie or series', async t=>{
    const x=await setup({canSkipAll:true});t.after(()=>x.dom.window.close());
    const p=x.plugin.intercept(x.options);
    const d=await x.waitDialog();
    const global=d.querySelector('#acg-skip-all-warnings');
    assert.equal(global.checked,false);
    d.querySelector('#acg-remember-series').click();
    global.click();
    assert.equal(d.querySelector('#acg-remember-series').checked,false);
    d.querySelector('.acg-yes').click();
    await p;
    assert.equal(x.skip,true);
    assert.deepEqual(x.saved,[]);
    assert.equal(x.calls.filter(c=>c.options.method==='PUT').length,1);
    assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
    await x.plugin.intercept({...x.options,item:{...x.options.item,Id:'other-title'}});
    assert.equal(x.w.document.querySelector('.acg-dialog'),null);
});
test('No with global checkbox selected never persists the opt-out',async t=>{
    const x=await setup({canSkipAll:true});t.after(()=>x.dom.window.close());
    const p=x.plugin.intercept(x.options);
    const rejected=assert.rejects(p,/declined/);
    const d=await x.waitDialog();
    d.querySelector('#acg-skip-all-warnings').click();
    d.querySelector('button').click();
    await rejected;
    assert.equal(x.skip,false);
    assert.equal(x.calls.filter(c=>c.options.method==='PUT').length,0);
});
test('movies offer account-wide choice without offering series approval',async t=>{
    const x=await setup({canRemember:false,canSkipAll:true});t.after(()=>x.dom.window.close());
    const p=x.plugin.intercept(x.options);
    const d=await x.waitDialog();
    assert.equal(d.querySelector('#acg-remember-series'),null);
    assert.ok(d.querySelector('#acg-skip-all-warnings'));
    d.querySelector('#acg-skip-all-warnings').click();
    d.querySelector('.acg-yes').click();
    await p;
    assert.equal(x.skip,true);
});
test('series selection clears account-wide selection and remembers only series',async t=>{
    const x=await setup({canSkipAll:true});t.after(()=>x.dom.window.close());
    const p=x.plugin.intercept(x.options);
    const d=await x.waitDialog();
    d.querySelector('#acg-skip-all-warnings').click();
    d.querySelector('#acg-remember-series').click();
    assert.equal(d.querySelector('#acg-skip-all-warnings').checked,false);
    d.querySelector('.acg-yes').click();
    await p;
    assert.equal(x.skip,false);
    assert.deepEqual(x.saved,['s']);
});
test('account opt-out failure allows the approved attempt, reports failure, prompts next time',async t=>{
    const x=await setup({canSkipAll:true,preferenceError:true});t.after(()=>x.dom.window.close());
    const p=x.plugin.intercept(x.options);
    const d=await x.waitDialog();
    d.querySelector('#acg-skip-all-warnings').click();
    d.querySelector('.acg-yes').click(); await p;
    assert.equal(x.skip,false);
    assert.match(x.toasts[0],/Could not save the account-wide/);
    const next=x.plugin.intercept(x.options);
    (await x.waitDialog()).querySelector('.acg-yes').click(); await next;
});
test('account switch during warning prevents saving a global opt-out',async t=>{
    const x=await setup({canSkipAll:true});t.after(()=>x.dom.window.close());
    const p=x.plugin.intercept(x.options);
    const rejected=assert.rejects(p,/account changed/);
    const d=await x.waitDialog();
    d.querySelector('#acg-skip-all-warnings').click();
    x.switchUser();
    d.querySelector('.acg-yes').click();
    await rejected;
    assert.equal(x.calls.filter(c=>c.options.method==='PUT').length,0);
});
