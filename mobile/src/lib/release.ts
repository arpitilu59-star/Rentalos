export type Release={version:string;code:number;sha256:string;size:number};
export function releaseFor(input:unknown,pkg:string,current:number):Release|null{
 if(!["in.rentalos.app","in.rentalos.rentdesk"].includes(pkg)||typeof input!=="object"||!input)throw new Error("Invalid manifest");
 const r=(input as Record<string,Release>)[pkg];
 if(!r||!Number.isSafeInteger(r.code)||r.code<1||r.code>2100000000||typeof r.version!=="string"||!/^\d+\.\d+\.\d+$/.test(r.version)||typeof r.sha256!=="string"||!/^([a-f0-9]{64})$/.test(r.sha256)||!Number.isSafeInteger(r.size)||r.size<1||r.size>300000000)throw new Error("Invalid release");
 return r.code>current?r:null;
}
let show:(()=>void)|null=null;
let requested=false;
export function manualUpdate(){if(show)show();else requested=true}
export function subscribeToUpdates(check:()=>void){
 show=check;
 if(requested){requested=false;check()}
 return ()=>{show=null};
}
