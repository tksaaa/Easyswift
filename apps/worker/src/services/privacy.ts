import { all, audit, batch, bad, conflict, insert, notFound, one, st, uid, update, type Ctx } from "../lib";

export async function exportCustomer(c: Ctx, id: string) {
  const customer = await one(c.env, "SELECT * FROM customers WHERE id=?", id); if (!customer) throw notFound();
  const q = (sql: string) => all(c.env, sql, id);
  const [vehicles, locations, orders, items, payments, consent, messages, notes, subscriptions, loyalty, invoices] = await Promise.all([q("SELECT * FROM vehicles WHERE customer_id=?"), q("SELECT * FROM customer_locations WHERE customer_id=?"), q("SELECT * FROM orders WHERE customer_id=?"), q("SELECT i.* FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.customer_id=?"), q("SELECT * FROM payments WHERE customer_id=?"), q("SELECT * FROM consent_records WHERE customer_id=?"), q("SELECT m.created_at,m.direction,m.type,m.body FROM messages m JOIN conversations v ON v.id=m.conversation_id WHERE v.customer_id=? AND m.direction<>'note' ORDER BY m.created_at"), q("SELECT created_at,body FROM customer_notes WHERE customer_id=?"), q("SELECT * FROM subscriptions WHERE customer_id=?"), q("SELECT * FROM loyalty_transactions WHERE customer_id=?"), q("SELECT number,created_at,total_minor FROM invoices WHERE customer_id=?")]);
  await audit(c, "customer.export", "customer", id).run();
  return { exported_at: new Date(c.now).toISOString(), customer, vehicles, locations, orders, order_items: items, payments, invoices, consent, messages, notes, subscriptions, loyalty };
}
/** Personal details are removed. Orders and money stay as anonymous records, because the books must still add up. */
export async function eraseCustomer(c: Ctx, id: string) {
  const cu = await one(c.env, "SELECT * FROM customers WHERE id=?", id); if (!cu) throw notFound(); if (cu.status === "erased") throw conflict("already_erased");
  if (await one(c.env, "SELECT 1 x FROM orders WHERE customer_id=? AND status NOT IN ('completed','cancelled')", id)) throw conflict("customer_has_open_orders");
  const files = await all(c.env, "SELECT id,r2_key FROM media_assets WHERE deleted_at IS NULL AND kind<>'report' AND (order_id IN (SELECT id FROM orders WHERE customer_id=?1) OR message_id IN (SELECT m.id FROM messages m JOIN conversations v ON v.id=m.conversation_id WHERE v.customer_id=?1))", id);
  for (const f of files) await c.env.MEDIA.delete(f.r2_key);
  const u = (sql: string) => st(c.env, sql, id);
  await batch(c.env, [update(c.env, "customers", id, { name: "—", phone: null, notes: null, status: "erased", marketing_consent: 0, opted_out: 1, erased_at: c.now, updated_at: c.now }),
    u("UPDATE orders SET address=NULL,lat=NULL,lng=NULL,original_location=NULL,customer_notes=NULL,internal_notes=NULL,rating_comment=NULL,location_status='missing' WHERE customer_id=?"), u("UPDATE recurring_bookings SET active=0,location_id=NULL WHERE customer_id=?"), u("DELETE FROM customer_locations WHERE customer_id=?"), u("UPDATE vehicles SET plate=NULL,notes=NULL,make=NULL,model=NULL,color=NULL,active=0 WHERE customer_id=?"), u("DELETE FROM customer_notes WHERE customer_id=?"),
    u("DELETE FROM order_notes WHERE order_id IN (SELECT id FROM orders WHERE customer_id=?)"), u("UPDATE messages SET body=NULL,payload=NULL WHERE conversation_id IN (SELECT id FROM conversations WHERE customer_id=?)"), u("UPDATE conversations SET phone='erased:'||id,last_preview=NULL,summary=NULL,status='closed' WHERE customer_id=?"), u("UPDATE invoices SET snapshot=json_remove(snapshot,'$.customer') WHERE customer_id=?"),
    u("DELETE FROM chat_facts WHERE conversation_id IN (SELECT id FROM conversations WHERE customer_id=?)"),
    u("UPDATE order_exceptions SET detail=NULL WHERE conversation_id IN (SELECT id FROM conversations WHERE customer_id=?1) OR order_id IN (SELECT id FROM orders WHERE customer_id=?1)"),
    cu.phone && st(c.env, "UPDATE webhook_events SET payload=NULL,status='done' WHERE payload IS NOT NULL AND instr(payload,?)>0", String(cu.phone).replace(/\D/g, "")), // events still waiting or parked hold the message itself
    st(c.env, "UPDATE media_assets SET deleted_at=? WHERE id IN (SELECT value FROM json_each(?))", c.now, JSON.stringify(files.map((f) => f.id))), audit(c, "customer.erase", "customer", id, { files: files.length })]);
}
export const duplicates = (c: Ctx) => all(c.env, `SELECT a.id a_id,a.name a_name,a.phone a_phone,b.id b_id,b.name b_name,b.phone b_phone,CASE WHEN substr(a.phone,-7)=substr(b.phone,-7) THEN 'similar_phone' WHEN EXISTS (SELECT 1 FROM vehicles x JOIN vehicles y ON lower(replace(x.plate,' ',''))=lower(replace(y.plate,' ','')) WHERE x.customer_id=a.id AND y.customer_id=b.id AND x.plate<>'') THEN 'same_plate' ELSE 'same_name' END reason
  FROM customers a JOIN customers b ON a.id<b.id AND (lower(trim(a.name))=lower(trim(b.name)) OR substr(a.phone,-7)=substr(b.phone,-7) OR EXISTS (SELECT 1 FROM vehicles x JOIN vehicles y ON lower(replace(x.plate,' ',''))=lower(replace(y.plate,' ','')) WHERE x.customer_id=a.id AND y.customer_id=b.id AND x.plate<>'')) WHERE a.status='active' AND b.status='active' LIMIT 100`);
