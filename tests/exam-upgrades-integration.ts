// Run with bun tests/exam-upgrades-integration.ts. Always uses a fresh disposable SQLite DB.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { NextRequest } from "next/server";

const dir = mkdtempSync(join(tmpdir(), "avid-exam-test-"));
const dbPath = join(dir, "test.db");
const sqlite = new Database(dbPath);
sqlite.exec(readFileSync(new URL("../prisma/baseline.sql", import.meta.url), "utf8"));
sqlite.close();
process.env.DATABASE_URL = "file:" + dbPath;
const { db } = await import("../src/lib/db");
const { POST: start } = await import("../src/app/api/panel/exams/[id]/start/route");
const { POST: submit } = await import("../src/app/api/panel/exams/[id]/submit/route");
const { POST: upload, DELETE: remove } = await import("../src/app/api/panel/exams/[id]/files/route");
const { GET: download } = await import("../src/app/api/exam-answer-files/[fileId]/route");
const { GET: list } = await import("../src/app/api/panel/exams/route");
const { GET: settings, PATCH: changeSettings } = await import("../src/app/api/admin/exams/settings/route");
const { GET: adminAttempts, PATCH: grade } = await import("../src/app/api/admin/exams/[id]/attempts/route");
// Preload the ESM HTML parser before importing the CJS sanitizer on Bun.
await import("htmlparser2");
const { parseExamInput } = await import("../src/lib/exam-io");
const { PUT: editQuestions } = await import("../src/app/api/admin/exams/[id]/questions/route");

const request = (path: string, cookie = "", method = "GET", payload?: unknown, raw = false) =>
  new NextRequest("http://localhost" + path, {
    method, headers: { cookie, ...(payload !== undefined ? { "content-type": raw ? "application/octet-stream" : "application/json" } : {}), "x-file-name": "answer.png" },
    ...(payload !== undefined ? { body: raw ? payload as BodyInit : JSON.stringify(payload) } : {}),
  });
