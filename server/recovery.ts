import {check,HttpError,now,num,one,rows,run,str,tx,type Row} from './db.ts';
import {sendMail,mailEnabled} from './accounts.ts';

export function recordCart(s:string,b:Row){
    const cid=str(b.cart_id,'cart ID',220);
    const existing=one('SELECT * FROM carts WHERE store_id=? AND cart_id=?',s,cid);
    if(b.recovered===true){
        run("INSERT INTO carts(store_id,cart_id,recovery_status) VALUES(?,?,'Recovered') ON CONFLICT(store_id,cart_id) DO UPDATE SET recovery_status='Recovered'",s,cid);
        return;
    }
    if(existing?.recovery_status==='Recovered')return;
    check(one('SELECT 1 FROM customers WHERE store_id=? AND customer_id=?',s,b.customer_id),'Choose a store customer');
    let url:URL;try{url=new URL(b.recovery_url)}catch{throw new HttpError(400,'Invalid recovery URL')}
    check(url.protocol==='https:'&&!url.username&&!url.password,'Use an HTTPS checkout URL');
    const at=b.abandoned_at||now();
    check(typeof at==='string'&&Number.isFinite(Date.parse(at)),'Invalid abandonment time');
    if(existing)check(existing.customer_id===b.customer_id,'Cart belongs to a different customer');
    run(`INSERT INTO carts(store_id,cart_id,customer_id,total,abandoned_at,recovery_url,recovery_status) VALUES(?,?,?,?,?,?,'Abandoned')
    ON CONFLICT(store_id,cart_id) DO UPDATE SET recovery_url=excluded.recovery_url,total=excluded.total`,s,cid,b.customer_id,num(b.total,'cart total'),new Date(at).toISOString(),url.href);
}
export function settings(s:string){return one('SELECT enabled,delay_hours FROM recovery_settings WHERE store_id=?',s)||{enabled:0,delay_hours:24}}
export function setRecovery(s:string,b:Row){
    const hours=num(b.delay_hours,'delay hours',true);check(hours>=1&&hours<=720,'Choose 1–720 hours');
    check(typeof b.enabled==='boolean','Choose a recovery state');
    run('INSERT INTO recovery_settings VALUES(?,?,?) ON CONFLICT(store_id) DO UPDATE SET enabled=excluded.enabled,delay_hours=excluded.delay_hours',s,+b.enabled,hours);
}
export function cartQueue(s:string,cartId:string|null=null){
    const config=settings(s);
    return rows(`SELECT k.*,c.name customer,c.email,c.marketing_consent,c.suppressed,EXISTS(SELECT 1 FROM orders o WHERE o.store_id=k.store_id AND o.customer_id=k.customer_id AND julianday(o.order_date)>=julianday(k.abandoned_at) AND o.payment_status IN ('PAID','PENDING','REFUNDED') AND coalesce(o.lifecycle_state,'')<>'CANCELLED') purchased
    FROM carts k LEFT JOIN customers c ON c.store_id=k.store_id AND c.customer_id=k.customer_id WHERE k.store_id=? AND (? IS NULL OR k.cart_id=?) ORDER BY k.abandoned_at DESC`,s,cartId,cartId).map(r=>{
        const status=r.recovery_status==='Recovered'||r.purchased?'Recovered':r.delivery!=='Waiting'?r.delivery:!r.marketing_consent||r.suppressed?'Suppressed':!config.enabled?'Paused':Date.now()-Date.parse(r.abandoned_at)<config.delay_hours*3600000?'Waiting':'Ready';
        return {...r,status} as Row;
    });
}
type Sender=(to:string,subject:string,message:string)=>Promise<void>;
export async function deliverReminders(s:string,send:Sender=sendMail){
    const store=one('SELECT store_name,demo FROM stores JOIN organizations ON organizations.id=stores.org_id WHERE store_id=?',s);
    check(store,'Store missing',404);
    let delivered=0;
    for(const cart of cartQueue(s).filter(c=>c.status==='Ready').slice(0,30)){
        const claim=tx(()=>{
            const fresh=cartQueue(s,cart.cart_id)[0];
            if(fresh?.status!=='Ready')return;
            if(!store.demo&&!mailEnabled())return;
            if(run("UPDATE carts SET delivery='Sending',attempts=attempts+1 WHERE store_id=? AND cart_id=? AND delivery='Waiting'",s,cart.cart_id).changes)return fresh;
        });
        if(!claim)continue;
        try{
            if(!store.demo)await send(claim.email,'Your cart at '+store.store_name,'You left items in your cart. Resume checkout at '+claim.recovery_url);
            const status=store.demo||(!process.env.SMTP_HOST&&send===sendMail)?'Previewed':'Sent';
            run('UPDATE carts SET delivery=?,sent_at=? WHERE store_id=? AND cart_id=?',status,now(),s,claim.cart_id);delivered++;
        }catch{run("UPDATE carts SET delivery='Review delivery' WHERE store_id=? AND cart_id=?",s,claim.cart_id)}
    }
    return {delivered};
}
export function startRecoveryWorker(){
    let running=false;
    const timer=setInterval(async()=>{
        if(running)return;running=true;
        try{for(const row of rows('SELECT store_id FROM recovery_settings WHERE enabled=1'))await deliverReminders(row.store_id)}
        catch{console.error('Recovery scan interrupted. Check store recovery status.')}
        finally{running=false}
    },60000);
    timer.unref();
}
