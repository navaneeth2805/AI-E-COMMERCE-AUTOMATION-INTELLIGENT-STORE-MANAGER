import {check,id,num,one,rows,run,str,tx,type Row} from './db.ts';
export function ruleInput(b:Row){
    const threshold=num(b.threshold,'stock threshold',true);
    check(threshold>0,'Threshold must be positive');
    check(['Manager','Staff','Owner','Administrator'].includes(b.audience),'Choose a notification recipient role');
    return {threshold,audience:b.audience};
}
export function previewRule(s:string,b:Row){
    const {threshold}=ruleInput(b);
    return rows("SELECT product_id,sku,name,stock_on_hand-reserved_stock available FROM products WHERE store_id=? AND status='active' AND stock_on_hand-reserved_stock<? ORDER BY name",s,threshold);
}
export function createRule(s:string,b:Row){
    const {threshold,audience}=ruleInput(b),rid=id();
    run('INSERT INTO stock_rules(id,store_id,name,threshold,audience) VALUES(?,?,?,?,?)',rid,s,str(b.name,'rule name'),threshold,audience);
    return rid;
}
export function switchRule(s:string,key:string,enabled:boolean){
    return tx(()=>{
        const rule=one('SELECT * FROM stock_rules WHERE store_id=? AND id=?',s,key);check(rule,'Rule not found',404);
        check(typeof enabled==='boolean','Choose an enabled state');
        if(Boolean(rule.enabled)===enabled)return;
        run('UPDATE stock_rules SET enabled=? WHERE id=?',+enabled,key);
        if(!enabled)run('DELETE FROM rule_matches WHERE rule=?',key);
        else run(`INSERT OR IGNORE INTO rule_matches SELECT ?,product_id FROM products WHERE store_id=? AND status='active' AND stock_on_hand-reserved_stock<?`,key,s,rule.threshold);
    });
}
