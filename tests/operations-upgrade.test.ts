import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

test('an existing store upgrades without rewriting historical sale costs or removing orders',async()=>{
    const dir=mkdtempSync(join(tmpdir(),'relay-upgrade-'));process.env.DATA_DIR=dir;
    const old=new DatabaseSync(join(dir,'relay.sqlite'));
    old.exec('CREATE TABLE migrations(name TEXT PRIMARY KEY)');
    for(const file of readdirSync('db').sort().filter(k=>/^00[0-5]-/.test(k))){
        old.exec(readFileSync(join('db',file),'utf8'));
        old.prepare('INSERT INTO migrations VALUES(?)').run(file);
    }
    old.exec(`INSERT INTO organizations VALUES('org','Existing organization',0);
    INSERT INTO stores(store_id,org_id,store_name) VALUES('shop','org','Existing store');
    INSERT INTO products(store_id,product_id,sku,name,price,cost) VALUES('shop','item','A','Original product',40,29);
    INSERT INTO orders(store_id,order_id,order_date,total,currency,payment_status) VALUES('shop','old','2025-01-01',40,'USD','PAID');
    INSERT INTO order_items VALUES('shop','old','item','A',1,40);`);
    old.close();
    const {db,one}=await import('../server/db.ts');
    try{
        assert.equal(one('SELECT count(*) n FROM orders')!.n,1);
        assert.equal(one('SELECT unit_cost FROM sale_costs WHERE order_id=?','old')!.unit_cost,null);
        assert.equal(one('SELECT unit_cost FROM product_cost_history WHERE product_id=?','item')!.unit_cost,29);
        assert.equal(one('SELECT count(*) n FROM migrations')!.n,readdirSync('db').filter(k=>k.endsWith('.sql')).length);
    }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});
