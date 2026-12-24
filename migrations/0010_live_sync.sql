-- Every write to these tables raises one revision number, whichever code path made it. Open screens reload when it changes.
INSERT INTO live_state (id,revision,changed_at) VALUES (1,1,unixepoch()*1000);
--> statement-breakpoint
CREATE TRIGGER live_orders_insert AFTER INSERT ON orders BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER live_orders_update AFTER UPDATE ON orders BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER live_order_vehicles_insert AFTER INSERT ON order_vehicles BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER live_order_vehicles_update AFTER UPDATE ON order_vehicles BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER live_payments_insert AFTER INSERT ON payments BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER live_invoices_insert AFTER INSERT ON invoices BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER live_order_exceptions_insert AFTER INSERT ON order_exceptions BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER live_order_exceptions_update AFTER UPDATE ON order_exceptions BEGIN UPDATE live_state SET revision=revision+1, changed_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER automation_events_no_update BEFORE UPDATE ON automation_events BEGIN SELECT RAISE(ABORT, 'append_only:automation_events'); END;
--> statement-breakpoint
CREATE TRIGGER automation_events_no_delete BEFORE DELETE ON automation_events BEGIN SELECT RAISE(ABORT, 'append_only:automation_events'); END;
