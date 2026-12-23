-- Append-only guards: history, audit and money rows can never be edited or removed.
CREATE TRIGGER order_status_history_no_update BEFORE UPDATE ON order_status_history BEGIN SELECT RAISE(ABORT, 'append_only:order_status_history'); END;
--> statement-breakpoint
CREATE TRIGGER order_status_history_no_delete BEFORE DELETE ON order_status_history BEGIN SELECT RAISE(ABORT, 'append_only:order_status_history'); END;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'append_only:audit_logs'); END;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'append_only:audit_logs'); END;
--> statement-breakpoint
CREATE TRIGGER financial_transactions_no_update BEFORE UPDATE ON financial_transactions BEGIN SELECT RAISE(ABORT, 'append_only:financial_transactions'); END;
--> statement-breakpoint
CREATE TRIGGER financial_transactions_no_delete BEFORE DELETE ON financial_transactions BEGIN SELECT RAISE(ABORT, 'append_only:financial_transactions'); END;
--> statement-breakpoint
CREATE TRIGGER stock_movements_no_update BEFORE UPDATE ON stock_movements BEGIN SELECT RAISE(ABORT, 'append_only:stock_movements'); END;
--> statement-breakpoint
CREATE TRIGGER stock_movements_no_delete BEFORE DELETE ON stock_movements BEGIN SELECT RAISE(ABORT, 'append_only:stock_movements'); END;
--> statement-breakpoint
CREATE TRIGGER loyalty_transactions_no_update BEFORE UPDATE ON loyalty_transactions BEGIN SELECT RAISE(ABORT, 'append_only:loyalty_transactions'); END;
--> statement-breakpoint
CREATE TRIGGER loyalty_transactions_no_delete BEFORE DELETE ON loyalty_transactions BEGIN SELECT RAISE(ABORT, 'append_only:loyalty_transactions'); END;
--> statement-breakpoint
CREATE TRIGGER consent_records_no_update BEFORE UPDATE ON consent_records BEGIN SELECT RAISE(ABORT, 'append_only:consent_records'); END;
--> statement-breakpoint
CREATE TRIGGER consent_records_no_delete BEFORE DELETE ON consent_records BEGIN SELECT RAISE(ABORT, 'append_only:consent_records'); END;
--> statement-breakpoint
CREATE TRIGGER subscription_usage_no_update BEFORE UPDATE ON subscription_usage BEGIN SELECT RAISE(ABORT, 'append_only:subscription_usage'); END;
--> statement-breakpoint
CREATE TRIGGER subscription_usage_no_delete BEFORE DELETE ON subscription_usage BEGIN SELECT RAISE(ABORT, 'append_only:subscription_usage'); END;
--> statement-breakpoint
CREATE TRIGGER payments_immutable BEFORE UPDATE OF amount_minor, method, order_id, subscription_id, received_at, idempotency_key ON payments BEGIN SELECT RAISE(ABORT, 'append_only:payments'); END;
--> statement-breakpoint
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'append_only:payments'); END;
--> statement-breakpoint
CREATE TRIGGER refunds_no_update BEFORE UPDATE ON refunds BEGIN SELECT RAISE(ABORT, 'append_only:refunds'); END;
--> statement-breakpoint
CREATE TRIGGER refunds_no_delete BEFORE DELETE ON refunds BEGIN SELECT RAISE(ABORT, 'append_only:refunds'); END;
--> statement-breakpoint
CREATE TRIGGER orders_completed_money_frozen BEFORE UPDATE OF subtotal_minor, travel_fee_minor, discount_minor, tax_minor, total_minor, vat_bp ON orders WHEN OLD.status = 'completed' AND (NEW.total_minor <> OLD.total_minor OR NEW.tax_minor <> OLD.tax_minor OR NEW.discount_minor <> OLD.discount_minor OR NEW.subtotal_minor <> OLD.subtotal_minor) BEGIN SELECT RAISE(ABORT, 'completed_order_frozen'); END;
--> statement-breakpoint
CREATE TRIGGER order_items_frozen BEFORE UPDATE ON order_items BEGIN SELECT RAISE(ABORT, 'append_only:order_items'); END;
--> statement-breakpoint
-- Operating corridor. The box is a map view, not an approved service boundary.
INSERT INTO operating_regions (id,name_en,name_ar,west,south,east,north,active) VALUES ('reg_corridor','Al Khaznah–Al Ain corridor','ممر الخزنة – العين',55.08,24.0,55.98,24.38,1);
--> statement-breakpoint
-- Proposed zones: no geometry, inactive and unapproved until the owner draws and activates them.
INSERT INTO zones (id,region_id,code,name_en,name_ar,color,active,approved) VALUES ('zone_01','reg_corridor','Z01','Al Khaznah and west','الخزنة والمناطق الغربية','#35559E',0,0);
--> statement-breakpoint
INSERT INTO zones (id,region_id,code,name_en,name_ar,color,active,approved) VALUES ('zone_02','reg_corridor','Z02','Al Saad, Al Yahar, Al Salamat','الساد واليحر والسلامات','#0E94AD',0,0);
--> statement-breakpoint
INSERT INTO zones (id,region_id,code,name_en,name_ar,color,active,approved) VALUES ('zone_03','reg_corridor','Z03','Western Al Ain','غرب العين','#7A4FC9',0,0);
--> statement-breakpoint
INSERT INTO zones (id,region_id,code,name_en,name_ar,color,active,approved) VALUES ('zone_04','reg_corridor','Z04','Central and northern Al Ain','وسط وشمال العين','#C2570C',0,0);
--> statement-breakpoint
INSERT INTO zones (id,region_id,code,name_en,name_ar,color,active,approved) VALUES ('zone_05','reg_corridor','Z05','Eastern and southern Al Ain','شرق وجنوب العين','#1F8F4D',0,0);
--> statement-breakpoint
-- District reference points from OpenStreetMap (ODbL), retrieved 2026-12-24. Points only: no boundary is implied.
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_01','reg_corridor','zone_01','Al Khaznah','الخزنة',24.1690881,55.134002,'OpenStreetMap node/1503800709',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_02','reg_corridor','zone_01','Remah','رماح',24.1834025,55.2837179,'OpenStreetMap node/7968830841',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_03','reg_corridor','zone_02','Abu Samrah','أبو سمرة',24.2004704,55.3928946,'OpenStreetMap node/7968830840',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_04','reg_corridor','zone_02','Al Saad','الساد',24.2208235,55.4370115,'OpenStreetMap node/7968830839',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_05','reg_corridor','zone_02','Al Salamat','السلامات',24.2087276,55.5887895,'OpenStreetMap node/12250602098',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_06','reg_corridor','zone_02','Al Aamerah','العامرة',24.2331896,55.5543479,'OpenStreetMap node/2344031677',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_07','reg_corridor','zone_03','Al Maqam','المقام',24.1858297,55.6412028,'OpenStreetMap node/7968830823',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_08','reg_corridor','zone_03','Al Markhaniya','المرخانية',24.2242757,55.6718538,'OpenStreetMap node/2343966783',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_09','reg_corridor','zone_03','Al Towayya','الطوية',24.2579599,55.7053213,'OpenStreetMap node/2343966800',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_10','reg_corridor','zone_03','Al Bateen','البطين',24.2048941,55.6196612,'OpenStreetMap node/2337197863',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_11','reg_corridor','zone_03','Zakher','زاخر',24.1388308,55.6881661,'OpenStreetMap node/2344067335',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_12','reg_corridor','zone_04','Al Jimi','الجيمي',24.2509558,55.7355308,'OpenStreetMap node/7968830836',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_13','reg_corridor','zone_04','Al Muwaiji','المويجعي',24.2114301,55.70755,'OpenStreetMap node/7968830831',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_14','reg_corridor','zone_04','Al Mutarad','المعترض',24.2223678,55.7370559,'OpenStreetMap node/2336776727',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_15','reg_corridor','zone_04','Al Jahili','الجاهلي',24.2138568,55.7513236,'OpenStreetMap node/10044281898',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_16','reg_corridor','zone_04','Falaj Hazza','فلج هزاع',24.1870047,55.7245523,'OpenStreetMap way/854517390',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_17','reg_corridor','zone_04','Al Hili','هيلي',24.2934614,55.7764491,'OpenStreetMap node/2344579451',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_18','reg_corridor','zone_04','Al Foah','الفوعة',24.342739,55.8079989,'OpenStreetMap node/2344579476',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_19','reg_corridor','zone_04','Al Qattara','القطارة',24.2682879,55.7515345,'OpenStreetMap node/2336776715',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_20','reg_corridor','zone_04','Al Ain City Centre','وسط مدينة العين',24.2232499,55.7717514,'OpenStreetMap node/7968830829',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_21','reg_corridor','zone_05','Al Sarooj','الصاروج',24.1975996,55.7942517,'OpenStreetMap way/854517413',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,lat,lng,source,verified) VALUES ('dst_22','reg_corridor','zone_05','Mezyad','مزيد',24.0520291,55.8700275,'OpenStreetMap node/7968830825',0);
--> statement-breakpoint
-- Named in the brief but without a reliable point in the source: kept without coordinates.
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,source,verified) VALUES ('dst_90','reg_corridor','zone_02','Al Yahar','اليحر','owner brief; coordinates needed',0);
--> statement-breakpoint
INSERT INTO districts (id,region_id,zone_id,name_en,name_ar,source,verified) VALUES ('dst_91','reg_corridor','zone_05','Al Kuwaitat','الكويتات','owner brief; coordinates needed',0);
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_employee','Employee expenses','مصاريف الموظفين','operating','employee');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_fuel','Fuel','الوقود','direct','fuel');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_materials','Cleaning materials','مواد التنظيف','direct','materials');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_equipment','Equipment','المعدات','operating','equipment');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_vehicle_maintenance','Vehicle maintenance','صيانة المركبات','operating','vehicle_maintenance');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_marketing','Marketing','التسويق','operating','marketing');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_software','Software','البرمجيات','operating','software');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_admin','Administrative','مصاريف إدارية','operating','admin');
--> statement-breakpoint
INSERT INTO expense_categories (id,name_en,name_ar,kind,code) VALUES ('exc_other','Other','أخرى','operating','other');

