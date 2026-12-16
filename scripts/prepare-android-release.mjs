// Run from repo root after verifying and publishing both signed GitHub assets.
// node scripts/prepare-android-release.mjs <private-apk-directory>
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {strict as assert} from "node:assert";
const dir=process.argv[2];
assert(dir,"Supply the signed APK directory");
const json=file=>JSON.parse(readFileSync(file,"utf8"));
const config=json("vercel.json");
const release={};
let version;
for (const [role,app,name] of [["tenant","mobile","RentalOS"],["landlord","landlord","RentalOS-Partner"]]){
 const {expo}=json(app+"/app.json");
 const {package:pkg,versionCode:code}=expo.android;
 version??=expo.version;
 assert.match(version,/^\d+\.\d+\.\d+$/);
 assert.equal(expo.version,version);
 assert(Number.isSafeInteger(code)&&code>0);
 assert.equal(pkg,app==="mobile"?"in.rentalos.app":"in.rentalos.rentdesk");
 const apk=name+"-"+version+".apk",bytes=readFileSync(join(dir,apk));
 assert(bytes.length>1e6&&bytes.length<3e8&&bytes.readUInt32LE(0)===0x04034b50);
 const sha256=createHash("sha256").update(bytes).digest("hex");
 release[pkg]={version,code,sha256,size:bytes.length};
 const redirect=config.redirects.find(r=>r.source==="/downloads/"+role+".apk");
 assert(redirect&&!redirect.permanent);
 redirect.destination="https://github.com/arpitilu59-star/Rentalos/releases/download/android-"+version+"/"+apk;
}
writeFileSync("public/android-releases.json",JSON.stringify(release,null,2)+"\n");
writeFileSync("vercel.json",JSON.stringify(config,null,2)+"\n");
