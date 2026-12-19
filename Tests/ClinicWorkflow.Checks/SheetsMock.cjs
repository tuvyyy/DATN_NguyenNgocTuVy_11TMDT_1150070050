// Run with node Tests/ClinicWorkflow.Checks/SheetsMock.cjs. No network or credentials.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const secret = crypto.randomBytes(48).toString("hex");
const rows = [];
let locked=false, exists=false;
const format={setNumberFormat(){},setBackground(){return this},setFontColor(){return this},setFontWeight(){}};
const sheet={
  appendRow(row){assert.ok(locked);rows.push(row)},
  setFrozenRows(){},setColumnWidths(){},getRange(){return format},getDataRange(){return {getValues:()=>rows}}
};
const book={getSheetByName(){return exists?sheet:null},insertSheet(){exists=true;return sheet}};
const context=vm.createContext({
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==="SYNC_SECRET"?secret:"test-only"})},
  SpreadsheetApp:{openById(id){assert.equal(id,"test-only");return book},flush(){}},
  LockService:{getScriptLock:()=>({waitLock(){locked=true},hasLock:()=>locked,releaseLock(){locked=false}})},
  Utilities:{Charset:{UTF_8:"utf8"},computeHmacSha256Signature:(v,k)=>crypto.createHmac("sha256",k).update(v).digest(),
    base64Encode:v=>v.toString("base64")},
  ContentService:{MimeType:{JSON:"json"},createTextOutput:text=>({setMimeType:()=>JSON.parse(text)})}
});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../../docs/google-sheets/TiuvClinicDoctorSync.gs"),"utf8"),context);
const sample={from:"2026-01-01",to:"2026-01-02",completed:3,patients:2,revenue:560000};
function post(data,{key=secret,delay=0}={}){
  const ts=Math.floor(Date.now()/1000)-delay,body=JSON.stringify(data);
  const mac=crypto.createHmac("sha256",key).update(ts+"."+body).digest("base64");
  return context.doPost({postData:{contents:JSON.stringify({ts,body,mac})}});
}
assert.equal(post(sample,{key:"invalid"}).ok,false);
assert.equal(post(sample,{delay:360}).ok,false);
for(const key of ["patientName","patientId","phone","cccd","address","diagnosis","prescription","visits","metadata","sheetId"])
  assert.equal(post({...sample,[key]:"private"}).ok,false);
assert.equal(post({...sample,from:"=1+1"}).ok,false);
assert.equal(post({...sample,revenue:"=1+1"}).ok,false);
assert.equal(rows.length,0);
assert.deepEqual(post(sample),{ok:true,duplicate:false});
assert.deepEqual(post(sample),{ok:true,duplicate:true});
assert.equal(locked,false);
assert.equal(rows.length,2);
assert.deepEqual([...rows[1]],Object.values(sample));
assert.deepEqual(post({...sample,completed:4}),{ok:true,duplicate:false});
assert.equal(rows.length,3);
console.log("PASS Apps Script mock: HMAC, expiry, field allowlist, numeric types, destination, lock, replay and changed totals.");
