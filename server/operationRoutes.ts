import {check,one,rows,run,now,HttpError,type Row} from './db.ts';
import {permission} from './auth.ts';
import {catalog,orderDetail} from './commerce.ts';
import {sync} from './connectors.ts';
import {cases,updateCase,drafts,addDraft,approveDraft,editDraftLine,profit,openReturn,processReturn} from './operations.ts';
import {createRule,previewRule,switchRule} from './rules.ts';
import {cartQueue,settings,setRecovery,deliverReminders,recordCart} from './recovery.ts';
import {mailEnabled} from './accounts.ts';

export const operationPages=['exceptions','purchase-orders','profit','returns','rules','recovery'];
export async function operationRequest(store:Row,user:Row,page:string,key:string,method:string,b:Row,start:string,end:string){
    const s=store.store_id;
    if(method==='GET'){
        switch(page){
            case 'exceptions': {
                if(key){
                    const c=one('SELECT * FROM case_files WHERE store_id=? AND id=?',s,key);check(c,'Case not found',404);
                    if(c.kind==='Payment'||c.kind==='Shortage')return orderDetail(s,c.source);
                    if(c.kind==='Inventory')return one('SELECT sku,name,stock_on_hand,reserved_stock,safety_stock FROM products WHERE store_id=? AND product_id=?',s,c.source)||{};
                    return {executions:rows("SELECT ts,status,detail FROM workflow_executions WHERE store_id=? AND workflow='Store synchronization' ORDER BY rowid DESC LIMIT 10",s)};
                }
                return {records:cases(s),members:rows('SELECT u.id,u.name FROM users u JOIN organization_members m ON m.user_id=u.id WHERE m.org_id=?',store.org_id),canRetry:!user.demo&&!!one("SELECT 1 FROM store_connections WHERE store_id=? AND provider<>'n8n'",s)};
            }
            case 'purchase-orders':return {records:drafts(s),products:catalog(s)};
            case 'profit':return profit(s,start,end);
            case 'returns':return {records:rows('SELECT * FROM returns WHERE store_id=? ORDER BY return_id DESC',s),lines:rows(`SELECT i.order_id,i.sku,i.quantity-coalesce((SELECT sum(r.quantity) FROM returns r WHERE r.store_id=i.store_id AND r.order_id=i.order_id AND r.sku=i.sku AND r.status<>'REJECTED'),0) remaining FROM order_items i JOIN orders o USING(store_id,order_id) WHERE i.store_id=? AND o.payment_status='PAID' ORDER BY o.order_date DESC`,s).filter(x=>x.remaining>0),products:catalog(s)};
            case 'rules':return {records:rows('SELECT * FROM stock_rules WHERE store_id=? ORDER BY rowid DESC',s)};
            case 'recovery':return {records:cartQueue(s),settings:settings(s),delivery:user.demo?'Demo preview':process.env.SMTP_HOST?'SMTP':mailEnabled()?'Local mail preview':'Email unconfigured',customers:rows('SELECT customer_id,name FROM customers WHERE store_id=?',s)};
        }
    }
    check(method==='POST','Unsupported method',405);
    permission(user,page==='exceptions'||page==='returns'?['Staff','Manager','Administrator','Owner']:['Manager','Administrator','Owner']);
    let result:unknown={ok:true};
    if(page==='exceptions'&&key){
        if(b.action==='retry'){
            permission(user,['Administrator','Owner']);check(!user.demo,'Open a live store');
            check(one("SELECT 1 FROM case_files WHERE id=? AND store_id=? AND kind='Sync' AND active=1",key,s),'No active sync issue',409);
            result={message:await sync(store)};
        }else updateCase(store,key,b);
    }else if(page==='purchase-orders'){
        if(key && b.action==='edit-line')editDraftLine(s,key,b);
        else if(key)approveDraft(s,key,user.id);else result={id:addDraft(s,b)};
    }else if(page==='returns'){
        if(key){permission(user,['Manager','Administrator','Owner']);processReturn(s,key,b,user.id)}else openReturn(s,b);
    }else if(page==='rules'){
        if(key==='preview')return {matches:previewRule(s,b)};
        if(key)switchRule(s,key,b.enabled);else result={id:createRule(s,b)};
    }else if(page==='recovery'){
        if(key==='settings')setRecovery(s,b);
        else if(key==='run')result=await deliverReminders(s);
        else if(!key)recordCart(s,b);
        else throw new HttpError(404,'Unknown cart action');
    }else throw new HttpError(404,'Unknown operation');
    run('INSERT INTO audit_logs(org_id,user_id,action,entity) VALUES(?,?,?,?)',store.org_id,user.id,page+' '+(b.action||key||'create'),s);
    return result;
}
