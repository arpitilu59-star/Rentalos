import {expect,it} from "vitest";
import {appendChatEvent} from "../roommate-events";

it("preserves chronological order on late delivery and deduplicates sender acknowledgements",()=>{
  const event = {id:"a",thread_id:"mine",sender_id:"a",kind:"text",body:"Hello",created_at:"2026-12-16T10:00:00Z"};
  const state = {status:"active",messages:[{...event,id:"b",kind:"call" as const,created_at:"2026-12-16T10:00:02Z"}]};
  const next = appendChatEvent(state,"mine",event);
  expect(next?.messages.map(m=>m.id)).toEqual(["a","b"]);
  expect(appendChatEvent(next,"mine",event)).toBe(next);
  expect(appendChatEvent(state,"different",event)).toBe(state);
  expect(appendChatEvent({...state,status:"blocked"},"mine",event)?.messages).toEqual(state.messages);
  expect(appendChatEvent(state,"mine",{...event,created_at:null})).toBe(state);
});