export async function mergeCustomers(c: Ctx, keep: string, drop: string) {
  if (keep === drop) throw bad("merge_needs_two");
  const [k, d] = await Promise.all([one(c.env, "SELECT * FROM customers WHERE id=? AND status='active'", keep), one(c.env, "SELECT * FROM customers WHERE id=? AND status='active'", drop)]); if (!k || !d) throw notFound();
  const move = (t: string) => st(c.env, `UPDATE ${t} SET customer_id=? WHERE customer_id=?`, keep, drop), bal = (await one(c.env, "SELECT balance FROM loyalty_accounts WHERE customer_id=?", drop))?.balance ?? 0;
  const pts = (cus: string, n: number, k2: string) => insert(c.env, "loyalty_transactions", { id: uid("loy"), at: c.now, customer_id: cus, kind: "adjust", points: n, source_key: k2, note: "merge", actor_id: c.actor.id });
  // payments and consent rows are append-only, so they keep the original id and are reached through merged_into_id
  await batch(c.env, [...["orders", "vehicles", "customer_locations", "customer_notes", "conversations", "subscriptions", "recurring_bookings", "invoices"].map(move),
    ...(bal > 0 ? [insert(c.env, "loyalty_accounts", { customer_id: keep, referral_code: crypto.randomUUID().slice(0, 8).toUpperCase() }, "ON CONFLICT DO NOTHING"), pts(drop, -bal, `merge-out:${drop}`), pts(keep, bal, `merge-in:${drop}`), st(c.env, "UPDATE loyalty_accounts SET balance=balance-? WHERE customer_id=?", bal, drop), st(c.env, "UPDATE loyalty_accounts SET balance=balance+? WHERE customer_id=?", bal, keep)] : []),
    update(c.env, "customers", drop, { status: "merged", merged_into_id: keep, phone: null, updated_at: c.now }), update(c.env, "customers", keep, { vip: Math.max(k.vip, d.vip), opted_out: Math.max(k.opted_out, d.opted_out), marketing_consent: Math.min(k.marketing_consent, d.marketing_consent), notes: [k.notes, d.notes].filter(Boolean).join("\n") || null, updated_at: c.now }), audit(c, "customer.merge", "customer", keep, { merged: drop })]);
}
