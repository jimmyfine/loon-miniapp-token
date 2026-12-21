// 乐享回收 token 抓取 v3
// 点击通知复制 token（clipboard + openUrl 兜底）；日志含调试信息（不含 token 全文）
(function () {
  try {
    var headers = $request.headers || {};
    var keys = Object.keys(headers);
    console.log("[LexiangToken] url=" + $request.url + " headers=" + keys.join(","));
    var token = null, from = "";
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === "token" && headers[keys[i]]) { token = String(headers[keys[i]]).trim(); from = "header:" + keys[i]; break; }
    }
    if (!token) {
      var m = ($request.url || "").match(/[?&]token=([^&#]+)/);
      if (m) { token = decodeURIComponent(m[1]).trim(); from = "query"; }
    }
    console.log("[LexiangToken] token " + (token ? "found len=" + token.length + " from=" + from : "NOT found"));
    if (token && token.length >= 16) {
      var key = "lexiang_token", timeKey = "lexiang_token_notify_at";
      var old = $persistentStore.read(key);
      var last = parseInt($persistentStore.read(timeKey) || "0", 10);
      var now = Date.now();
      if (old !== token || now - last >= 60 * 1000) {
        $persistentStore.write(token, key);
        $persistentStore.write(String(now), timeKey);
        $notification.post(
          "乐享回收 token",
          "点击通知复制 token",
          token,
          { clipboard: token, openUrl: "loon://" }
        );
        console.log("[LexiangToken] notification posted, changed=" + (old !== token));
      } else {
        console.log("[LexiangToken] same token, throttled");
      }
    }
  } catch (e) {
    console.log("[LexiangToken] error: " + (e && e.message ? e.message : e));
  }
  $done({});
})();
