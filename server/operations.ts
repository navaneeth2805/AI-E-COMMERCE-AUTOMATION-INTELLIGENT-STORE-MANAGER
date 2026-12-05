import {catalog} from './commerce.ts';
import {check,id,now,num,one,rows,run,str,tx,type Row} from './db.ts';

export const caseStates=['Needs attention','In progress','Resolved'];
export function cases(s:string) {
    return tx(()=>{
        const found=new Set<string>();
        function record(kind:string,source:string,title:string,evidence:string,count=1) {
            found.add(kind+'|'+source);
            const old=one('SELECT * FROM case_files WHERE store_id=? AND kind=? AND source=?',s,kind,source);
            if(!old) run('INSERT INTO case_files(id,store_id,kind,source,title,evidence,seen,opened,updated) VALUES(?,?,?,?,?,?,?,?,?)',id(),s,kind,source,title,evidence,count,now(),now());
            else if(!old.active || old.evidence!==evidence || old.seen!==count) {
                const state=!old.active || (kind==='Sync'&&old.seen!==count&&old.state==='Resolved')?'Needs attention':old.state;
                run('UPDATE case_files SET evidence=?,seen=?,active=1,state=?,updated=? WHERE id=?',evidence,count,state,now(),old.id);
            }
        }
        for(const o of rows("SELECT order_id,total,currency FROM orders WHERE store_id=? AND payment_status='PENDING'",s))
            record('Payment',o.order_id,'Payment awaiting verification',o.order_id+' · '+o.currency+' '+o.total);
        for(const p of rows("SELECT product_id,sku,name,stock_on_hand-reserved_stock available,safety_stock FROM products WHERE store_id=? AND status='active' AND stock_on_hand-reserved_stock<=safety_stock",s))
            record('Inventory',p.product_id,p.name+' needs stock',p.sku+' · '+p.available+' available · safety threshold '+p.safety_stock);
        for(const v of rows(`SELECT o.order_id,group_concat(i.sku || ' (' || i.quantity || ' ordered / ' || coalesce(p.stock_on_hand-p.reserved_stock,0) || ' available)') detail FROM orders o JOIN order_items i USING(store_id,order_id) LEFT JOIN products p ON p.store_id=i.store_id AND p.product_id=i.product_id WHERE o.store_id=? AND o.payment_status='PAID' AND lower(o.fulfillment_status) IN ('unfulfilled','processing','pending','on-hold') AND i.quantity>coalesce(p.stock_on_hand-p.reserved_stock,0) GROUP BY o.order_id`,s))
            record('Shortage',v.order_id,'Paid order has insufficient stock',v.detail);
        const failures=rows(`SELECT detail,ts,id FROM workflow_executions WHERE store_id=? AND workflow='Store synchronization' AND status='Failed' AND rowid>coalesce((SELECT max(rowid) FROM workflow_executions WHERE store_id=? AND workflow='Store synchronization' AND status='Completed'),0) ORDER BY rowid DESC`,s,s);
        if(failures.length)record('Sync','store-sync','Store sync failed',failures[0].detail+' · '+failures[0].ts,failures.length);
        for(const c of rows('SELECT id,kind,source FROM case_files WHERE store_id=? AND active=1',s))
            if(!found.has(c.kind+'|'+c.source))run("UPDATE case_files SET state='Resolved',active=0,updated=? WHERE id=?",now(),c.id);
        return rows('SELECT c.*,u.name owner FROM case_files c LEFT JOIN users u ON c.assignee=u.id WHERE c.store_id=? ORDER BY updated DESC',s);
    });
}
export function updateCase(s:Row,key:string,b:Row){
    check(caseStates.includes(b.state),'Unknown case state');
    if(b.assignee)check(one('SELECT 1 FROM organization_members WHERE org_id=? AND user_id=?',s.org_id,b.assignee),'Choose an organization member');
    check(run('UPDATE case_files SET state=?,assignee=?,updated=? WHERE store_id=? AND id=? AND (active=1 OR ?=\'Resolved\')',b.state,b.assignee||null,now(),s.store_id,key,b.state).changes,'Case unavailable',409);
}
export function drafts(s:string){
    return rows('SELECT * FROM purchase_drafts WHERE store_id=? ORDER BY created DESC',s).map(p=>({...p,lines:rows('SELECT * FROM purchase_lines WHERE draft=? ORDER BY sku',p.id)}));
}
export function addDraft(s:string,b:Row){
    return tx(()=>{
        const p=catalog(s).find(x=>x.product_id===b.product_id);check(p,'Product not found',404);
        const supplier=str(b.supplier||p.supplier,'supplier'),qty=num(b.quantity,'quantity',true);check(qty>0,'Quantity must be positive');
        const cost=b.unit_cost==null||b.unit_cost===''?p.cost:num(b.unit_cost,'cost');
        const draft=one("SELECT id FROM purchase_drafts WHERE store_id=? AND supplier=? AND state='Draft'",s,supplier)?.id||id();
        run('INSERT OR IGNORE INTO purchase_drafts(id,store_id,supplier,created) VALUES(?,?,?,?)',draft,s,supplier,now());
        run(`INSERT INTO purchase_lines VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(draft,product_id) DO UPDATE SET quantity=excluded.quantity,unit_cost=excluded.unit_cost,available=excluded.available,units_30d=excluded.units_30d,lead_days=excluded.lead_days,suggested=excluded.suggested`,draft,p.product_id,p.sku,qty,cost,p.available,p.units_30d,p.lead_time_days,p.reorder);
        return draft;
    });
}
export function approveDraft(s:string,key:string,u:string){
    check(!one('SELECT 1 FROM purchase_lines l JOIN purchase_drafts d ON d.id=l.draft WHERE d.store_id=? AND d.id=? AND l.unit_cost IS NULL',s,key),'Enter all supplier unit costs before approval');
    check(run("UPDATE purchase_drafts SET state='Approved',approved_by=?,approved_at=? WHERE store_id=? AND id=? AND state='Draft'",u,now(),s,key).changes,'Draft unavailable',409);
}
export function editDraftLine(s:string,key:string,b:Row){
    const quantity=num(b.quantity,'quantity',true);check(quantity>0,'Quantity must be positive');
    const cost=b.unit_cost==null||b.unit_cost===''?null:num(b.unit_cost,'unit cost');
    check(run("UPDATE purchase_lines SET quantity=?,unit_cost=? WHERE product_id=? AND draft=? AND EXISTS(SELECT 1 FROM purchase_drafts WHERE id=? AND store_id=? AND state='Draft')",quantity,cost,b.product_id,key,key,s).changes,'This line is no longer editable',409);
}
export function profit(s:string,start:string,end:string){
    const lines=rows(`SELECT o.order_id,i.sku,i.quantity,i.price,c.unit_cost FROM orders o JOIN order_items i USING(store_id,order_id) LEFT JOIN sale_costs c USING(store_id,order_id,sku) WHERE o.store_id=? AND o.payment_status='PAID' AND substr(o.order_date,1,10) BETWEEN ? AND ? ORDER BY o.order_date DESC,i.sku`,s,start,end);
    function group(field:'sku'|'order_id'){
        const result=new Map<string,Row>();
        for(const l of lines){const key=l[field],v=result.get(key)||{name:key,revenue:0,cost:0,knownProfit:0,missing:0,units:0};
            const revenue=Math.round(l.price*100)*l.quantity;v.units+=l.quantity;v.revenue+=revenue;
            if(l.unit_cost==null)v.missing+=l.quantity;else{const cost=Math.round(l.unit_cost*100)*l.quantity;v.cost+=cost;v.knownProfit+=revenue-cost}
            result.set(key,v);
        }
        return [...result.values()].map(v=>({...v,revenue:v.revenue/100,cost:v.cost/100,knownProfit:v.knownProfit/100,profit:v.missing?null:v.knownProfit/100}));
    }
    return {products:group('sku'),orders:group('order_id')};
}
export function openReturn(s:string,b:Row){
    return tx(()=>{
        const requestId=b.request_id?str(b.request_id,'request ID',100):null;
        if(requestId){
            const previous=one('SELECT * FROM returns WHERE store_id=? AND request_id=?',s,requestId);
            if(previous){
                check(previous.order_id===b.order_id && previous.sku===b.sku && previous.quantity===Number(b.quantity) && previous.reason===String(b.reason).trim() && previous.outcome===b.outcome && (previous.replacement||null)===(b.outcome==='Exchange'?b.replacement:null),'Request ID already used for another return',409);
                return;
            }
        }
        const line=one("SELECT i.*,o.customer_id FROM order_items i JOIN orders o USING(store_id,order_id) WHERE store_id=? AND order_id=? AND sku=? AND payment_status='PAID'",s,b.order_id,b.sku);
        check(line,'Choose a line from a paid order');const qty=num(b.quantity,'return quantity',true);
        const used=one("SELECT coalesce(sum(quantity),0) n FROM returns WHERE store_id=? AND order_id=? AND sku=? AND status<>'REJECTED'",s,b.order_id,b.sku)!.n;
        check(qty>0&&qty<=line.quantity-used,'Quantity exceeds remaining returnable units');
        check(['Refund','Exchange'].includes(b.outcome),'Select refund or exchange');
        if(b.outcome==='Exchange')check(one("SELECT 1 FROM products WHERE store_id=? AND product_id=? AND status='active'",s,b.replacement),'Select a replacement product');
        run('INSERT INTO returns(store_id,order_id,customer_id,reason,sku,quantity,outcome,replacement,request_id) VALUES(?,?,?,?,?,?,?,?,?)',s,b.order_id,line.customer_id,str(b.reason,'return reason'),b.sku,qty,b.outcome,b.outcome==='Exchange'?b.replacement:null,requestId);
    });
}
export function processReturn(s:string,key:string,b:Row,actor:string){
    return tx(()=>{
        const r=one('SELECT * FROM returns WHERE store_id=? AND return_id=?',s,key);check(r,'Return not found',404);
        if(b.action==='confirm'){
            check(r.status==='REFUND_PENDING'&&one("SELECT 1 FROM orders WHERE store_id=? AND order_id=? AND payment_status='REFUNDED'",s,r.order_id),'Awaiting confirmed refund on the synchronized order',409);
            run("UPDATE returns SET status='REFUNDED',provider_ref=? WHERE return_id=?",r.order_id,r.return_id);return;
        }
        check(r.status==='NEW','Return already reviewed',409);
        if(b.action==='reject'){run("UPDATE returns SET status='REJECTED',approved_by=? WHERE return_id=?",actor,r.return_id);return}
        check(b.action==='inspect'&&['Sellable','Damaged'].includes(b.condition),'Select an inspection result');
        const p=one('SELECT product_id FROM order_items WHERE store_id=? AND order_id=? AND sku=?',s,r.order_id,r.sku);check(p,'Order line unavailable');
        const movement=(pid:string,delta:number,reason:string)=>{
            check(run('UPDATE products SET stock_on_hand=stock_on_hand+? WHERE store_id=? AND product_id=? AND stock_on_hand+?>=reserved_stock',delta,s,pid,delta).changes,'Insufficient available replacement stock or missing product',409);
            run('INSERT INTO inventory_events(store_id,product_id,event_type,quantity_change,ref) VALUES(?,?,?,?,?)',s,pid,reason,delta,'Return '+r.return_id);
        };
        movement(p.product_id,b.condition==='Sellable'?r.quantity:0,'Return inspection: '+b.condition);
        if(r.outcome==='Exchange')movement(r.replacement,-r.quantity,'Exchange issued');
        run('UPDATE returns SET status=?,condition=?,approved_by=? WHERE return_id=?',r.outcome==='Exchange'?'CLOSED':'REFUND_PENDING',b.condition,actor,r.return_id);
    });
}
