// 乐享回收 token 抓取 + 自动更新 v8（2026-12-21）
// 填了插件参数 secret：token 变化时 POST 到服务器自动更新监控，成功/失败发通知
// 没填 secret：退回手动模式，发通知点击复制 token
(function () {
  var ENDPOINT = "https://dns.shuaiyang.wang/lexiang-token-update";
  function done() { $done({}); }
  try {
    var headers = $request.headers || {};
    var keys = Object.keys(headers);
    var token = null;
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === "token" && headers[keys[i]]) {
        token = String(headers[keys[i]]).trim();
        break;
      }
    }
    if (!token) {
      var m = ($request.url || "").match(/[?&]token=([^&#]+)/);
      if (m) token = decodeURIComponent(m[1]).trim();
    }
    if (!token || token.length < 16) {
      console.log("[LexiangToken] token not found");
      return done();
    }
    var secret = "";
    try {
      if (typeof $argument === "object" && $argument && $argument.secret) {
        secret = String($argument.secret).trim().trim();
      }
    } catch (e) {}
    var key = "lexiang_token", timeKey = "lexiang_token_notify_at", sentKey = "lexiang_token_sent", lockKey = "lexiang_token_submit_lock";
    var old = $persistentStore.read(key);
    var sent = $persistentStore.read(sentKey);
    var last = parseInt($persistentStore.read(timeKey) || "0", 10);
    var now = Date.now();
    var changed = old !== token;
    $persistentStore.write(token, key);
    console.log("[LexiangToken] token found len=" + token.length +
      " changed=" + changed + " secret=" + (secret ? "set" : "empty"));

    if (secret && sent !== token) {
      // 防并发：多个请求同时触发时，只有拿到锁的那个提交，其余直接跳过
      var h = 5381; for (var j = 0; j < token.length; j++) h = ((h << 5) + h + token.charCodeAt(j)) >>> 0;
      var credHash = h.toString(16);
      var lock = ($persistentStore.read(lockKey) || "").split("|");
      if (lock[0] === credHash && now - parseInt(lock[1] || "0", 10) < 10 * 60 * 1000) {
        console.log("[LexiangToken] duplicate within lock window, skip");
        return done();
      }
      // 先占位再提交：锁和 sent 都在提交前写入，并发实例直接跳过；失败时在回调里清除以便重试
      $persistentStore.write(credHash + "|" + now, lockKey);
      $persistentStore.write(token, sentKey);
      // 自动提交：同一 token 只提交一次，失败下次打开小程序重试
      $httpClient.post({
        url: ENDPOINT,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token, secret: secret }),
        timeout: 25000
      }, function (err, resp, data) {
        var ok = false, changedOnServer = false;
        try {
          var r = JSON.parse(data || "{}");
          ok = !!r.ok;
          changedOnServer = !!r.changed;
        } catch (e) {}
        console.log("[LexiangToken] submit err=" + (err || "none") +
          " status=" + (resp ? resp.status : "?") + " ok=" + ok);
        if (ok) {
          // 成功后保留锁作为去重记录（10 分钟窗口），不清除
          $persistentStore.write(token, sentKey);
          $persistentStore.write(String(Date.now()), timeKey);
          // 只在 token 真正变化时通知；服务器已是最新则静默
          if (changedOnServer) {
            $notification.post("乐享回收 token 已自动更新",
              "服务器监控已换新 token",
              "打开小程序即自动续期，无需手动复制",
              { clipboard: token, openUrl: "loon://" });
          } else {
            console.log("[LexiangToken] already latest on server, silent");
          }
        } else {
          $persistentStore.write("", lockKey);
          $persistentStore.write("", sentKey);
          $notification.post("乐享回收 token 自动更新失败",
            "点击通知复制 token 手动处理",
            token,
            { clipboard: token, openUrl: "loon://" });
        }
        done();
      });
      return;
    }

    if (secret && sent === token) {
      console.log("[LexiangToken] already submitted, skip");
      return done();
    }

    // 手动模式：变化或距上次通知超过 1 分钟才通知
    if (changed || now - last >= 60 * 1000) {
      $persistentStore.write(String(now), timeKey);
      $notification.post("乐享回收 token", "点击通知复制 token", token,
        { clipboard: token, openUrl: "loon://" });
      console.log("[LexiangToken] notification posted (manual mode)");
    }
    done();
  } catch (e) {
    console.log("[LexiangToken] error: " + (e && e.message ? e.message : e));
    done();
  }
})();
