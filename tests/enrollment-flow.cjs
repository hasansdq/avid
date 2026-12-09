const assert=require("node:assert/strict"),path=require('path');
// Run with Node 24 from the repository root after prisma generate.
// Only an isolated SQLite file and simulated payment / SMS responses are used.
const fs=require("node:fs");
const {DatabaseSync}=require("node:sqlite");
const tmp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"avid-enroll-"));
const file=path.join(tmp,"test.db");
process.on("exit",()=>fs.rmSync(tmp,{recursive:true,force:true}));
const sqlite=new DatabaseSync(file);
const migrations=path.resolve("prisma/migrations");
for (const name of fs.readdirSync(migrations).sort()) {
 const sql=path.join(migrations,name,"migration.sql");
 if (fs.existsSync(sql)) sqlite.exec(fs.readFileSync(sql,"utf8"));
}
sqlite.close();
const j=require('jiti').createJiti(__filename,{alias:{"@":path.resolve("src")},moduleCache:true});
process.env.NODE_ENV="development";process.env.OTP_DEV_CODE="1";
process.env.DATABASE_URL="file:"+file;
let smsCode,failSms=false,verified=0;
global.fetch=async(url,opts)=>{
 const body=JSON.parse(opts.body);
 if(url.endsWith('/SendOTP')){
   smsCode=body.code;
   return Response.json(failSms?{RetStatus:0,Value:0}:{RetStatus:1,Value:"12345678901"});
 }
 if(url.endsWith('/request.json')){
   assert.equal(body.amount,1350000);assert.equal(body.metadata.mobile,"09123456789");
   return Response.json({data:{code:100,authority:"A000fake"}});
 }
 if(url.endsWith('/verify.json')){
   assert.equal(body.amount,1350000);assert.equal(body.authority,"A000fake");verified++;
   return Response.json({data:{code:100,ref_id:123456}});
 }
 throw Error("outbound blocked");
};
const {NextRequest}=require('next/server');
const {db}=j('../src/lib/db.ts');
let cookie='';
async function call(url,body,status=200) {
 const u=new URL(url,"http://localhost:3000/api/");
 const method=body?'POST':'GET';
 const route=j('../src/app'+u.pathname+'/route.ts');
 const req=new NextRequest(u.href,{method,headers:{cookie,'content-type':'application/json',host:'localhost:3000'},body:JSON.stringify(body)});
 const res=await route[method](req);
 const data=res.status===303?res.headers.get('location'):await res.json();
 console.log('RESULT',u.pathname,res.status, data.error||'');
 assert.equal(res.status,status);
 if(res.cookies.get('avid_user'))cookie='avid_user='+res.cookies.get('avid_user').value;
 return data;
}
(async()=>{
 assert.equal(new URL(process.env.DATABASE_URL).pathname,file);
 const phone='09123456789';
 await call('enroll',{course:"demo"},401);
 await db.smsSettings.create({data:{provider:"rest",username:"mock",password:"mock",fromNumber:"500040"}});
 failSms=true;
 await call("user/phone/request",{phone:"09123456780"},502);
 assert.equal(await db.otpCode.count({where:{phone:"09123456780",consumedAt:null}}),0);
 failSms=false;
 const otp=await call('user/phone/request',{phone});
 assert.equal(otp.demo,false);assert.ok(!otp.devCode);assert.ok(smsCode);
 await call('user/phone/verify',{phone,code:smsCode==='111111'?'222222':'111111'},400);
 const v=await call('user/phone/verify',{phone,code:smsCode});
 assert.ok(v.pendingToken);
 await call('user/phone/register',{pendingToken:v.pendingToken,firstName:'حسن',lastName:'نمونه',gender:'male',birthDate:'1990-02-01'});
 assert.ok(cookie);
 await db.paymentSettings.upsert({where:{id:'main'},create:{gateway:'test'},update:{gateway:'test'}});
 const data={title:'demo',description:'test',gender:'female',ageMin:10,ageMax:17,cashTuition:150000,installmentTuition:180000};
 await db.course.create({data});
 const other={course:'demo',registrantType:'other',attendeeFirstName:'سارا',attendeeLastName:'نمونه',attendeeGender:'female',attendeeBirthDate:'2013-05-01',attendeeRelation:'فرزند',attendeePhone:'09123456790',attendeeNationalId:'1234567891',bringsLaptop:true,paymentMethod:'cash'};
 await call('enroll',{course:'demo'},403);
 await call('enroll',{...other,attendeeBirthDate:'1980-01-01'},403);
 await call('enroll',{...other,discountCode:'MISSING'},400);
 assert.equal(await db.user.count({where:{phone:other.attendeePhone}}),0);
 const {id}=await call('enroll',other,201);
 const pay=await call('payment/start',{enrollmentId:id});
 await call('enroll',{...other,attendeeFirstName:'مهسا'},409);
 for(let i=0;i<2;i++)assert.match(await call(pay.redirectUrl,undefined,303),/payment=success/);
 const row=await db.enrollment.findUniqueOrThrow({where:{id}});
 assert.equal(row.paymentAmount,150000);assert.equal(row.learnerList,true);assert.equal(row.attendeeFirstName,'سارا');
 await call('enroll',other,409);
 for(const method of ['cash','installment']){
 const course=method;
 await db.course.create({data:{...data,title:course,ageMax:null,gender:'mixed',cashTuition:0,installmentCount:4,installmentIntervalDays:20}});
 const en=await call('enroll',{course,paymentMethod:method,registrantType:'self',bringsLaptop:false},201);
 if (method === "installment") {
   const plan = await db.installment.findMany({where:{enrollmentId:en.id},orderBy:{index:"asc"}});
   const registration = await db.enrollment.findUniqueOrThrow({where:{id:en.id}});
   assert.deepEqual(plan.map(row=>(row.dueDate-registration.createdAt)/86400000),[0,20,40,60]);
   assert.equal(plan.reduce((sum,row)=>sum+row.amount,0),180000);
   await db.course.updateMany({where:{title:course},data:{installmentCount:3}});
 }
 const pt=await call('payment/start',{enrollmentId:en.id,method});
 if(method==='cash')assert.equal(pt.free,true);
 else assert.match(await call(pt.redirectUrl,undefined,303),/payment=success/);
 const rec=await db.enrollment.findUniqueOrThrow({where:{id:en.id}});
 if(method==="installment") assert.equal(rec.paymentAmount,45000);
 assert.ok(rec.learnerList);console.log("RESULT",method,rec.paymentAmount,rec.paymentStatus);
 }
 await db.paymentSettings.update({where:{id:"main"},data:{gateway:"zarinpal",zarinpalMerchantId:"mock"}});
 const c=await db.course.create({data:{...data,title:"group",type:"inperson",groups:{create:{title:"G",capacity:2}}},include:{groups:true}});
 await db.discountCode.create({data:{code:"SAVE10",value:10,courseId:c.id}});
 const form={...other,course:"group",discountCode:"SAVE10"};
 await call("enroll",form,400);
 form.groupId=c.groups[0].id;
 const group=await call("enroll",form,201);
 assert.equal((await call("enroll",form,201)).id,group.id);
 assert.equal((await db.discountCode.findFirst()).usedCount,1);
 const z=await call("payment/start",{enrollmentId:group.id});
 assert.ok(z.redirectUrl.endsWith("A000fake"));
 const cb="payment/callback?Authority=A000fake&Status=";
 assert.match(await call(cb+"NOK",undefined,303),/failed/);
 assert.equal((await db.enrollment.findUnique({where:{id:group.id}})).learnerList,false);
 assert.match(await call(cb+"OK",undefined,303),/payment=success/);
 assert.equal(verified,1);
 const systemCourse=await db.course.create({data:{title:"lab",description:"test",systemCapacity:1}});
 await db.enrollment.create({data:{course:systemCourse.title,name:"occupied",phone:"09000000001",bringsLaptop:false}});
 await call("enroll",{course:"lab",bringsLaptop:false},409);
 await call("enroll",{course:"lab",bringsLaptop:true},201);
 await db.siteSettings.upsert({where:{id:"main"},create:{registerLocked:true},update:{registerLocked:true}});
 await call("enroll",other,403);
 console.log("RESULT ALL PASS")
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect())
