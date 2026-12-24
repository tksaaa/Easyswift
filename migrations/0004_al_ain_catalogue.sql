-- Services, packages and prices published by the business on Instagram (31 August 2026), sent by the owner on 24 December 2026.
-- Durations were not published: 0 means not set, and an order without one takes an hour in the calendar.
INSERT INTO vehicle_categories (id,name_en,name_ar,sort) VALUES
('vcat_sedan','Sedan','صالون',0),
('vcat_suv','SUV','فورويل',1);
--> statement-breakpoint
INSERT INTO service_categories (id,name_en,name_ar,sort) VALUES
('scat_wash','Washing','الغسيل',0),
('scat_package','Packages','الباقات',1),
('scat_extra','Extras','الخدمات الإضافية',2);
--> statement-breakpoint
INSERT INTO services (id,kind,category_id,name_en,name_ar,description_en,description_ar,duration_min,is_public,sort) VALUES
('svc_exterior','service','scat_wash','Exterior wash','غسيل خارجي',NULL,NULL,0,1,0),
('svc_full','service','scat_wash','Exterior and interior wash','غسيل خارجي وداخلي',NULL,NULL,0,1,1),
('svc_bronze','package','scat_package','Bronze package','الباقة البرونزية','Exterior wash with wax
Interior cleaning with a vacuum
Seats cleaned with stain shampoo
Hidden stains removed
Air vents cleaned inside
Tyres cleaned and rims polished
Front cabin covered with protective bags
Car scented and incensed','غسيل خارجي مدعم بالواكس
تنظيف داخلي بالمكنسة الكهربائية
تنظيف الكراسي بشامبو خاص للبقع
إزالة البقع الخفية
تنظيف هوايات التكييف من الداخل
تنظيف الإطارات وتلميع الرنجات
تلبيس المقصورة الأمامية بالأكياس
تعطير وتبخير السيارة',0,1,2),
('svc_silver','package','scat_package','Silver package','الباقة الفضية','Exterior wash with wax soap
Full interior cleaning with a vacuum
Deep cleaning of seats and floors
Stubborn stains treated with special products
Deep interior steam cleaning
Air vents cleaned and sanitised
Tyres cleaned and rims polished
Leather seats polished and treated
Front cabin covered with protective bags
Car scented and incensed','غسيل خارجي بصابون مدعم بالواكس
تنظيف داخلي شامل بالمكنسة الكهربائية
تنظيف عميق للكراسي والأرضيات
معالجة البقع المستعصية بمواد مخصصة
تنظيف داخلي عميق بالبخار
تنظيف وتعقيم فتحات التكييف
تنظيف الإطارات وتلميع الرنجات
تلميع ومعالجة الكراسي الجلدية
تغطية المقصورة الأمامية بالأكياس
تعطير وتبخير السيارة',0,1,3),
('svc_gold','package','scat_package','Gold package','الباقة الذهبية','Professional exterior wash with wax, protection and shine
Deep interior cleaning of seats and floors
Tough stains removed
Leather cleaned and polished
Air vents steam cleaned
Dashboard and interior trim cleaned and polished
Doors, edges and fine corners cleaned
Rims and tyres cleaned and polished
Engine cleaning
Underbody wash
Car incensed and scented
Light exterior polish and minor fading removed
Final protection and gloss layer for the paint','غسيل خارجي احترافي مع واكس وحماية ولمعة
تنظيف داخلي عميق للمقاعد والأرضيات
إزالة البقع الصعبة
تنظيف وتلميع الجلد
تنظيف فتحات المكيف بالبخار
تنظيف وتلميع لوحة التحكم والديكورات الداخلية
تنظيف الأبواب والحواف والزوايا الدقيقة
تنظيف وتلميع الرنقات والإطارات
تنظيف المحرك
غسيل أسفل السيارة
تبخير وتعطير السيارة
تلميع خارجي خفيف وإزالة البهتان البسيط
طبقة حماية ولمعان نهائية للصبغ',0,1,4),
('svc_underbody','addon','scat_extra','Underbody wash','غسيل أسفل السيارة',NULL,NULL,0,1,5),
('svc_engine','addon','scat_extra','Engine cleaning','تنظيف المحرك',NULL,NULL,0,1,6),
('svc_covers','addon','scat_extra','Seat and dashboard covers','تكييس المقاعد ولوحة التحكم',NULL,NULL,0,1,7),
('svc_incense','addon','scat_extra','Car incense','تبخير المركبة',NULL,NULL,0,1,8),
('svc_tyres','addon','scat_extra','Tyre and rim polish','تلميع الإطارات والرنقات',NULL,NULL,0,1,9);
--> statement-breakpoint
INSERT INTO service_prices (id,service_id,vehicle_category_id,price_minor,effective_from) VALUES
('prc_exterior_sedan','svc_exterior','vcat_sedan',3000,'2026-08-31'),
('prc_exterior_suv','svc_exterior','vcat_suv',3500,'2026-08-31'),
('prc_full_sedan','svc_full','vcat_sedan',4500,'2026-08-31'),
('prc_full_suv','svc_full','vcat_suv',5000,'2026-08-31'),
('prc_bronze_sedan','svc_bronze','vcat_sedan',8000,'2026-08-31'),
('prc_bronze_suv','svc_bronze','vcat_suv',10000,'2026-08-31'),
('prc_silver_sedan','svc_silver','vcat_sedan',11000,'2026-08-31'),
('prc_silver_suv','svc_silver','vcat_suv',14000,'2026-08-31'),
('prc_gold_sedan','svc_gold','vcat_sedan',20000,'2026-08-31'),
('prc_gold_suv','svc_gold','vcat_suv',23000,'2026-08-31'),
('prc_underbody','svc_underbody',NULL,2000,'2026-08-31'),
('prc_engine','svc_engine',NULL,1500,'2026-08-31'),
('prc_covers','svc_covers',NULL,1000,'2026-08-31'),
('prc_incense','svc_incense',NULL,1000,'2026-08-31'),
('prc_tyres','svc_tyres',NULL,1000,'2026-08-31');
--> statement-breakpoint
INSERT INTO subscription_plans (id,name_en,name_ar,period,valid_days,credits,price_minor,max_vehicles,vehicle_category_id,service_id) VALUES
('plan_month_sedan','Monthly package, sedan','الباقة الشهرية، صالون','monthly',30,4,15000,1,'vcat_sedan','svc_full'),
('plan_month_suv','Monthly package, SUV','الباقة الشهرية، فورويل','monthly',30,4,18000,1,'vcat_suv','svc_full');
--> statement-breakpoint
INSERT INTO feature_flags (key,enabled) VALUES ('subscriptions',1);
--> statement-breakpoint
UPDATE operating_regions SET name_en='Al Ain',name_ar='مدينة العين',west=55.5,south=24.02,east=55.95,north=24.38 WHERE id='reg_corridor';
