// 有赞零售小程序凭证抓取 + 自动更新 v12（2026-12-22）
// 匹配 retail-uic / retail-passport 明文请求：URL 参数 access_token/app_id/kdt_id
// + 请求头 extra-data（含 sid/uuid）。填了插件参数 secret 时凭证变化自动提交
// 服务器更新每日签到脚本配置；没填 secret 退回手动模式，通知点击复制。
// 通知策略：access_token（长期凭证）变化或提交失败才通知；
// extra-data/sid 单独变化静默更新。
(function () {
  var ENDPOINT = "https://dns.shuaiyang.wang/youzan-token-update";
  function done() { $done({}); }
  try {
    var url = ($request && $request.url) || "";
    function qparam(name) {
      var m = url.match(new RegExp("[?&]" + name + "=([^&]+)"));
      return m ? decodeURIComponent(m[1]) : "";
    }
    var token = qparam("access_token");
    var appId = qparam("app_id");
    var kdtId = qparam("kdt_id");
    var headers = ($request && $request.headers) || {};
    var extraRaw = "";
    var keys = Object.keys(headers);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === "extra-data" && headers[keys[i]]) {
        extraRaw = String(headers[keys[i]]);
        break;
      }
    }
    if (!token || !extraRaw) {
      console.log("[YouzanToken] credential not found token=" + !!token + " extra=" + !!extraRaw);
      return done();
    }
    // 规范化 extra-data：只留稳定字段，去掉每次都变的 ftime，避免误判变化
    var extra = extraRaw, sid = "";
    try {
      var ed = JSON.parse(extraRaw);
      sid = String(ed.sid || "");
      var keep = {};
      ["sid", "version", "clientType", "client", "bizEnv", "uuid"].forEach(function (k) {
        if (ed[k] !== undefined && ed[k] !== "") keep[k] = ed[k];
      });
      extra = JSON.stringify(keep);
    } catch (e) {}
    var credId = token + "|" + sid;
    var secret = "";
    try {
      if (typeof $argument === "object" && $argument && $argument.secret) {
        secret = String($argument.secret).trim();
      }
    } catch (e) {}
    var key = "youzan_cred", timeKey = "youzan_cred_notify_at",
        sentKey = "youzan_cred_sent", lockKey = "youzan_cred_submit_lock";
    var old = $persistentStore.read(key);
    var sent = $persistentStore.read(sentKey);
    var last = parseInt($persistentStore.read(timeKey) || "0", 10);
    var now = Date.now();
    var changed = old !== credId;
    var prevToken = (sent || old || "").split("|")[0];
    var longChanged = !prevToken || prevToken !== token;
    $persistentStore.write(credId, key);
    console.log("[YouzanToken] credential found tokenLen=" + token.length +
      " extraLen=" + extra.length + " changed=" + changed +
      " longChanged=" + longChanged + " secret=" + (secret ? "set" : "empty"));

    if (secret && sent !== credId) {
      var h = 5381; for (var j = 0; j < credId.length; j++) h = ((h << 5) + h + credId.charCodeAt(j)) >>> 0;
      var credHash = h.toString(16);
      var lock = ($persistentStore.read(lockKey) || "").split("|");
      if (lock[0] === credHash && now - parseInt(lock[1] || "0", 10) < 10 * 60 * 1000) {
        console.log("[YouzanToken] duplicate within lock window, skip");
        return done();
      }
      // 先占位再提交：锁和 sent 都在提交前写入，并发实例直接跳过；失败时在回调里清除以便重试
      $persistentStore.write(credHash + "|" + now, lockKey);
      $persistentStore.write(credId, sentKey);
      $httpClient.post({
        url: ENDPOINT,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: token, extra_data: extra,
          app_id: appId, kdt_id: kdtId, secret: secret
        }),
        timeout: 25000
      }, function (err, resp, data) {
        var ok = false, changedOnServer = false;
        try {
          var r = JSON.parse(data || "{}");
          ok = !!r.ok;
          changedOnServer = !!r.changed;
        } catch (e) {}
        console.log("[YouzanToken] submit err=" + (err || "none") +
          " status=" + (resp ? resp.status : "?") + " ok=" + ok);
        if (ok) {
          // 成功后保留锁作为去重记录（10 分钟窗口），不清除
          $persistentStore.write(credId, sentKey);
          $persistentStore.write(String(Date.now()), timeKey);
          if (changedOnServer && longChanged) {
            $notification.post("有赞签到凭证已自动更新",
              "access_token 已变化，服务器签到配置已换新凭证",
              "打开小程序即自动续期，无需手动复制",
              { clipboard: token, openUrl: "loon://" });
          } else if (changedOnServer) {
            console.log("[YouzanToken] extra-data only changed, silent update");
          } else {
            console.log("[YouzanToken] already latest on server, silent");
          }
        } else {
          $persistentStore.write("", lockKey);
          $persistentStore.write("", sentKey);
          $notification.post("有赞签到凭证自动更新失败",
            "点击通知复制 access_token 手动处理",
            token,
            { clipboard: token, openUrl: "loon://" });
        }
        done();
      });
      return;
    }

    if (secret && sent === credId) {
      console.log("[YouzanToken] already submitted, skip");
      return done();
    }

    if (longChanged && (changed || now - last >= 60 * 1000)) {
      $persistentStore.write(String(now), timeKey);
      $notification.post("有赞签到凭证", "点击通知复制 access_token", token,
        { clipboard: token, openUrl: "loon://" });
      console.log("[YouzanToken] notification posted (manual mode)");
    }
    done();
  } catch (e) {
    console.log("[YouzanToken] error: " + (e && e.message ? e.message : e));
    done();
  }
})();
