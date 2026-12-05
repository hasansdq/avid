// bun scripts/stream-load.ts — temporary DB, real Socket.IO server, synthetic signaling.
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { io, type Socket } from "socket.io-client";
import assert from "node:assert/strict";

const dir = mkdtempSync(join(tmpdir(), "avid-load-"));
const file = join(dir, "test.db");
const db = new Database(file);
const streamId = "load50";
db.exec(`
CREATE TABLE User(id TEXT,firstName TEXT,lastName TEXT,phone TEXT,status TEXT, role TEXT);
CREATE TABLE UserSession(userId TEXT,token TEXT,expiresAt INTEGER);
CREATE TABLE StreamParticipant(userId TEXT,streamId TEXT,kicked INTEGER);
CREATE TABLE LiveStream(id TEXT,title TEXT,status TEXT,hostId TEXT,inviteSlug TEXT);
INSERT INTO LiveStream VALUES ('load50','Test','live','user0','test');
`);
const tokens = Array.from({length:51}, (_,i) => {
  const token = crypto.randomUUID().replaceAll("-","");
  db.run("INSERT INTO User VALUES (?,?,'','','active',?)", ["user"+i,"Test"+i,i ? "student":"teacher"]);
  db.run("INSERT INTO UserSession VALUES (?,?,?)", ["user"+i,token,Date.now()+120000]);
  return token;
});
db.close();
const probe = Bun.listen({hostname:"127.0.0.1", port:0, socket:{data(){}}});
const port = probe.port;
probe.stop(true);
const child = Bun.spawn([process.execPath,join(import.meta.dir,"../mini-services/stream-service/index.ts")],{
  env:{...process.env,STREAM_PORT:String(port),DATABASE_URL:file,NODE_ENV:"development"},
  stdout:"inherit",stderr:"inherit"
});
const clients: Socket[] = [];
let drops = 0;
try {
  await Bun.sleep(500);
  await Promise.all(tokens.map(async (token,i)=>{
    const socket = io("http://127.0.0.1:"+port,{path:"/stream-socket",forceNew:true,
      extraHeaders:{Cookie:"avid_user="+token},reconnection:true,reconnectionDelay:300,timeout:8000});
    clients[i] = socket;
    await new Promise<void>((resolve,reject)=>{
      socket.once("connect",resolve);
      socket.once("connect_error",reject);
    });
    socket.on("disconnect",()=>drops++);
    const result = await socket.timeout(8000).emitWithAck("join",{streamId});
    assert.equal(result.me?.role,i?"student":"host",result.error);
  }));
  const [host,...students] = clients;
  host.emit("publish",{streamId,active:true});
  const counts = students.map(()=>0);
  students.forEach((s,i)=>s.on("signal",()=>counts[i]++));
  for(let round=1;round<=10;round++){
    for(const s of students) for(let i=0;i<6;i++){
      host.emit("signal",{streamId,to:s.id,kind:i?"ice":"offer",payload:{sessionId:String(round),candidate:"synthetic"}});
    }
    await Bun.sleep(500);
    console.log({round,received:counts.reduce((a,b)=>a+b,0),complete:counts.filter(n=>n===round*6).length,drops});
  }
  assert.equal(drops,0);
  assert.ok(counts.every(n=>n===60),"lost signaling messages");
  // Interrupt every student transport, wait for automatic reconnect and rejoin.
  const rejoined = await Promise.all(students.map(async socket => {
    const oldId = socket.id;
    await new Promise<void>((resolve,reject) => {
      const timeout = setTimeout(()=>reject(new Error("reconnect timeout")),15000);
      socket.once("connect",()=>{clearTimeout(timeout);resolve();});
      socket.io.engine.close();
    });
    assert.notEqual(socket.id,oldId);
    const result = await socket.timeout(8000).emitWithAck("join",{streamId});
    assert.ok(result.room?.publishers.includes(host.id));
    return socket.id;
  }));
  assert.equal(new Set(rejoined).size,50);
  assert.equal(drops,50);
  assert.ok(host.connected);
  console.log("50 students rejoined, host stayed connected");
} finally {
  clients.forEach(s=>s.disconnect());
  child.kill();
  await child.exited;
  rmSync(dir,{recursive:true,force:true});
}
