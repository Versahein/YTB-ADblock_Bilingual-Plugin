// YouTube Music 无歌词时伪造歌词按钮：next 响应操作栏缺 music-lyrics-button 时克隆模板插入
(function () {
  var body = $response.body;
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


  function contains(b, s) {
    var needle = encodeText(s);
    outer: for (var i = 0; i + needle.length <= b.length; i++) {
      for (var j = 0; j < needle.length; j++) if (b[i+j] !== needle[j]) continue outer;
      return true;
    }
    return false;
  }
  function b64decode(s) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var c = chars.indexOf(s[i]); if (c < 0) continue;
      buf = (buf << 6) | c; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return new Uint8Array(out);
  }
  var BTN = b64decode("Uu4D+pfk3g3nAxIneW91dHViZV9vdXRsaW5lX2V4cGVyaW1lbnRhbC9xdW90ZV8yNHB0GgbmrYzor40itQKyrcmGBa4CEiEIIRDwWyITCK7mjp28+ZgDFZf0TAIdgowwKsoBBIyeueCS24ORBIQCUh4IARoaUEFtdXNpY193YXRjaF9seXJpY3NfcGFuZWxa4QEKvgHSroORBLcBEi3izIORBCcKCCIG5q2M6K+NYhsIIhDTjQQiEwiu5o6dvPmYAxWX9EwCHYKMMCoo/uYFMAGSAR4IARoaUEFtdXNpY193YXRjaF9seXJpY3NfcGFuZWygAQGoAgTKAlhFanRaVkUxZlYwRlVRMGhmVUVGSFJWOUZUa2RCUjBWTlJVNVVYMUJCVGtWTVgwSkJRMHRIVWs5VlRrUmZRMDlNVDFKZlJVNVVTVlJaWDB0RldTRDlBeWdCGh5pZ3NSQ2c5MFgzTkpRM2RzUjJFNGVVbFpMVEklM0QqBuatjOivjTgJQhoIIRDwWyITCK7mjp28+ZgDFZf0TAIdgowwKlgFaAFwAdIBG5LP1a4JFQoTbXVzaWMtbHlyaWNzLWJ1dHRvbuABAegBAbo+KwoaCCEQ8FsiEwiu5o6dvPmYAxWX9EwCHYKMMCoiAggMOgkIwZYPENS2wSA=");
  if (contains(bytes, "music-lyrics-button")) { $done({}); return; }
  var inserted = false;
  function rebuild(b, depth) {
    if (depth > 14 || inserted) return null;
    var fs = parseFields(b); if (!fs) return null;
    var entries = fs.filter(function(f){ return f.fn === 4 && f.wt === 2; });
    var isBar = entries.length >= 4 && entries.some(function(f){ return contains(f.value, "thumb_up"); }) && entries.some(function(f){ return contains(f.value, "playlist_add"); });
    if (isBar) {
      inserted = true;
      var parts = [], doneIns = false;
      fs.forEach(function(f) {
        parts.push(b.subarray(f.start, f.end));
        if (!doneIns && f.fn === 4) { parts.push(wrapField(4, BTN)); doneIns = true; }
      });
      return concat(parts);
    }
    var changed = false;
    var out = fs.map(function(f) {
      if (f.wt !== 2 || f.value.length < 50) return b.subarray(f.start, f.end);
      var sub = rebuild(f.value, depth + 1);
      if (sub) { changed = true; return wrapField(f.fn, sub); }
      return b.subarray(f.start, f.end);
    });
    return changed ? concat(out) : null;
  }
  var PANELCFG = b64decode("EiEIABCDZyITCK7mjp28+ZgDFZf0TAIdgowwKsoBBIyeueDigQtkCh4IARoaUEFtdXNpY193YXRjaF9seXJpY3NfcGFuZWwSHggBGhpQQW11c2ljX3dhdGNoX2x5cmljc19wYW5lbBogGh5pZ3NSQ2c5MFgzTkpRM2RzUjJFNGVVbFpMVEklM0QoAQ==");
  var rebuilt = rebuild(bytes, 0);
  if (rebuilt && !contains(bytes, "music_watch_lyrics_panel")) rebuilt = concat([rebuilt, wrapField(21, PANELCFG)]);
  if (rebuilt && inserted) { console.log("[伪造歌词按钮] 已插入"); $done({ body: rebuilt }); }
  else $done({});
})();
