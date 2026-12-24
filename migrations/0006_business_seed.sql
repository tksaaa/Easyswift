-- Owner directive of 24 December 2026: midday to midnight, 40 minutes per car, prices that include VAT,
-- several cars per visit, the Al Amrah minimum, credits that start with the first completed wash, and service vehicles.
-- Nothing here changes the price, times or credits of an order that already exists.
UPDATE operating_regions SET name_en='Al Khaznah to Al Ain',name_ar='الخزنة إلى العين',west=55.08,south=24.0,east=55.98,north=24.38 WHERE id='reg_corridor';
--> statement-breakpoint
-- The boundary is unknown: no geometry, inactive and unapproved until the owner draws it.
INSERT INTO zones (id,region_id,code,name_en,name_ar,color,active,approved,priority) VALUES ('zone_al_amrah','reg_corridor','AMR','Al Amrah','العامرة','#0E9F8E',0,0,10);
--> statement-breakpoint
INSERT INTO geo_rules (id,name_en,name_ar,zone_id,min_inside,min_outside,effective_from,explanation_en,explanation_ar) VALUES
('rule_al_amrah','Al Amrah minimum','حد العامرة الأدنى','zone_al_amrah',1,3,'2026-12-24','Outside Al Amrah we come for at least 3 cars in one visit. You can add cars from your family or neighbours to the same booking.','خارج منطقة العامرة نحتاج 3 سيارات على الأقل في الزيارة الواحدة. تقدر تضيف سيارات العائلة أو الجيران لنفس الحجز.');
--> statement-breakpoint
INSERT INTO fleet_vehicles (id,name_en,name_ar) VALUES ('fleet_1','Service vehicle 1','سيارة الخدمة 1');
--> statement-breakpoint
INSERT INTO teams (id,name,daily_capacity,fleet_vehicle_id) VALUES ('team_1','الفريق 1',18,'fleet_1');
--> statement-breakpoint
INSERT INTO order_vehicles (id,created_at,order_id,position,vehicle_id,vehicle_category_id,duration_min,subtotal_minor,status,started_at,finished_at,subscription_id,covered_minor,subscription_value_minor)
SELECT 'ov_'||o.id,o.created_at,o.id,1,o.vehicle_id,o.vehicle_category_id,CASE WHEN o.scheduled_end>o.scheduled_start THEN max(1,(o.scheduled_end-o.scheduled_start)/60000) ELSE 60 END,o.subtotal_minor,CASE WHEN o.status='completed' THEN 'done' WHEN o.status IN ('washing','quality_check') THEN 'washing' ELSE 'pending' END,o.started_at,o.completed_at,o.subscription_id,CASE WHEN o.subscription_id IS NULL THEN 0 ELSE o.discount_minor END,o.subscription_value_minor FROM orders o;
--> statement-breakpoint
DROP TRIGGER order_items_frozen;
--> statement-breakpoint
UPDATE order_items SET order_vehicle_id='ov_'||order_id;
--> statement-breakpoint
CREATE TRIGGER order_items_frozen BEFORE UPDATE ON order_items BEGIN SELECT RAISE(ABORT, 'append_only:order_items'); END;
--> statement-breakpoint
UPDATE orders SET travel_fee_set=1,travel_vat=CASE WHEN vat_bp=0 THEN 'none' ELSE 'included' END WHERE travel_fee_minor>0;
--> statement-breakpoint
-- Credits taken by the old rule (at booking) stay taken; cancelling such an order still gives the credit back.
INSERT INTO subscription_reservations (id,subscription_id,order_id,order_vehicle_id,status) SELECT 'res_'||id,subscription_id,id,'ov_'||id,'consumed' FROM orders WHERE subscription_id IS NOT NULL AND status<>'cancelled';
--> statement-breakpoint
UPDATE subscriptions SET valid_days=max(1,CAST(julianday(expires_on)-julianday(starts_on) AS INT)+1),activated_at=created_at;
--> statement-breakpoint
UPDATE subscriptions SET status='redeemed' WHERE status='active' AND credits_used=credits_total;
--> statement-breakpoint
CREATE TRIGGER subscriptions_credit_limit BEFORE UPDATE OF credits_used, credits_reserved ON subscriptions WHEN NEW.credits_reserved<0 OR NEW.credits_used+NEW.credits_reserved>NEW.credits_total BEGIN SELECT RAISE(ABORT, 'no_credits_left'); END;
--> statement-breakpoint
CREATE TRIGGER travel_fee_decisions_no_update BEFORE UPDATE ON travel_fee_decisions BEGIN SELECT RAISE(ABORT, 'append_only:travel_fee_decisions'); END;
--> statement-breakpoint
CREATE TRIGGER travel_fee_decisions_no_delete BEFORE DELETE ON travel_fee_decisions BEGIN SELECT RAISE(ABORT, 'append_only:travel_fee_decisions'); END;
--> statement-breakpoint
CREATE TRIGGER order_rule_decisions_no_update BEFORE UPDATE ON order_rule_decisions BEGIN SELECT RAISE(ABORT, 'append_only:order_rule_decisions'); END;
--> statement-breakpoint
CREATE TRIGGER order_rule_decisions_no_delete BEFORE DELETE ON order_rule_decisions BEGIN SELECT RAISE(ABORT, 'append_only:order_rule_decisions'); END;
--> statement-breakpoint
INSERT INTO permissions (id,area) VALUES ('orders.travel_fee','orders'),('ai.approve','ai'),('ai.manage','ai');
--> statement-breakpoint
INSERT INTO role_permissions (role_id,permission_id) VALUES ('owner','orders.travel_fee'),('owner','ai.approve'),('owner','ai.manage'),('administrator','orders.travel_fee'),('operations_manager','orders.travel_fee');
