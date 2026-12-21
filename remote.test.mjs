import { test } from "node:test";
import assert from "node:assert/strict";
import https from "node:https";
import { Script } from "node:vm";
import { startRemote } from "./remote.mjs";

test("LAN HTTPS, one-use pairing, scoped controls and revocation", async (t) => {
  const calls = [];
  const core = {
    async call(action, p) {
      calls.push([action, p]);
      assert.equal(p.roomId, "group");
      if (action === "state")
        return {
          rooms: [
            { id: "group", name: "群", members: ["a"], roots: ["secret"] },
            { id: "other", name: "secret" },
          ],
          members: [
            { id: "a", name: "甲", system: "secret" },
            { id: "b", name: "secret" },
          ],
          accounts: [{ key: "secret" }],
          logs: ["secret"],
          active: [{ roomId: "other", status: "secret" }],
          messages: [
            { roomId: "group", author: "a", text: "收到" },
            { roomId: "group", text: "secret", revoked: true },
            { roomId: "other", text: "secret" },
          ],
          tasks: [
            { roomId: "group", title: "工作", memory: "secret" },
            { roomId: "other", title: "secret" },
          ],
        };
      if (action === "files.history")
        return [{ id: "1", state: "pending", path: "app.js", root: "secret" }];
      if (action === "files.diff") {
        if (p.id !== "1") throw Error("secret");
        return {
          id: "1",
          path: "app.js",
          root: "D:/secret/my-project",
          state: "pending",
          changes: [{ value: "a" }],
        };
      }
    },
  };
  let remote;
  try {
    remote = await startRemote(core, "group");
  } catch (e) {
    if (e.message.includes("未找到局域网")) return t.skip(e.message);
    throw e;
  }
  t.after(() => remote.close());
  const { url, fingerprint, code } = remote;
  let token = "";
  const send = (data, origin = url) =>
    new Promise((resolve, reject) => {
      const req = https.request(
        url + (data ? "/control" : "/"),
        {
          agent: false,
          method: data ? "POST" : "GET",
          rejectUnauthorized: false,
          headers: {
            origin,
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
        },
        (res) => {
          let text = "";
          res
            .setEncoding("utf8")
            .on("data", (s) => (text += s))
            .on("end", () => resolve({ status: res.statusCode, text }));
        },
      );
      req.on("error", reject);
      req.on("socket", (socket) =>
        socket.once("secureConnect", () => {
          if (socket.getPeerCertificate().fingerprint256 !== fingerprint)
            return req.destroy(Error("certificate mismatch"));
          req.end(JSON.stringify(data));
        }),
      );
    });
  const page = await send();
  assert.equal(page.status, 200);
  assert(!page.text.includes(code));
  new Script(page.text.match(/<script[^>]*>([\s\S]+)<\/script>/)[1]);
  assert.equal((await send({ action: "state" })).status, 403);
  assert.equal(
    (await send({ action: "pair", code }, "https://example.org")).status,
    403,
  );
  assert.equal((await send({ action: "pair", code: "wrong" })).status, 403);
  token = JSON.parse((await send({ action: "pair", code })).text).token;
  assert(token);
  assert.equal((await send({ action: "pair", code })).status, 403);
  for (const action of ["state", "pending", "diff"]) {
    const res = await send({ action, id: "1" });
    assert.equal(res.status, 200);
    assert(!res.text.includes("secret"));
  }
  for (const action of [
    "account",
    "blob",
    "files.read",
    "room",
    "login",
    "member",
    "check",
  ]) {
    assert.equal((await send({ action })).status, 403);
  }
  const invalid = await send({ action: "approve", id: "other" });
  assert.equal(invalid.status, 400);
  assert(!invalid.text.includes("secret"));
  for (const action of ["pause", "stop", "send", "approve", "reject"]) {
    const res = await send({
      action,
      roomId: "other",
      global: true,
      id: "1",
      text: "@[a] hello",
      paused: true,
      attachments: ["secret"],
    });
    assert.equal(res.status, 200);
    const [name, p] = calls.at(-1);
    assert.equal(
      name,
      ["approve", "reject"].includes(action) ? "files." + action : action,
    );
    assert(!p.global && !p.attachments);
    if (action === "stop") assert.deepEqual(p, { roomId: "group" });
  }
  remote.close();
  await assert.rejects(send({ action: "state" }));
});
