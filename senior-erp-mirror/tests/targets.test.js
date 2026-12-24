const test = require("node:test");
const assert = require("node:assert");
const { targetOf, targetDb } = require("../src/targets");

const env = { ERP_DB_NAME: "coralbiogreens", ERP_DB_USER: "citire", ERP_DB_PASSWORD: "x" };

test("a request without a company reads Coral", () => {
  assert.strictEqual(targetOf({ sql: "SELECT 1" }), "coral");
  assert.deepStrictEqual(targetDb("coral", env), { database: "coralbiogreens", user: "citire", password: "x" });
});

test("LRD uses its own database and user", () => {
  assert.strictEqual(targetOf({ firma: "LRD" }), "lrd");
  assert.deepStrictEqual(targetDb("lrd", { ...env, LRD_DB_NAME: "lrd", LRD_DB_USER: "u", LRD_DB_PASSWORD: "p" }), { database: "lrd", user: "u", password: "p" });
});

test("LRD without its own settings never falls back to the Coral database", () => {
  assert.throws(() => targetDb("lrd", env), /nu este configurata/);
  assert.throws(() => targetDb("lrd", { ...env, LRD_DB_NAME: "lrd", LRD_DB_USER: "u" }), /nu este configurata/);
});

test("an unknown company is refused", () => {
  assert.throws(() => targetOf({ firma: "alta" }), /necunoscuta/);
});
