// 乐享回收 token 抓取
// 打开乐享回收小程序时，接口请求会携带 token（请求头或 query 参数）
// token 变化时发 Loon 通知，相同不重复通知
(function () {
  try {
    var headers = $request.headers || {};
    var token = null;
    for (var k in headers) {
      if (k.toLowerCase() === "token" && headers[k]) { token = String(headers[k]).trim(); break; }
    }
    if (!token) {
      var m = ($request.url || "").match(/[?&]token=([^&]+)/i);
      if (m) token = decodeURIComponent(m[1]).trim();
    }
    if (token && token.length >= 16) {
      var key = "lexiang_token";
      var old = $persistentStore.read(key);
      if (old !== token) {
        $persistentStore.write(token, key);
        $notification.post("乐享回收 token 已更新", "长按通知复制 token", token);
      }
    }
  } catch (e) {}
  $done({});
})();
