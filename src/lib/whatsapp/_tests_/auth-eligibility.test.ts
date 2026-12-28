import { it, expect, vi, afterEach } from "vitest";
import { requestEligibleAuthentication } from "../template-setup.server";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({getAdmin: async () => ({rpc})}));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); rpc.mockReset(); });

function setup(tier: string, existing = false) {
  for (const [k,v] of Object.entries({
    VERCEL_ENV: "production", META_WHATSAPP_PHONE_NUMBER_ID:"123",
    META_OTP_PHONE_NUMBER_ID:"123",META_OTP_ACCESS_TOKEN:"test",
    META_WHATSAPP_ACCESS_TOKEN:"test",META_WHATSAPP_WABA_ID:"456",
  })) vi.stubEnv(k,v);
  const fetcher = vi.fn(async (url:string, options:RequestInit) => {
    if (options.method === "POST") return Response.json({status:"PENDING"});
    if (url.includes("message_templates")) return Response.json({data:existing ? [
      {name:"rentalos_verify_code",category:"AUTHENTICATION",language:"en_US",status:"PENDING"}
    ]:[]});
    return Response.json({business_verification_status:"verified", account_review_status:"APPROVED",
      whatsapp_business_manager_messaging_limit:tier});
  });
  vi.stubGlobal("fetch", fetcher);
  return () => fetcher.mock.calls.filter(([,options])=>options.method==="POST");
}
it.each(["TIER_250","UNKNOWN","TIER_1K"])("never submits at %s", async tier => {
  const writes = setup(tier);
  expect(await requestEligibleAuthentication()).toBe("WAIT_FOR_ELIGIBILITY");
  expect(writes()).toHaveLength(0);
  expect(rpc).not.toHaveBeenCalled();
});
it("does not duplicate a pending application", async () => {
  const writes=setup("TIER_2K",true);
  expect(await requestEligibleAuthentication()).toContain("PENDING");
  expect(writes()).toHaveLength(0);
});
it("requests one authentication template at 2K and never sends an OTP",async()=>{
  const writes=setup("TIER_2K");
  rpc.mockResolvedValueOnce({data:true}).mockResolvedValueOnce({}).mockResolvedValueOnce({data:false});
  expect(await requestEligibleAuthentication()).toBe("PENDING");
  expect(await requestEligibleAuthentication()).toBe("CHECK_PREVIOUS_ATTEMPT");
  expect(writes()).toHaveLength(1);
  const [[url,options]]=writes();
  expect(url).toMatch(/456\/message_templates$/);
  expect(JSON.parse(String(options.body))).toMatchObject({category:"AUTHENTICATION",name:"rentalos_verify_code"});
});
