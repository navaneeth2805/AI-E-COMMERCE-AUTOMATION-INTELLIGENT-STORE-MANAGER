import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
process.env.RELAY_TEST='1';
process.env.LOCAL_MAIL_PREVIEW='true';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'relay-storeops-'));
const {db,one,rows,run,id,now}=await import('../server/db.ts');
const {register}=await import('../server/auth.ts');
const {product,customer,manualOrder}=await import('../server/commerce.ts');
const {applySnapshot}=await import('../server/connectors.ts');
const {cases,updateCase,addDraft,approveDraft,profit,openReturn,processReturn}=await import('../server/operations.ts');
const {createRule,previewRule,switchRule}=await import('../server/rules.ts');
const {recordCart,cartQueue,setRecovery,deliverReminders}=await import('../server/recovery.ts');
const {operationRequest}=await import('../server/operationRoutes.ts');
after(()=>{db.close();rmSync(process.env.DATA_DIR!,{recursive:true,force:true})});
function workspace(){
    const a=register({name:'Test manager',organization:'Commerce',email:id()+'@example.test',password:'example-password-24'});
    return {sid:a.store,user:a.uid,store:one('SELECT * FROM stores WHERE store_id=?',a.store)!};
}
function item(s:string,stock=4,cost:number|null=12){return product(s,{sku:'BR-1',name:'Book',supplier:'Acme',stock_on_hand:stock,price:25,cost})}
function paid(s:ReturnType<typeof workspace>,pid:string,q:number){const k=manualOrder(s.store,{items:[{product_id:pid,quantity:q}]});run("UPDATE orders SET payment_status='PAID' WHERE store_id=? AND order_id=?",s.sid,k);return k}
test('exception queue groups retries, assigns ownership and resolves on recovery',()=>{
    const w=workspace(),pid=item(w.sid,0),k=manualOrder(w.store,{items:[{product_id:pid,quantity:2}]});
    for(let i=0;i<5;i++)run('INSERT INTO workflow_executions VALUES(?,?,?,?,?,?)',id(),w.sid,'Store synchronization','Failed','Rate limited',now());
    const out=cases(w.sid),c=out.find(x=>x.kind==='Sync')!;assert.equal(c.seen,5);assert.equal(out.filter(x=>x.kind==='Sync').length,1);
    assert.ok(out.some(x=>x.source===k&&x.kind==='Payment'));assert.ok(out.some(x=>x.kind==='Inventory'));
    updateCase(w.store,c.id,{state:'In progress',assignee:w.user});assert.equal(cases(w.sid).find(x=>x.id===c.id)?.assignee,w.user);
    assert.throws(()=>updateCase(w.store,c.id,{state:'Resolved',assignee:workspace().user}));
    run('INSERT INTO workflow_executions VALUES(?,?,?,?,?,?)',id(),w.sid,'Store synchronization','Completed','Done',now());
    run("UPDATE orders SET payment_status='PAID' WHERE order_id=?",k);const fresh=cases(w.sid);
    assert.equal(fresh.find(x=>x.id===c.id)?.state,'Resolved');assert.ok(fresh.some(x=>x.kind==='Shortage'&&x.source===k));
});
test('supplier draft edits are idempotent and approval freezes quantities and costs',()=>{
    const w=workspace(),pid=item(w.sid,1,null);
    const d=addDraft(w.sid,{product_id:pid,supplier:'Acme',quantity:3});assert.throws(()=>approveDraft(w.sid,d,w.user));
    assert.equal(addDraft(w.sid,{product_id:pid,quantity:5,unit_cost:9}),d);assert.equal(one('SELECT count(*) n FROM purchase_lines WHERE draft=?',d)!.n,1);
    approveDraft(w.sid,d,w.user);assert.equal(one('SELECT state FROM purchase_drafts WHERE id=?',d)!.state,'Approved');
    assert.throws(()=>approveDraft(w.sid,d,w.user));const d2=addDraft(w.sid,{product_id:pid,quantity:7});assert.notEqual(d2,d);
    assert.equal(one('SELECT quantity FROM purchase_lines WHERE draft=?',d)!.quantity,5);
});
test('profit preserves sale cost and distinguishes unknown history from zero cost',()=>{
    const w=workspace(),pid=item(w.sid);paid(w,pid,2);product(w.sid,{name:'Book',sku:'BR-1',stock_on_hand:5,cost:20,price:25},pid);
    const d=new Date().toISOString().slice(0,10);
    assert.equal(profit(w.sid,d,d).products[0].profit,26);
    const snapshot={products:[{id:'u',sku:'NEW',name:'Imported',stock_on_hand:3,cost:10,price:22}],customers:[],orders:[{id:'old',date:'2020-01-01T00:00:00Z',currency:'USD',total:22,payment_status:'PAID',items:[{sku:'NEW',product_id:'u',quantity:1,price:22}]}]};
    applySnapshot(w.store,snapshot);assert.equal(profit(w.sid,'2020-01-01','2020-01-01').orders[0].profit,null);
    const confirmed={...snapshot.orders[0],items:[{...snapshot.orders[0].items[0],unit_cost:0}]};
    applySnapshot(w.store,{...snapshot,orders:[confirmed]});assert.equal(profit(w.sid,'2020-01-01','2020-01-01').orders[0].profit,22);
    applySnapshot(w.store,snapshot);assert.equal(profit(w.sid,'2020-01-01','2020-01-01').orders[0].profit,22);
});
test('returns enforce quantity limits, atomic exchange and verified refund status',()=>{
    const w=workspace(),pid=item(w.sid,8),k=paid(w,pid,4),replacement=product(w.sid,{name:'Replacement',sku:'R',price:24,stock_on_hand:0});
    const b={order_id:k,sku:'BR-1',reason:'Damaged',quantity:2,outcome:'Exchange',replacement};
    openReturn(w.sid,{...b,request_id:'case-1'});openReturn(w.sid,{...b,request_id:'case-1'});assert.equal(one('SELECT count(*) n FROM returns WHERE store_id=?',w.sid)!.n,1);assert.throws(()=>openReturn(w.sid,{...b,quantity:3}));
    const rid=String(one('SELECT return_id FROM returns WHERE store_id=?',w.sid)!.return_id);
    assert.throws(()=>processReturn(w.sid,rid,{action:'inspect',condition:'Sellable'},w.user));assert.equal(one('SELECT stock_on_hand FROM products WHERE product_id=?',pid)!.stock_on_hand,8);
    run('UPDATE products SET stock_on_hand=5 WHERE product_id=?',replacement);
    processReturn(w.sid,rid,{action:'inspect',condition:'Damaged'},w.user);assert.equal(one('SELECT stock_on_hand FROM products WHERE product_id=?',replacement)!.stock_on_hand,3);
    assert.equal(one('SELECT stock_on_hand FROM products WHERE product_id=?',pid)!.stock_on_hand,8);assert.throws(()=>processReturn(w.sid,rid,{action:'inspect',condition:'Sellable'},w.user));
    openReturn(w.sid,{...b,outcome:'Refund'});const refund=String(one("SELECT return_id FROM returns WHERE store_id=? AND outcome='Refund'",w.sid)!.return_id);
    processReturn(w.sid,refund,{action:'inspect',condition:'Sellable'},w.user);assert.equal(one('SELECT stock_on_hand FROM products WHERE product_id=?',pid)!.stock_on_hand,10);
    assert.throws(()=>processReturn(w.sid,refund,{action:'confirm'},w.user));run("UPDATE orders SET payment_status='REFUNDED' WHERE order_id=?",k);
    processReturn(w.sid,refund,{action:'confirm'},w.user);assert.equal(one('SELECT status FROM returns WHERE return_id=?',refund)!.status,'REFUNDED');
});
test('rule previews have no side effects; each threshold crossing generates one role alert',()=>{
    const w=workspace(),pid=item(w.sid,2),b={name:'Books running low',threshold:5,audience:'Manager'};
    assert.equal(previewRule(w.sid,b).length,1);const rid=createRule(w.sid,b);
    const count=()=>one('SELECT count(*) n FROM alerts WHERE store_id=? AND audience=?',w.sid,'Manager')!.n;
    assert.equal(count(),0);switchRule(w.sid,rid,true);switchRule(w.sid,rid,true);assert.equal(count(),1);
    const set=(n:number)=>run('UPDATE products SET stock_on_hand=? WHERE product_id=?',n,pid);
    set(1);assert.equal(count(),1);set(5);set(4);assert.equal(count(),2);switchRule(w.sid,rid,false);set(7);set(2);assert.equal(count(),2);
});
test('recovery respects consent, suppression, purchase, delay and duplicate claims',async()=>{
    const w=workspace(),sid=w.sid;const make=(label:string,consent=true)=>customer(sid,{name:label,email:label+'@example.test',marketing_consent:consent});
    const ready=make('ready'),off=make('off',false),blocked=make('blocked'),buyer=make('buyer');
    run('UPDATE customers SET suppressed=1 WHERE customer_id=?',blocked);
    const old=new Date(Date.now()-72*3600000).toISOString();
    for(const [cid,customer_id] of [['a',ready],['b',off],['c',blocked],['d',buyer]])recordCart(sid,{cart_id:cid,customer_id,abandoned_at:old,total:18,recovery_url:'https://merchant.example/cart'});
    const pid=item(sid);manualOrder(w.store,{customer_id:buyer,items:[{quantity:1,product_id:pid}]});
    setRecovery(sid,{enabled:true,delay_hours:24});
    recordCart(sid,{cart_id:'new',customer_id:ready,total:1,recovery_url:'https://merchant.example/cart'});
    const state=(key:string)=>cartQueue(sid).find(r=>r.cart_id===key)!.status;
    assert.equal(state('d'),'Recovered');assert.equal(state('b'),'Suppressed');assert.equal(state('c'),'Suppressed');assert.equal(state('new'),'Waiting');
    const sent:string[]=[];const sender=async(mail:string)=>{sent.push(mail)};
    await Promise.all([deliverReminders(sid,sender),deliverReminders(sid,sender)]);assert.deepEqual(sent,['ready@example.test']);assert.equal(state('a'),'Sent');
    recordCart(sid,{cart_id:'z',recovered:true});recordCart(sid,{cart_id:'z',customer_id:ready,total:1,recovery_url:'https://merchant.example/cart'});assert.equal(state('z'),'Recovered');
});
test('operations reject viewers and cross-store record mutations',async()=>{
    const w=workspace(),other=workspace();const pid=item(w.sid);const d=addDraft(w.sid,{product_id:pid,quantity:1});
    await assert.rejects(operationRequest(w.store,{id:w.user,role:'Viewer'},'purchase-orders',d,'POST',{},'',''),/role/);
    await assert.rejects(operationRequest(other.store,{id:other.user,role:'Owner'},'purchase-orders',d,'POST',{},'',''),/unavailable/);
    assert.equal(one('SELECT state FROM purchase_drafts WHERE id=?',d)!.state,'Draft');
});
