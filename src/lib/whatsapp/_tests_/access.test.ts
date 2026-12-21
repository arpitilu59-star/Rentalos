import { describe,expect,it } from "vitest";
import { draftCommand,pgFields,selection } from "../marketplace.server";
import { proofSchema,verifyDevice } from "../device.server";
import { question,monthStart } from "../conversation.server";

describe("chat activation and money filters",()=>{
  it("does not accept a claim of installation, a web user-agent or a bare app key",async()=>{
    for(const claim of [{},{role:"tenant",package:"in.rentalos.app",version:14},{nonce:"0".repeat(64),chain:[],signature:"fake"}]){
      expect(proofSchema.safeParse(claim).success).toBe(false);
      await expect(verifyDevice(claim,"tenant")).rejects.toThrow();
    }
  });
  it("keeps dues, vacancy and bill requests out of a PG draft",()=>{
    for (const text of ["Room 204 ka kitna baaki hai?", "Khali rooms list karo", "Room 204 ka bill banao", "Room 205 ka?", "Room 304 ki reading dikhao", "कमरा २०४ का बकाया"]) {
      expect(draftCommand(text)).toBeNull();
    }
    expect(draftCommand("Jaipur mein Sunrise PG ka room 204 list karo. Do beds hain, ₹6,500 per bed, deposit ₹3,000.")).toBe("begin");
    expect(draftCommand("Room 205")).toBe("edit");
    expect(draftCommand("Rent 6500 per bed")).toBe("edit");
  });
  it("preserves room numbers in questions, follows up without repeating the intent and resets to all",()=>{
    for (const s of ["Room 204 ka kitna baaki hai?","204 ka kitna baki h?","कमरा २०४ का कितना बाकी है?","outstanding for room 204"]) {
      expect(question(s)).toMatchObject({kind:"dues",room:"204"});
    }
    expect(question("205 ka?",{kind:"dues"})).toMatchObject({kind:"dues",room:"205"});
    expect(question("Sabka?",{kind:"dues",room:"204"})).toMatchObject({kind:"dues",all:true});
    expect(question("Mera kitna baaki hai?")).toMatchObject({kind:"dues"});
    expect(question("205 ka?")).toBeNull();
  });
  it("resolves one requested result without guessing between two",()=>{
    expect(selection("Doosre wale ki booking request bhejo")).toBe(1);
    expect(selection("book 1")).toBe(0);
    expect(selection("पहले की बुकिंग मत करो")).toBeNull();
    expect(selection("book first or second")).toBeNull();
  });
  it("keeps PG rent separate from the deposit across corrections",()=>{
    const first=pgFields("Jaipur mein Sunrise PG ka room 204 list karo. Do beds hain, ₹6,500 per bed, deposit ₹3,000.");
    expect(first).toMatchObject({property:"Sunrise PG",number:"204",beds:2,rent:"6500",deposit:3000,basis:"bed"});
    expect(pgFields("Deposit 2000 per bed",first)).toEqual({...first,deposit:2000});
  });
  it("uses the Indian billing month and handles rollover",()=>{
    expect(question("Is mahine kitna collection hua?")).toMatchObject({kind:"collection"});
    expect(question("Aur pichhle mahine ka?",{kind:"collection"})).toMatchObject({kind:"collection",previous:true});
    expect(monthStart(true,new Date("2026-12-31T19:00:00Z"))).toBe("2026-12-01");
  });
  it("does not treat negative, payment, or mutation requests as room lookups",()=>{
    for (const s of ["204 ka bill mat banana", "Room 204 paid Rs 5000 UTR 123456789012", "204 ka bill banao"]) {
      expect(question(s,{kind:"dues"})).toBeNull();
    }
  });
});
