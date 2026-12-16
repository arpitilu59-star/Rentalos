import {it,expect} from "vitest";
import {meterIntent,matchReading} from "../meter-intent";
import {actionConfirmation} from "../partner-intents";
it("interprets a meter photo, its explicit approval and the final bill confirmation separately",()=>{
 for(const msg of ["Room 204 ki latest reading ki photo dikhao","show the last meter image for room 204","कमरा २०४ की मीटर की फोटो दिखाओ"])expect(meterIntent(msg)).toBe("photo");
 for(const msg of ["ye shi h iske according bill bnao","correct, prepare bill","सही है बिल बनाओ"])expect(meterIntent(msg)).toBe("review");
 for(const msg of ["not correct, prepare bill","sahi nahi hai bill mat banao","गलत है बिल मत बनाओ","show my bills","done"])expect(meterIntent(msg)).toBeNull();
 expect(actionConfirmation("Done")?.accept).toBe(true);
 const a={room:"204",room_id:"A"},b={room:"204",room_id:"B"};
 expect(matchReading([a,b],"room 204")).toBeNull();
 expect(matchReading([a],"room 203")).toBeNull();
 expect(matchReading([a],"room 204")).toBe(a);
});
