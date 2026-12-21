// 乐享回收 token 抓取
// 打开乐享回收小程序时，接口请求会携带 token（请求头或 query 参数）
// 点击通知复制 token；token 变化立即通知，相同 token 10 分钟内只通知一次
(function () {
  try {
    var headers = $request.headers || {};
    var token = null;
    for (var k in headers) {
      if (k.toLowerCase() === "token" && headers[k]) { token = String(headers[k]).trim(); break; }
    }
    if (!token) {
      var m = ($request.url || "").match(/[?&]token=([^&#]+)/);
      if (m) token = decodeURIComponent(m[1]).trim();
    }
    if (token && token.length >= 16) {
      var key = "lexiang_token";
      var timeKey = "lexiang_token_notify_at";
      var old = $persistentStore.read(key);
      var last = parseInt($persistentStore.read(timeKey) || "0", 10);
      var now = Date.now();
      if (old !== token || now - last >= 10 * 60 * 1000) {
        $persistentStore.write(token, key);
        $persistentStore.write(String(now), timeKey);
        $notification.post(
          "乐享回收 token",
          old !== token ? "token 已更新，点击通知复制" : "点击通知复制 token",
          token,
          { clipboard: token }
        );
      }
    }
  } catch (e) {}
  $done({});
})();
