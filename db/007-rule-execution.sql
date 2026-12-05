CREATE TRIGGER rule_enter AFTER INSERT ON rule_matches BEGIN
 INSERT INTO alerts(store_id,alert_type,entity_id,priority,payload,dedupe_key,audience)
 SELECT r.store_id,r.name,p.product_id,'Normal',json_object('name',p.name,'available',p.stock_on_hand-p.reserved_stock),
 lower(hex(randomblob(16))),r.audience FROM stock_rules r JOIN products p ON p.store_id=r.store_id AND p.product_id=NEW.product_id WHERE r.id=NEW.rule;
END;
CREATE TRIGGER rule_on_product_insert AFTER INSERT ON products WHEN NEW.status='active' BEGIN
 INSERT OR IGNORE INTO rule_matches SELECT id,NEW.product_id FROM stock_rules WHERE store_id=NEW.store_id AND enabled=1 AND NEW.stock_on_hand-NEW.reserved_stock<threshold;
END;
CREATE TRIGGER rule_on_product_update AFTER UPDATE OF stock_on_hand,reserved_stock,status ON products BEGIN
 DELETE FROM rule_matches WHERE product_id=NEW.product_id AND rule IN (SELECT id FROM stock_rules WHERE store_id=NEW.store_id AND (NEW.status<>'active' OR NEW.stock_on_hand-NEW.reserved_stock>=threshold));
 INSERT OR IGNORE INTO rule_matches SELECT id,NEW.product_id FROM stock_rules WHERE store_id=NEW.store_id AND enabled=1 AND NEW.status='active' AND NEW.stock_on_hand-NEW.reserved_stock<threshold AND NOT EXISTS(SELECT 1 FROM rule_matches m WHERE m.rule=stock_rules.id AND m.product_id=NEW.product_id);
END;
