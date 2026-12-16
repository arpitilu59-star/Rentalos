import {expect,it} from "vitest";
import sharp from "sharp";
import {matchesReading,checkMeterPhoto} from "../tenant-meter-ocr.server";
import {nearest} from "../nearby.server";
it("checks a readable meter crop against the typed reading and refuses unclear evidence",async()=>{
 const img=await sharp(Buffer.from('<svg width="420" height="128" xmlns="http://www.w3.org/2000/svg"><rect width="420" height="128" fill="white"/><text x="30" y="97" font-family="Arial" font-size="90">123456</text></svg>')).jpeg().toBuffer();
 expect(await checkMeterPhoto(img,123456)).toBe(true);
 expect(await checkMeterPhoto(img,123455)).toBe(false);
 expect(await checkMeterPhoto(Buffer.from("bad"),0)).toBe(false);
 expect(matchesReading("1234\n12345",85,1234)).toBe(false);
 expect(matchesReading("00123.4",89,123.4)).toBe(true);
 expect(matchesReading("123.4",62,123.4)).toBe(false);
},30000);
it("returns only the closest place of each type within range",()=>{
 const b={amenity:"bank",name:"B"};
 expect(nearest({lat:0,lon:0},[{lat:0.02,lon:0,tags:b},{lat:0.01,lon:0,tags:b},{center:{lat:4,lon:4},tags:{amenity:"hospital"}},{center:{lat:0.001,lon:0},tags:{amenity:"atm"}}])).toEqual([{category:"ATM",metres:111,name:""},{category:"Bank",name:"B",metres:1112}])
});
