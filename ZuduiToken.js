// 组了个队 token 抓取 + 自动更新 v10（2026-12-21）
// 填了插件参数 secret：token 变化时 POST 到服务器自动更新发布凭证
// 没填 secret：退回手动模式，发通知点击复制 token
(function () {
  var ENDPOINT = "https://dns.shuaiyang.wang/zudui-token-update";
  function done() { $done({}); }
  try {
    var headers = $request.headers || {};
    var token = null, uid = null;
    Object.keys(headers).forEach(function (k) {
      var lk = k.toLowerCase();
      if (lk === "token" && headers[k]) token = String(headers[k]).trim();
      if (lk === "uid" && headers[k]) uid = String(headers[k]).trim();
    });
    if (!token || !uid) {
      console.log("[ZuduiToken] token/uid not found");
      return done();
    }
    var secret = "";
    try {
      if (typeof $argument === "object" && $argument && $argument.secret) {
        secret = String($argument.secret).trim();
      }
    } catch (e) {}
    var cred = token + "|" + uid;
    var key = "zudui_cred", sentKey = "zudui_cred_sent", lockKey = "zudui_submit_lock";
    var old = $persistentStore.read(key);
    var sent = $persistentStore.read(sentKey);
    var changed = old !== cred;
    $persistentStore.write(cred, key);
    console.log("[ZuduiToken] token found len=" + token.length + " uid_len=" + uid.length +
      " changed=" + changed + " secret=" + (secret ? "set" : "empty") +
      " sent_match=" + (sent === cred));

    if (secret && sent !== cred) {
      var h = 5381;
      for (var j = 0; j < cred.length; j++) h = ((h << 5) + h + cred.charCodeAt(j)) >>> 0;
      var credHash = h.toString(16);
      var now = Date.now();
      var lock = ($persistentStore.read(lockKey) || "").split("|");
      if (lock[0] === credHash && now - parseInt(lock[1] || "0", 10) < 10 * 60 * 1000) {
        console.log("[ZuduiToken] duplicate within lock window, skip");
        return done();
      }
      $persistentStore.write(credHash + "|" + now, lockKey);
      console.log("[ZuduiToken] submit start");
      $httpClient.post({
        url: ENDPOINT,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token, uid: uid, secret: secret }),
        timeout: 25000
      }, function (err, resp, data) {
        var ok = false, changedOnServer = false;
        try {
          var r = JSON.parse(data || "{}");
          ok = !!r.ok;
          changedOnServer = !!r.changed;
        } catch (e) {}
        console.log("[ZuduiToken] submit err=" + (err || "none") +
          " status=" + (resp ? resp.status : "?") + " ok=" + ok);
        if (ok) {
          $persistentStore.write(cred, sentKey);
          if (changedOnServer) {
            $notification.post("组了个队 token 已自动更新",
              "服务器发布凭证已换新",
              "打开小程序即自动续期，无需手动复制",
              { clipboard: token, openUrl: "loon://" });
          } else {
            console.log("[ZuduiToken] already latest on server, silent");
          }
        } else {
          $persistentStore.write("", lockKey);
          $notification.post("组了个队 token 更新失败",
            "点击通知复制 token",
            token,
            { clipboard: token, openUrl: "loon://" });
        }
        done();
      });
      return;
    }

    if (!secret && changed) {
      $notification.post("组了个队 token 已抓取",
        "点击通知复制 token",
        token,
        { clipboard: token, openUrl: "loon://" });
    }
    done();
  } catch (e) {
    console.log("[ZuduiToken] error " + e);
    done();
  }
})();
