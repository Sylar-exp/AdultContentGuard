const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../web/adult-content-guard.js'),'utf8');
const id='123456781234123412341234567890ab';
const server='aaaa56781234123412341234567890ab';
async function fixture({notSeries=false,canSave=true,approved=false,failWrite=false}={}) {
    const dom=new JSDOM('<html><head></head><body><div id="itemDetailPage"><button class="btnMoreCommands">More</button></div></body></html>',
        {url:'https://jellyfin.test/web/index.html#/details?id='+id+'&serverId='+server,runScripts:'outside-only'});
    const w=dom.window, d=w.document, calls=[];
    let token='one';
    const client={getCurrentUserId:()=>token,accessToken:()=>token,serverInfo:()=>({Id:server}),getUrl:route=>'https://jellyfin.test/'+route};
    w.fetch=async(url,opts)=>{
        const method=opts.method||'GET';
        calls.push({url,method,token:opts.headers.Authorization});
        if (url.includes('Approval/Series')) return notSeries?{ok:false,status:404}:{ok:true,json:async()=>({seriesId:id,seriesName:'Test <series>',approved,canSave})};
        if(failWrite) return {ok:false,status:500};
        approved=method==='POST';
        return {ok:true,json:async()=>({seriesId:id,saved:approved})};
    };
    w.eval(script); const Plugin=await w.AdultContentGuardWebPlugin(); new Plugin({ServerConnections:{currentApiClient:()=>client}});
    const wait=async(fn)=>{for(let i=0;i<80;i++){const x=fn();if(x)return x;await new Promise(r=>setTimeout(r,10));} throw new Error('Timed out');};
    function makeSheet() {
        const sheet=d.createElement('div');sheet.className='actionSheet opened';sheet.innerHTML='<div class="actionSheetScroller"><button class="actionSheetMenuItem" data-id="edit">Edit</button></div>';d.body.append(sheet);
        sheet.addEventListener('click',e=>{if(e.target.closest('.actionSheetMenuItem')){sheet.remove();sheet.dispatchEvent(new w.Event('close'));}});
        return sheet;
    }
    const more=d.querySelector('.btnMoreCommands');
    async function open(){
        more.click();const sheet=makeSheet();
        const row=await wait(()=>sheet.querySelector('[data-acg-series-menu]'));row.click();
        return await wait(()=>d.querySelector('.acg-series-dialog'));
    }
    return {dom,w,d,calls,more,makeSheet,open,wait,switchUser(){token='two';}};
}
test('native series More action, explicit save and revoke; escape series name', async t=>{
    const x=await fixture();t.after(()=>x.dom.window.close());
    const dialog=await x.open();
    await x.wait(()=>dialog.querySelector('.acg-title').textContent==='Test <series>');
    assert.equal(dialog.querySelector('series'),null);
    await x.wait(()=>!dialog.querySelector('.acg-yes').hidden&&!dialog.querySelector('.acg-yes').disabled);
    dialog.querySelector('.acg-yes').click();
    await x.wait(()=>dialog.querySelector('.acg-danger')&&!dialog.querySelector('.acg-danger').disabled);
    dialog.querySelector('.acg-danger').click();
    await x.wait(()=>dialog.textContent.includes('Approval revoked'));
    assert.deepEqual(x.calls.filter(c=>c.method!=='GET').map(c=>c.method),['POST','DELETE']);
});
test('non-series details or unrelated action sheet never gets approval action',async t=>{
    const x=await fixture({notSeries:true});t.after(()=>x.dom.window.close());
    const before=x.makeSheet();
    x.more.click();const after=x.makeSheet();
    await new Promise(r=>setTimeout(r,100));
    assert.equal(before.querySelector('[data-acg-series-menu]'),null);
    assert.equal(after.querySelector('[data-acg-series-menu]'),null);
});
test('disabled remembered approval still offers revoke for a saved series',async t=>{
    const x=await fixture({approved:true,canSave:false});t.after(()=>x.dom.window.close());
    const dialog=await x.open();
    await x.wait(()=>dialog.querySelector('.acg-danger')&&!dialog.querySelector('.acg-danger').disabled);
    dialog.querySelector('.acg-danger').click();
    await x.wait(()=>dialog.textContent.includes('Approval revoked'));
    assert.equal(dialog.querySelector('.acg-yes').hidden,true);
});
test('account change prevents series write',async t=>{
    const x=await fixture();t.after(()=>x.dom.window.close());
    const dialog=await x.open();
    await x.wait(()=>dialog.querySelector('.acg-yes')&&!dialog.querySelector('.acg-yes').disabled);
    x.switchUser();dialog.querySelector('.acg-yes').click();
    assert.equal(x.d.querySelector('.acg-series-dialog'),null);
    assert.equal(x.calls.filter(c=>c.method!=='GET').length,0);
});
test('failed save requires refreshed state',async t=>{
    const x=await fixture({failWrite:true});t.after(()=>x.dom.window.close());
    const dialog=await x.open();
    await x.wait(()=>dialog.querySelector('.acg-yes')&&!dialog.querySelector('.acg-yes').disabled);
    dialog.querySelector('.acg-yes').click();
    await x.wait(()=>dialog.textContent.includes('Refresh to verify'));
    assert.equal(dialog.querySelector('.acg-yes').hidden,true);
});
test('series card action targets the card, not the currently displayed route', async t=>{
    const x=await fixture();t.after(()=>x.dom.window.close());
    const card=x.d.createElement('div'); card.dataset.type='Series';card.dataset.id=id;card.dataset.serverid=server;
    card.innerHTML='<button data-action="menu">More</button>';x.d.body.append(card);
    card.querySelector('button').click(); const sheet=x.makeSheet();
    const row=await x.wait(()=>sheet.querySelector('[data-acg-series-menu]'));
    assert.equal(sheet.querySelectorAll('.actionSheetMenuItem').length,2);
    assert.equal(sheet.querySelector('[data-id="edit"]').textContent,'Edit');
    assert.equal(x.calls[0].url.includes(id),true);
    row.click(); await x.wait(()=>x.d.querySelector('.acg-series-dialog'));
});
