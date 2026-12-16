import {it,expect} from "vitest";
import {paymentReport,paymentCandidate} from "../tenant-payment";
it("captures only explicit tenant UPI reports that identify a unique open bill",()=>{
 const r=paymentReport("Room 204 paid Rs 6,000 UTR 123456789012");
 expect(r).toEqual({room:"204",amount:6000,ref:"123456789012"});
 expect(paymentReport("Room 204 ₹6000 kr diya UPI ref 123456789012")).toEqual(r);
 expect(paymentReport("कमरा २०४ ₹६००० भुगतान किया यूटीआर १२३४५६७८९०१२")).toEqual(r);
 for(const s of ["not paid 6000 UTR 123456789012","₹6000 UTR 123456789012","paid 6000","paid 6000 UTR 123456789012?","paid 6000 UTR 123456789012 approve"])expect(paymentReport(s)).toBeNull();
 const bill={rooms:{room_number:"204"},total_amount:6000,amount_paid:0,status:"pending"};
 expect(paymentCandidate([bill],r!)).toBe(bill);
 expect(paymentCandidate([bill,bill],r!)).toBeNull();
 expect(paymentCandidate([{...bill,amount_paid:500}],r!)).toBeNull();
 expect(paymentCandidate([{...bill,status:"paid"}],r!)).toBeNull();
});
