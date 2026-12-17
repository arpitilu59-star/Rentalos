import {expect,it} from "vitest";
import {billMode,partnerIntent} from "../partner-intents";

it.each([
  ["Ravi ka rent advance bill banao","rent_advance"],
  ["रवि का अग्रिम किराया बिल बनाओ","rent_advance"],
  ["Ravi ka bill banao","monthly"],
  ["make Ravi last month bill and adjust advance","final"],
  ["रवि का अंतिम बिल बनाओ","final"],
  ["Ravi ka token deposit bill banao",null],
  ["Ravi ka final aur advance bill banao",null],
])("recognises a single requested bill type for %s", (query,mode)=>{
  expect(partnerIntent(query)).toBe("bill");
  expect(billMode(query)).toBe(mode);
});
it("keeps a historical bill lookup or a negation out of bill creation",()=>{
  expect(partnerIntent("Ravi ka last bill dikhao")).toBe("view_bill");
  expect(partnerIntent("Ravi ka advance bill mat banao")).toBe("unknown");
});
