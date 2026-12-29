// Quantumult X 适配版：由 Loon 版 ytm_bilingual_lyrics.js 适配（$task.fetch / $prefs / bodyBytes）
// 未经 QX 真机验证；逻辑与 Loon 版一致：get_panel 歌词逐行机翻，原文在上、译文在下。
var $httpClient = {
  get: function (req, cb) { $task.fetch({ url: req.url, method: "GET", headers: req.headers || {} }).then(function (r) { cb(null, { status: r.statusCode }, r.body); }, function (e) { cb(String(e && e.error || e), null, null); }); },
  post: function (req, cb) { $task.fetch({ url: req.url, method: "POST", headers: req.headers || {}, body: req.body }).then(function (r) { cb(null, { status: r.statusCode }, r.body); }, function (e) { cb(String(e && e.error || e), null, null); }); }
};
var $persistentStore = {
  read: function (k) { return $prefs.valueForKey(k); },
  write: function (v, k) { return $prefs.setValueForKey(v, k); }
};
// YouTube Music 双语歌词：拦截 get_panel 歌词面板响应（music_watch_lyrics_panel）
// 歌词行位于 protobuf 深层：容器消息含多个 field1 行包装 {1: 文本}
// 逐行翻译为中文，拼成「原文\n译文」写回，其余字节原样保留。
(function () {
  var body = $response.bodyBytes || $response.body;
  if (!body || body.length === 0) { $done({}); return; }
  var bytes = body instanceof Uint8Array ? body : new Uint8Array(body);

  function readVarint(b, i) {
    var result = 0, shift = 0;
    while (i < b.length) {
      var x = b[i++];
      result += (x & 0x7f) * Math.pow(2, shift);
      if (!(x & 0x80)) return [result, i];
      shift += 7;
      if (shift > 63) return null;
    }
    return null;
  }
  function encodeVarint(n) {
    var out = [];
    while (n >= 128) { out.push((n % 128) | 0x80); n = Math.floor(n / 128); }
    out.push(n);
    return out;
  }
  // 解析一层字段，返回 [{fn, wt, start, end, valueStart, value}] 或 null
  function parseFields(b) {
    var fields = [], i = 0;
    while (i < b.length) {
      var start = i;
      var t = readVarint(b, i); if (!t) return null;
      var tag = t[0]; i = t[1];
      var fn = Math.floor(tag / 8), wt = tag % 8;
      if (fn === 0) return null;
      if (wt === 0) {
        var v = readVarint(b, i); if (!v) return null;
        fields.push({ fn: fn, wt: wt, start: start, end: v[1], value: v[0] });
        i = v[1];
      } else if (wt === 2) {
        var l = readVarint(b, i); if (!l) return null;
        var len = l[0]; i = l[1];
        if (i + len > b.length) return null;
        fields.push({ fn: fn, wt: wt, start: start, end: i + len, valueStart: i, value: b.subarray(i, i + len) });
        i += len;
      } else if (wt === 5) {
        if (i + 4 > b.length) return null;
        fields.push({ fn: fn, wt: wt, start: start, end: i + 4, value: b.subarray(i, i + 4) });
        i += 4;
      } else if (wt === 1) {
        if (i + 8 > b.length) return null;
        fields.push({ fn: fn, wt: wt, start: start, end: i + 8, value: b.subarray(i, i + 8) });
        i += 8;
      } else return null;
    }
    return fields;
  }
  // 手写 UTF-8 编解码：Loon 的 JS 环境不一定有 TextDecoder/TextEncoder
  function decodeText(b) {
    var s = "", i = 0;
    while (i < b.length) {
      var c = b[i++];
      if (c < 0x80) {
        if (c < 32 && c !== 10 && c !== 9) return null;
        s += String.fromCharCode(c);
      } else if (c >= 0xc2 && c <= 0xdf) {
        if (i >= b.length) return null;
        var c2 = b[i++];
        if ((c2 & 0xc0) !== 0x80) return null;
        s += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f));
      } else if (c >= 0xe0 && c <= 0xef) {
        if (i + 1 >= b.length) return null;
        var d2 = b[i++], d3 = b[i++];
        if ((d2 & 0xc0) !== 0x80 || (d3 & 0xc0) !== 0x80) return null;
        var cp = ((c & 0x0f) << 12) | ((d2 & 0x3f) << 6) | (d3 & 0x3f);
        if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return null;
        s += String.fromCharCode(cp);
      } else if (c >= 0xf0 && c <= 0xf4) {
        if (i + 2 >= b.length) return null;
        var e2 = b[i++], e3 = b[i++], e4 = b[i++];
        if ((e2 & 0xc0) !== 0x80 || (e3 & 0xc0) !== 0x80 || (e4 & 0xc0) !== 0x80) return null;
        var cp4 = ((c & 0x07) << 18) | ((e2 & 0x3f) << 12) | ((e3 & 0x3f) << 6) | (e4 & 0x3f);
        if (cp4 < 0x10000 || cp4 > 0x10ffff) return null;
        cp4 -= 0x10000;
        s += String.fromCharCode(0xd800 + (cp4 >> 10), 0xdc00 + (cp4 & 0x3ff));
      } else return null;
    }
    return s;
  }
  function encodeText(s) {
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var cp = s.charCodeAt(i);
      if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
        var lo = s.charCodeAt(i + 1);
        if (lo >= 0xdc00 && lo <= 0xdfff) { cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00); i++; }
      }
      if (cp < 0x80) out.push(cp);
      else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
    return new Uint8Array(out);
  }
  function wrapField(fn, payload) {
    var head = encodeVarint(fn * 8 + 2).concat(encodeVarint(payload.length));
    var out = new Uint8Array(head.length + payload.length);
    out.set(head, 0); out.set(payload, head.length);
    return out;
  }
  function concat(parts) {
    var total = 0;
    parts.forEach(function (p) { total += p.length; });
    var out = new Uint8Array(total), off = 0;
    parts.forEach(function (p) { out.set(p, off); off += p.length; });
    return out;
  }

  // 找歌词容器：含 >=5 个 field1 行包装、每行 {1: 文本} 的消息
  function lyricLines(b) {
    var fs = parseFields(b);
    if (!fs) return null;
    var lines = [];
    for (var i = 0; i < fs.length; i++) {
      var f = fs[i];
      if (f.fn !== 1 || f.wt !== 2) continue;
      var inner = parseFields(f.value);
      // 静态歌词行只有 {1:文本}；同步歌词行还有 {2:时间戳} 等字段，一并保留
      if (!inner || inner.length === 0 || inner[0].fn !== 1 || inner[0].wt !== 2) return null;
      var text = decodeText(inner[0].value);
      if (text === null || text.length === 0 || text.length > 300) return null;
      lines.push({ field: f, text: text });
    }
    return lines.length >= 5 ? { fields: fs, lines: lines } : null;
  }

  // 递归定位容器并记录路径，只重建变化的祖先，其余字节原样
  function findContainer(b, depth) {
    if (depth > 12) return null;
    var hit = lyricLines(b);
    if (hit) return { bytes: b, fields: hit.fields, lines: hit.lines, path: [] };
    var fs = parseFields(b);
    if (!fs) return null;
    for (var i = 0; i < fs.length; i++) {
      var f = fs[i];
      if (f.wt !== 2 || f.value.length < 20) continue;
      if (depth === 0 && f.fn !== 2) continue; // 顶层只进 field2，避开 JS bundle
      var sub = findContainer(f.value, depth + 1);
      if (sub) { sub.path.unshift(f); sub.parentBytes = b; sub.parentFields = fs; return sub; }
    }
    return null;
  }

  var found = findContainer(bytes, 0);
  if (!found) { console.log("[双语歌词] 未找到歌词容器，放行"); $done({}); return; }
  var texts = found.lines.map(function (l) { return l.text; });
  if (texts.some(function (t) { return t.indexOf("\n") >= 0; })) {
    console.log("[双语歌词] 已是双语，跳过重复翻译");
    $done({});
    return;
  }
  console.log("[双语歌词] 找到 " + texts.length + " 行歌词，开始翻译");

  // 递归重建：返回新字节或 null（无变化）
  function rebuildFrom(b, depth, translations, state) {
    if (depth > 12) return null;
    var hit = lyricLines(b);
    if (hit) {
      var idx = 0;
      var parts = hit.fields.map(function (f) {
        if (f.fn === 1 && f.wt === 2 && idx < texts.length) {
          var tr = translations[idx], orig = texts[idx]; idx++;
          if (!tr || tr === orig) return b.subarray(f.start, f.end);
          state.changed++;
          var inner = parseFields(f.value);
          var parts2 = [wrapField(1, encodeText(orig + "\n" + tr))];
          for (var k = 1; k < inner.length; k++) {
            parts2.push(f.value.subarray(inner[k].start, inner[k].end));
          }
          return wrapField(1, concat(parts2));
        }
        return b.subarray(f.start, f.end);
      });
      return concat(parts);
    }
    var fs = parseFields(b);
    if (!fs) return null;
    var changed = false;
    var outParts = fs.map(function (f) {
      if (f.wt !== 2 || f.value.length < 20) return b.subarray(f.start, f.end);
      if (depth === 0 && f.fn !== 2) return b.subarray(f.start, f.end);
      var sub = rebuildFrom(f.value, depth + 1, translations, state);
      if (sub) { changed = true; return wrapField(f.fn, sub); }
      return b.subarray(f.start, f.end);
    });
    return changed ? concat(outParts) : null;
  }

  // 插件参数：argument=[{aiKey},{aiModel},{aiBase}]，key 只存手机插件设置，不进仓库
  var aiKey = "", aiModel = "MiniMax-M3.1-Flash", aiBase = "https://api.minimaxi.com/v1";
  try {
    var arg = typeof $argument !== "undefined" ? $argument : null;
    var argDebug = typeof arg + ":keys=" + (arg && typeof arg === "object" ? Object.keys(arg).join("/") : "") + " aiKeyLen=" + (arg && arg.aiKey ? String(arg.aiKey).length : 0) + " aiKeyHead=" + (arg && arg.aiKey ? String(arg.aiKey).slice(0,3) : "");
    try { if (typeof $persistentStore !== "undefined") $persistentStore.write(argDebug, "ytm-lyrics-arg"); } catch (e) {}
    if (typeof arg === "string" && arg) {
      var trimmed = arg.trim();
      if (trimmed.charAt(0) === "{" || trimmed.charAt(0) === "[") { try { arg = JSON.parse(trimmed); } catch (e) {} }
      if (typeof arg === "string") {
        if (arg.indexOf("=") >= 0) {
          var obj = {};
          arg.split(/[&;]/).forEach(function (pair) {
            var i = pair.indexOf("=");
            if (i > 0) obj[pair.slice(0, i).trim()] = decodeURIComponent(pair.slice(i + 1).trim());
          });
          arg = obj;
        } else arg = arg.split(",");
      }
    }
    if (arg && !Array.isArray(arg) && typeof arg === "object") {
      if (arg.aiKey) aiKey = String(arg.aiKey).trim().replace(/^["']|["']$/g, "");
      if (arg.aiModel) aiModel = String(arg.aiModel).trim();
      if (arg.aiBase) aiBase = String(arg.aiBase).trim().replace(/\/$/, "");
    } else if (arg && arg.length >= 1) {
      if (arg[0]) aiKey = String(arg[0]).trim().replace(/^["']|["']$/g, "");
      if (arg[1]) aiModel = String(arg[1]).trim();
      if (arg[2]) aiBase = String(arg[2]).trim().replace(/\/$/, "");
    }
  } catch (e) {}
  aiKey = ""; // AI精修已放弃（App歌词请求8秒超时），只用Google机翻

  // 缓存：译文按歌词哈希存 $persistentStore，上限 500 首，超了挤掉最久没听的
  function hashText(str) {
    var h1 = 5381, h2 = 52711;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 = ((h1 << 5) + h1 + c) >>> 0;
      h2 = ((h2 << 5) + h2 + c) >>> 0;
    }
    return h1.toString(36) + "-" + h2.toString(36) + "-" + str.length;
  }
  var cacheKey = "ytm-lyrics-" + hashText(texts.join("\n"));
  function cacheGet() {
    try {
      if (typeof $persistentStore === "undefined") return null;
      var raw = $persistentStore.read(cacheKey);
      if (!raw) return null;
      var arr = JSON.parse(raw);
      return arr && arr.length === texts.length ? arr : null;
    } catch (e) { return null; }
  }
  function cachePut(translations) {
    try {
      if (typeof $persistentStore === "undefined") return;
      $persistentStore.write(JSON.stringify(translations), cacheKey);
      var idx = [];
      try { idx = JSON.parse($persistentStore.read("ytm-lyrics-index") || "[]"); } catch (e) { idx = []; }
      idx = idx.filter(function (k) { return k !== cacheKey; });
      idx.push(cacheKey);
      while (idx.length > 500) { var old = idx.shift(); $persistentStore.write("", old); }
      $persistentStore.write(JSON.stringify(idx), "ytm-lyrics-index");
    } catch (e) {}
  }
  function deliver(translations, source) {
    var state = { changed: 0 };
    var rebuilt = rebuildFrom(bytes, 0, translations, state);
    if (!rebuilt || state.changed === 0) { $done({}); return false; }
    console.log("[双语歌词] 已合并 " + state.changed + " 行（" + source + "）");
    $done({ bodyBytes: rebuilt.buffer.slice(rebuilt.byteOffset, rebuilt.byteOffset + rebuilt.byteLength) });
    return true;
  }
  // AI 精修与 Google 机翻并行：AI 在 6 秒内回来就直接用 AI 版并缓存，
  // 超时/失败用机翻（脚本交回歌词后后台请求会被掐，不能指望事后缓存）
  function setStatus(msg) {
    try { if (typeof $persistentStore !== "undefined") $persistentStore.write(msg, "ytm-lyrics-last"); } catch (e) {}
    console.log("[双语歌词] " + msg);
  }
  var cached = cacheGet();
  if (cached) { deliver(cached, "AI缓存"); return; }

  var googleResult = null, aiResult = null, aiDone = !aiKey, delivered = false;
  function maybeDeliver(force) {
    if (delivered) return;
    if (aiResult) { delivered = true; cachePut(aiResult); deliver(aiResult, "AI精修"); return; }
    if ((aiDone || force) && googleResult) { delivered = true; deliver(googleResult, "Google机翻"); return; }
    if (force && !googleResult) { delivered = true; setStatus("超时交回原文 aiDone=" + aiDone); $done({}); }
  }
  setTimeout(function () { maybeDeliver(true); }, 5000);

  if (aiKey) {
    var numbered = texts.map(function (t, i) { return (i + 1) + ". " + t; }).join("\n");
    var payload = {
      model: aiModel,
      temperature: 0.3,
      messages: [
        { role: "system", content: "你是歌词翻译。把用户给的带编号歌词逐行译成简体中文，自然贴切、保留语气与意象。严格按原编号逐行输出，每行格式为「编号. 译文」，行数与原文一致，不要解释、不要合并或拆分行。原文已是中文的行原样输出。符号行（如 ♪）原样输出。" },
        { role: "user", content: numbered }
      ]
    };
    var aiAttempt = 0;
    var isAnthropic = aiKey.indexOf("sk-cp-") === 0 || aiBase.indexOf("anthropic") >= 0;
    function aiPost() {
    var req = isAnthropic ? {
      url: "https://api.minimaxi.com/anthropic/v1/messages",
      policy: "DIRECT",
      headers: { "Content-Type": "application/json", "x-api-key": aiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: aiModel, max_tokens: 4096, temperature: 0.3, thinking: { type: "adaptive" }, output_config: { effort: "low" }, system: payload.messages[0].content, messages: [{ role: "user", content: numbered }] })
    } : {
      url: aiBase + "/chat/completions",
      policy: "DIRECT",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + aiKey },
      body: JSON.stringify(payload)
    };
    $httpClient.post(req, function (error, response, data) {
      if (((data && (String(data).indexOf("1302") >= 0 || String(data).indexOf("\"500\"") >= 0)) || error) && aiAttempt < 1) { aiAttempt++; setTimeout(aiPost, 1000 * aiAttempt); return; }
      aiDone = true;
      try {
        if (error || !data) { setStatus("AI精修失败: " + error + " status=" + (response && response.status)); maybeDeliver(false); return; }
        var json = JSON.parse(data);
        var content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
        if (!content && json.content) { content = ""; json.content.forEach(function (b) { if (b && b.type === "text") content += b.text; }); }
        if (!content) { setStatus("AI精修无内容: " + String(data).slice(0, 120)); maybeDeliver(false); return; }
        var out = new Array(texts.length);
        content.split("\n").forEach(function (line) {
          var m = line.match(/^\s*(\d+)\s*[.、:：]\s*(.*)$/);
          if (m) { var n = parseInt(m[1], 10) - 1; if (n >= 0 && n < texts.length) out[n] = m[2].trim(); }
        });
        var filled = 0;
        for (var i = 0; i < texts.length; i++) { if (out[i]) filled++; else out[i] = texts[i]; }
        if (filled >= Math.ceil(texts.length * 0.8)) { aiResult = out; setStatus("AI精修完成 " + filled + "/" + texts.length + " 行"); }
        else setStatus("AI精修行数不足 " + filled + "/" + texts.length);
      } catch (e) { setStatus("AI精修解析失败"); }
      maybeDeliver(false);
    });
    }
    setStatus("AI请求已发 " + new Date().toISOString() + " 行数=" + texts.length);
    aiPost();
  } else setStatus("未填AI Key，只用机翻");

  var query = texts.join("\n");
  // client=gtx 在代理节点 IP 上被 Google 限流(429)，client=it 可用（2026-12-30 真机实测）
  var url = "https://translate.googleapis.com/translate_a/single?client=it&dt=t&dj=1&hl=zh-CN&ie=UTF-8&oe=UTF-8&sl=auto&tl=zh-CN&q=" + encodeURIComponent(query);
  $httpClient.get({ url: url, headers: { "User-Agent": "Mozilla/5.0" } }, function (error, response, data) {
    if (!error && data) {
      try {
        var json = JSON.parse(data), joined = "";
        if (json.sentences) json.sentences.forEach(function (seg) { if (seg && seg.trans) joined += seg.trans; });
        else json[0].forEach(function (seg) { if (seg && seg[0]) joined += seg[0]; });
        googleResult = joined.split("\n");
      } catch (e) { console.log("[双语歌词] 机翻解析失败"); }
    } else console.log("[双语歌词] 机翻请求失败: " + error);
    maybeDeliver(false);
    // 机翻已回来就最多再等 AI 2 秒，保证译文先显示出来
    setTimeout(function () { maybeDeliver(true); }, 4000);
  });
})();
