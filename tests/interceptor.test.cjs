// Run npm install --no-save jsdom and node --test tests/interceptor.test.cjs.
// These tests mock Jellyfin's documented/source-verified client interfaces; not a real server/device.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../web/adult-content-guard.js'), 'utf8');

async function setup({ flagged = true, canRemember = true, checkError = false, saveError = false } = {}) {
    const dom = new JSDOM('<!doctype html><html><head></head><body><button id="play">Play</button></body></html>', {
        url: 'https://jf.example.test/base/web/index.html', runScripts: 'outside-only'
    });
    const w = dom.window;
    const saved = [];
    const calls = [];
    const client = { accessToken: ()=>'test-token', getUrl: route=>'https://jf.example.test/base/'+route };
    w.AbortController = AbortController;
    w.fetch = async (url, options) => {
        calls.push({ url, options });
        if (url.includes('Check?')) {
            if (checkError) return { ok: false, status: 503 };
            return { ok: true, json: async ()=>({
                requiresConfirmation: flagged && !saved.includes('s'), canRememberSeries: canRemember,
                itemName:'Test episode', seriesId:canRemember?'s':null, matchedReasons:['Series tag: adult'],
                warningText:'Continue?'
            }) };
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
    const plugin = new Plugin({ServerConnections:{getApiClient:()=>client,currentApiClient:()=>client},loading:{hide(){}},toast(){}});
    const options={item:{Id:'item',ServerId:'server',MediaType:'Video',SeriesName:'Test series'},mediaType:'Video'};
    const waitDialog=async()=>{
        for(let i=0;i<30;i++){
            const dialog=w.document.querySelector('.acg-dialog');
            if(dialog) return dialog;
            await new Promise(r=>setTimeout(r,5));
        }
        throw new Error('No dialog appeared');
    };
    return {dom,w,plugin,options,waitDialog,saved,calls};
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

test('movie without series has no checkbox',async()=>{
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