const check = async (response: Response, status: number) => {
  const data = await response.json().catch(() => ({}));
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
};
try {
  const until = new Date(Date.now() + 3600000);
  for (const [id, role] of [["student", "student"], ["other", "student"], ["teacher", "teacher"]]) {
    await db.user.create({ data: { id, firstName: id, lastName: "Test", phone: id, role } });
    await db.userSession.create({ data: { token: id, userId: id, expiresAt: until } });
  }
  const admin = await db.adminUser.create({ data: { username: "test", passwordHash: "unused" } });
  await db.adminSession.create({ data: { adminId: admin.id, token: "admin", expiresAt: until } });
  const student = "avid_user=student", other = "avid_user=other", teacher = "avid_user=teacher", administrator = "avid_admin=admin";
  const exam = await db.exam.create({ data: { title: "Test exam", creatorId: "teacher", questions: { create: [
    { id: "short", type: "short_answer", text: "Answer", points: 2, answer: JSON.stringify({ accepted: ["x"] }) },
    { id: "choice", type: "multiple_choice", text: "Choice", points: 1, options: JSON.stringify({ options: ["A","B"] }), answer: JSON.stringify({ answer: 0 }) },
    { id: "essay", type: "essay", text: "Essay", points: 3 },
  ] } } });
  assert.equal(exam.maxAttempts, 1);
  assert.equal((parseExamInput({ title: "Test" }) as { maxAttempts: number }).maxAttempts, 1);
  assert.equal(typeof parseExamInput({ title: "Test", maxAttempts: -1 }), "string");
  const ctx = { params: Promise.resolve({ id: exam.id }) };
  const path = "/api/panel/exams/" + exam.id;
  const startRequest = () => request(path + "/start", student, "POST", {});
  await check(await changeSettings(request("/api/admin/exams/settings", student, "PATCH", { maxMb: 1, maxFiles: 2 })), 401);
  await check(await changeSettings(request("/api/admin/exams/settings", administrator, "PATCH", { maxMb: 21, maxFiles: 2 })), 400);
  await check(await changeSettings(request("/api/admin/exams/settings", administrator, "PATCH", { maxMb: 1, maxFiles: 2 })), 200);
  assert.equal((await check(await settings(request("/api/admin/exams/settings", administrator)), 200)).maxFiles, 2);

  const [a,b] = await Promise.all([start(startRequest(), ctx), start(startRequest(), ctx)]);
  const first = await check(a, 200), resumed = await check(b, 200);
  assert.equal(first.attemptId, resumed.attemptId);
  assert.equal(await db.examAttempt.count(), 1);
  assert.equal(first.uploadLimits.maxMb, 1);
  const files = path + "/files?attemptId=" + first.attemptId;
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRNcAAAAASUVORK5CYII=", "base64");
  const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");
  const add = (q: string, bytes: Buffer, cookie = student) => upload(request(files + "&questionId=" + q, cookie, "POST", bytes, true), ctx);
  await check(await add("short", png, other), 404);
  await check(await add("choice", png), 400);
  await check(await add("short", Buffer.from("<html>not an image</html>")), 415);
  await check(await add("short", Buffer.alloc(1024 * 1024 + 1)), 413);
  const pic = await check(await add("short", png), 201);
  const doc = await check(await add("essay", pdf), 201);
  await check(await add("essay", png), 409);
  const read = (id: string, cookie = "") => download(request("/api/exam-answer-files/" + id, cookie), { params: Promise.resolve({ fileId: id }) });
  assert.equal((await read(pic.id, other)).status, 404);
  assert.equal((await read(pic.id, teacher)).status, 404);
  let image = await read(pic.id, student);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  assert.equal((await read(doc.id, student)).headers.get("content-disposition")?.startsWith("attachment"), true);
  await check(await remove(request(files + "&fileId=" + doc.id, other, "DELETE"), ctx), 404);
  await check(await remove(request(files + "&fileId=" + doc.id, student, "DELETE"), ctx), 200);
  assert.equal((await read(doc.id, student)).status, 404);
  const secondDoc = await check(await add("essay", pdf), 201);
  assert.equal((await check(await start(startRequest(), ctx), 200)).answerFiles.length, 2);
  const result = await check(await submit(request(path + "/submit", student, "POST", { attemptId: first.attemptId, answers: { choice: 0 } }), ctx), 200);
  assert.equal(result.score, null);
  assert.equal(result.autoScore, 1);
  assert.equal(result.autoMax, 1);
  assert.equal(result.hasEssay, true);
  assert.equal(result.review.find((q: { id: string }) => q.id === "short").answerFiles.length, 1);
  assert.equal((await read(pic.id, teacher)).status, 200);
  assert.equal((await read(secondDoc.id, administrator)).status, 200);
  await check(await add("short", png), 404);
  await check(await remove(request(files + "&fileId=" + pic.id, student, "DELETE"), ctx), 404);
  await check(await start(startRequest(), ctx), 409);
  let card = (await check(await list(request("/api/panel/exams", student)), 200)).exams[0];
  assert.equal(card.canStart, false);
  assert.equal(card.attemptCount, 1);
  const attempts = await check(await adminAttempts(request("/api/admin/exams", administrator), ctx), 200);
  assert.equal(attempts[0].answerFiles.length, 2);
  assert.equal("content" in attempts[0].answerFiles[0], false);
  await check(await grade(request("/api/admin/exams", administrator, "PATCH", { attemptId: first.attemptId, grades: { short: 2, essay: 3, choice: 1 } }), ctx), 200);
  assert.equal((await db.examAttempt.findUniqueOrThrow({ where: { id: first.attemptId } })).score, 6);

  // Editing/reordering existing questions must not invalidate the IDs in historical answers.
  const edited = await check(await editQuestions(request("/api/admin/exams", administrator, "PUT", { questions: [
    { id: "essay", type: "essay", text: "Edited essay", points: 3, options: {}, answer: {} },
    { id: "short", type: "short_answer", text: "Edited short", points: 2, options: {}, answer: { accepted: ["x"] } },
    { id: "choice", type: "multiple_choice", text: "Choice", points: 1, options: { options: ["A", "B"] }, answer: { answer: 0 } }
  ] }), ctx), 200);
  assert.deepEqual(edited.questions.map((q: { id: string }) => q.id), ["essay", "short", "choice"]);
  assert.equal((await read(pic.id, teacher)).status, 200);

  await db.exam.update({ where: { id: exam.id }, data: { maxAttempts: 2 } });
  const next = await check(await start(startRequest(), ctx), 200);
  assert.notEqual(next.attemptId, first.attemptId);
  await check(await submit(request(path + "/submit", student, "POST", { attemptId: next.attemptId, answers: {} }), ctx), 200);
  await check(await start(startRequest(), ctx), 409);
  await check(await start(request(path + "/start", other, "POST", {}), ctx), 200);
  console.log("PASS: exam limits, concurrent start, admin settings, private uploads, file validation, deletion, manual grading and independent users.");
} finally {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
}
