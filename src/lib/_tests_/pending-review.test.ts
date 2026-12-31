import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("blocks repeated pending proofs, allows missing attachments and corrections after review", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table verifications(owner_id int,tenant_id int,property_id int,kind text,status text);
      create table tenant_documents(user_id int, doc_type text, status text);
      create table myr_verifications(user_id int, kind text, status text,
        id_doc_path text, selfie_path text, property_doc_path text);`);
    await db.exec(readFileSync("supabase/migrations/20261231000001_review_queue.sql", "utf8"));
    await db.exec(`
      insert into verifications values(1,2,null,'tenant','pending'),(1,null,2,'property','pending');
      insert into tenant_documents values(1,'pan','pending'),(1,'photo','pending'),(2,'pan','pending');
      insert into myr_verifications values(1,'landlord','pending','a',null,null),
        (1,'property','pending',null,null,'b');
      update myr_verifications set selfie_path='c' where kind='landlord';`);
    await expect(
      db.exec("insert into verifications values (1,2,null,'tenant','pending')"),
    ).rejects.toThrow("one_pending_kyc_tenancy");
    await expect(
      db.exec("insert into tenant_documents values (1,'passport','pending')"),
    ).rejects.toThrow("one_pending_kyc_identity");
    await expect(
      db.exec("insert into myr_verifications values (1,'property','pending',null,null,'d')"),
    ).rejects.toThrow("one_pending_kyc_owner");
    await expect(
      db.exec("update myr_verifications set selfie_path='d' where kind='landlord'"),
    ).rejects.toThrow("48 hours");
    await db.exec(`
      update myr_verifications set status='rejected' where kind='property';
      insert into myr_verifications values (1,'property','pending',null,null,'d');
      update tenant_documents set status='rejected' where user_id=1;
      insert into tenant_documents values (1,'passport','pending');`);
  } finally {
    await db.close();
  }
}, 60000);
