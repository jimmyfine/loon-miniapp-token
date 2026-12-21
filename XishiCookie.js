// 惜食魔法袋 cookie 抓取 + 自动更新 v11（2026-12-21）
// 填了插件参数 secret：cookie 变化时 POST 到服务器自动更新监控
// 没填 secret：退回手动模式，发通知点击复制 cookie
// 通知策略：GSESSIONID 每次打开都变，单独变化静默更新不通知；
// 只有 USERTGC（长期票据）变化或提交失败才通知
(function () {
  var ENDPOINT = "https://dns.shuaiyang.wang/xishi-cookie-update";
  function done() { $done({}); }
  try {
    var headers = $request.headers || {};
    var keys = Object.keys(headers);
    var cookie = null, gsession = null, usertgc = null;
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === "cookie" && headers[keys[i]]) {
        var raw = headers[keys[i]];
        var g = raw.match(/GSESSIONID=([0-9a-fA-F-]{36})/);
        var u = raw.match(/USERTGC=([0-9a-fA-F]{32})/);
        if (g && u) { gsession = g[1]; usertgc = u[1]; cookie = "GSESSIONID=" + g[1] + "; USERTGC=" + u[1]; }
        break;
      }
    }
    if (!cookie) {
      console.log("[XishiCookie] cookie not found");
      return done();
    }
    var secret = "";
    try {
      if (typeof $argument === "object" && $argument && $argument.secret) {
        secret = String($argument.secret).trim();
      }
    } catch (e) {}
    var key = "xishi_cookie", timeKey = "xishi_cookie_notify_at",
        sentKey = "xishi_cookie_sent", lockKey = "xishi_cookie_submit_lock";
    var old = $persistentStore.read(key);
    var sent = $persistentStore.read(sentKey);
    var last = parseInt($persistentStore.read(timeKey) || "0", 10);
    var now = Date.now();
    var changed = old !== cookie;
    var oldU = null;
    var prevForU = sent || old;
    if (prevForU) { var m = String(prevForU).match(/USERTGC=([0-9a-fA-F]{32})/); if (m) oldU = m[1]; }
    var longChanged = !oldU || oldU !== usertgc;
    $persistentStore.write(cookie, key);
    console.log("[XishiCookie] cookie found len=" + cookie.length +
      " changed=" + changed + " longChanged=" + longChanged + " secret=" + (secret ? "set" : "empty"));

    if (secret && sent !== cookie) {
      var h = 5381; for (var j = 0; j < cookie.length; j++) h = ((h << 5) + h + cookie.charCodeAt(j)) >>> 0;
      var credHash = h.toString(16);
      var lock = ($persistentStore.read(lockKey) || "").split("|");
      if (lock[0] === credHash && now - parseInt(lock[1] || "0", 10) < 10 * 60 * 1000) {
        console.log("[XishiCookie] duplicate within lock window, skip");
        return done();
      }
      // 先占位再提交：锁和 sent 都在提交前写入，并发实例直接跳过；失败时在回调里清除以便重试
      $persistentStore.write(credHash + "|" + now, lockKey);
      $persistentStore.write(cookie, sentKey);
      $httpClient.post({
        url: ENDPOINT,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookie: cookie, secret: secret }),
        timeout: 25000
      }, function (err, resp, data) {
        var ok = false, changedOnServer = false;
        try {
          var r = JSON.parse(data || "{}");
          ok = !!r.ok;
          changedOnServer = !!r.changed;
        } catch (e) {}
        console.log("[XishiCookie] submit err=" + (err || "none") +
          " status=" + (resp ? resp.status : "?") + " ok=" + ok);
        if (ok) {
          // 成功后保留锁作为去重记录（10 分钟窗口），不清除
          $persistentStore.write(cookie, sentKey);
          $persistentStore.write(String(Date.now()), timeKey);
          if (changedOnServer && longChanged) {
            $notification.post("惜食魔法袋 cookie 已自动更新",
              "长期票据已变化，服务器监控已换新 cookie",
              "打开小程序即自动续期，无需手动复制",
              { clipboard: cookie, openUrl: "loon://" });
          } else if (changedOnServer) {
            console.log("[XishiCookie] GSESSIONID only changed, silent update");
          } else {
            console.log("[XishiCookie] already latest on server, silent");
          }
        } else {
          $persistentStore.write("", lockKey);
          $persistentStore.write("", sentKey);
          $notification.post("惜食魔法袋 cookie 自动更新失败",
            "点击通知复制 cookie 手动处理",
            cookie,
            { clipboard: cookie, openUrl: "loon://" });
        }
        done();
      });
      return;
    }

    if (secret && sent === cookie) {
      console.log("[XishiCookie] already submitted, skip");
      return done();
    }

    if (longChanged && (changed || now - last >= 60 * 1000)) {
      $persistentStore.write(String(now), timeKey);
      $notification.post("惜食魔法袋 cookie", "点击通知复制 cookie", cookie,
        { clipboard: cookie, openUrl: "loon://" });
      console.log("[XishiCookie] notification posted (manual mode)");
    }
    done();
  } catch (e) {
    console.log("[XishiCookie] error: " + (e && e.message ? e.message : e));
    done();
  }
})();
