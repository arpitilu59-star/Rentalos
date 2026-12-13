import { describe, expect, it } from "vitest";
import { matchByTitle, matchPerson, requestedOperation, roomInMessage } from "../whatsapp/partner-operations";
import { partnerIntent } from "../whatsapp/partner-intents";

describe("landlord chat changes", () => {
  it("distinguishes lookups from a command to issue a bill", () => {
    for (const s of ["Ravi ka bill dikhao", "Show Ravi's invoice", "रवि का बिल कितना है"]) expect(partnerIntent(s)).toBe("view_bill");
    for (const s of ["Ravi ka bill kaise banaye", "Ravi ka bill mat banana", "If Ravi comes create a bill"]) expect(partnerIntent(s)).toBe("unknown");
    expect(partnerIntent("please generate Ravi's bill")).toBe("bill");
    expect(matchPerson("Ravi Verma ka bill", [{ name:"Ravi Sharma" }])).toHaveLength(0);
    expect(matchPerson("Ravi ka bill", [{ name:"Ravi" },{ name:"Ravi Sharma" }])).toHaveLength(2);
  });
  it("understands everyday availability and account overview questions", () => {
    expect(partnerIntent("show my rooms")).toBe("rooms");
    expect(partnerIntent("room 204 available hai kya")).toBe("rooms");
    expect(partnerIntent("मेरे कितने किरायेदार हैं")).toBe("tenants");
    expect(partnerIntent("show my property")).toBe("properties");
    expect(partnerIntent("किराया कितना बाकी है")).toBe("dues");
    expect(roomInMessage("show my rooms")).toBeUndefined();
    expect(roomInMessage("Room B-2 available?")).toBe("B-2");
  });
  it.each([
    ["Room 204 ka rent ₹7,500 karo", { kind: "rent", room: "204", amount: 7500 }],
    [
      "Room B-2 mein “Lift maintenance” charge 180.50 add karo",
      { kind: "charge", room: "B-2", amount: 180.5, label: "Lift maintenance" },
    ],
    ["Room १२ की meter reading ५१० record karo", { kind: "reading", room: "12", amount: 510 }],
    ["Bathroom leakage complaint close karo", { kind: "ticket", status: "closed" }],
    [
      "Ravi ki booking 2026-12-05 se accept karo",
      { kind: "booking", decision: "accept", date: "2026-12-05" },
    ],
  ])("previews %s", (phrase, expected) =>
    expect(requestedOperation(String(phrase))).toEqual(expected),
  );
  it("asks when the date, amount or charge name is unclear", () => {
    for (const phrase of [
      "Ravi ki booking 2026-02-31 se accept karo",
      "Room 204 ka rent 6500 se 7000 karo",
      "Room 204 mein charge 500 add karo",
      "Room 204 ka rent -500 karo",
    ])
      expect(requestedOperation(phrase)?.kind).toBe("clarify");
    expect(requestedOperation("Room 204 ka rent 9000 mat karo")).toBeUndefined();
    expect(partnerIntent("Ravi ka bill mat banao")).toBe("unknown");
  });
  it("distinguishes matching full names and references while refusing ambiguous first names", () => {
    const people = [{ name: "Ravi Sharma" }, { name: "Ravi Pathak" }];
    expect(matchPerson("Ravi Sharma ki booking", people)).toEqual([people[0]]);
    expect(matchPerson("Ravi ki booking", people)).toHaveLength(2);
    const tickets = [
      { id: "aaaabbbb-123", title: "Leakage" },
      { id: "12345678-123", title: "Leakage" },
    ];
    expect(matchByTitle("leakage ticket", tickets)).toHaveLength(2);
    expect(matchByTitle("close ticket ref aaaabbbb", tickets)).toEqual([tickets[0]]);
  });
});
