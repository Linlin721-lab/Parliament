import test from "node:test";
import assert from "node:assert/strict";
import { createAlerts } from "./alerts.mjs";
test("消息提示合并连响，跨群未读及免打扰，读完恢复图标", async (t) => {
  let time = 0,
    sounds = 0,
    icon,
    tip,
    flash;
  const alerts = createAlerts({
    tray: { setImage: (v) => (icon = v), setToolTip: (v) => (tip = v) },
    win: {
      isDestroyed: () => false,
      isFocused: () => false,
      isVisible: () => true,
      flashFrame: (v) => (flash = v),
    },
    normal: "normal",
    highlight: "alert",
    clock: () => time,
    play: () => sounds++,
  });
  t.after(() => alerts.stop());
  alerts.incoming();
  alerts.incoming();
  time = 1700;
  alerts.incoming();
  assert.equal(sounds, 2);
  alerts.sync([{ unread: 2 }, { unread: 1 }, { quiet: true, unread: 8 }]);
  assert.match(tip, /3 条/);
  assert.equal(icon, "alert");
  assert.equal(flash, true);
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(icon, "normal");
  alerts.sync([{ unread: 1 }]);
  assert.match(tip, /1 条/);
  alerts.sync([{ unread: 0 }, { quiet: true, unread: 2 }]);
  assert.equal(icon, "normal");
  assert.equal(flash, false);
});
