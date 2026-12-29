# YouTube / YT Music 去广告 + 双语翻译插件

<p>
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/loon.png" width="28" alt="Loon" />
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/surge.png" width="28" alt="Surge" />
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/quanx.png" width="28" alt="Quantumult X" />
</p>

YouTube / YouTube Music 去广告、后台播放、画中画，并为 YouTube Music 歌词添加双语翻译（原文在上、译文在下，默认译为简体中文），静态歌词与逐句同步歌词都支持。一个开关同时管去广告和双语歌词。

Ad-blocking, background playback and picture-in-picture for YouTube / YouTube Music, plus bilingual lyrics for YouTube Music (original line on top, translation below, Simplified Chinese by default). Both static and synced lyrics are supported, all under a single switch.

## 项目背景 / Background

市面上现成的两个插件没法一起开：去广告插件（kelee 的 YouTube_remove_ads）自带一份歌词/字幕翻译，和双语插件（DualSubs: YouTube、YouTube字幕翻译）拦截同一批请求，作者说明里明确写了两者冲突。实际用起来就是二选一——开了去广告就没有双语歌词，开了双语歌词广告又回来。

所以把它们合并成一个插件：去广告本体优先执行，它自带的字幕翻译默认关闭（`captionLang=off`），双语歌词再接在后面，只启用这一个，旧的三个插件全部关掉，不再互相打架。

The two existing plugins cannot be enabled together: the ad-blocker (kelee's YouTube_remove_ads) ships its own lyrics/subtitle translation and intercepts the same requests as the bilingual plugins (DualSubs: YouTube and YouTube Subtitles Translation); its documentation states the conflict explicitly. In practice it was either/or — ad-blocking without bilingual lyrics, or bilingual lyrics with ads back.

This plugin merges them into one: the ad-blocker runs first with its built-in subtitle translation disabled by default (`captionLang=off`), then the bilingual lyrics layer runs after it. Enable only this plugin and turn the three old ones off.

## 问题修复 / Bug Fixes

旧双语插件在现在的 YouTube Music App 上已经完全不显示译文，抓包后确认是几个问题叠在一起：

1. **歌词接口变更**：App 的歌词现在走 `youtubei/v1/get_panel` 的 `music_watch_lyrics_panel`，旧插件拦截的 browse / player / timedtext 路径一次都不会命中。本仓库自写脚本拦截 get_panel 响应，解析 protobuf 里的歌词行，逐行翻译后拼成「原文 / 译文」写回，其余字节原样保留。
2. **字幕请求 429**：App 端带 `tlang` 参数请求字幕会被限流返回 429。插件把 Type 固定为 Translate，由翻译器自行翻译并删掉 `tlang`，绕开限流。
3. **同步歌词不显示**：逐句同步歌词的行带时间戳字段，只改文本、保留时间戳后，静态和同步歌词都能双语显示。
4. **机翻入口限流与错译**：Google 翻译 `client=gtx` 在部分节点 IP 上返回 429，改用 `client=it`；并把语言参数固定为 `hl=zh-CN`，修复日文歌词偶尔被译成英文的问题。
5. **重复翻译**：脚本带防重复处理，同一份歌词被拦截两次也不会译两遍。

另外试过 AI 精修译文，但 App 歌词请求只等约 8 秒，AI 生成普遍超时会导致歌词页直接不显示，所以已放弃 AI 路线，只保留机翻，保证歌词先出来。

The old bilingual plugin no longer shows any translation in the current YouTube Music app. Packet capture traced it to several stacked issues:

1. **Lyrics endpoint changed**: lyrics now come from `youtubei/v1/get_panel` (`music_watch_lyrics_panel`); the browse / player / timedtext paths the old plugin intercepted are never hit. A custom script in this repo intercepts the get_panel response, parses the lyric lines out of the protobuf, translates each line and writes back "original / translation", leaving all other bytes untouched.
2. **Subtitle requests rate-limited (429)**: subtitle requests carrying the `tlang` parameter get throttled. The plugin pins Type to Translate so the translator handles it and strips `tlang`.
3. **Synced lyrics missing**: synced lyric lines carry timestamp fields; rewriting only the text and preserving the timestamps makes both static and synced lyrics bilingual.
4. **Translation endpoint throttling and wrong target language**: Google Translate's `client=gtx` returns 429 on some node IPs, so this uses `client=it`; `hl=zh-CN` is pinned to stop Japanese lyrics occasionally being translated into English.
5. **Double translation**: the script guards against processing the same lyrics twice.

AI-refined translation was also tried and dropped: the app only waits about 8 seconds for the lyrics request, and AI generation usually exceeds that, leaving the lyrics page blank. Machine translation only, so lyrics always show up first.

## 安装 / Installation

只启用本插件，请关闭旧的「YouTube去广告」「YouTube字幕翻译」与「DualSubs: YouTube」，避免重复拦截。需要启用 MitM over HTTP/2 和 QUIC 回退保护，不支持 tvOS。

Enable only this plugin; turn off the old YouTube ad-block, subtitle translation and DualSubs plugins to avoid double interception. MitM over HTTP/2 and QUIC fallback protection are required. tvOS is not supported.

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/loon.png" width="22" alt="Loon" /> Loon

在 Loon 插件里从 URL 安装（真机验证版）/ Install from URL in Loon plugins (verified on device):

```
https://raw.githubusercontent.com/Versahein/Youtube_YTMusic-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics.lpx
```

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/surge.png" width="22" alt="Surge" /> Surge

经 [Script Hub](https://script.hub/) 把 Loon 插件实时转换成 Surge 模块后导入（需已安装 Script Hub 的 MitM 模块）/ Converted on the fly from the Loon plugin via [Script Hub](https://script.hub/) (requires the Script Hub MitM module):

```
https://script.hub/file/_start_/https://raw.githubusercontent.com/Versahein/Youtube_YTMusic-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics.lpx/_end_/YouTube_AdBlock_BilingualLyrics.sgmodule?type=loon-plugin&target=surge-module
```

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/quanx.png" width="22" alt="Quantumult X" /> Quantumult X

Script Hub 不支持把 Loon 插件转成 QX（QX 只能作为来源，不能作为目标），所以 QX 版是手工适配的重写文件，在 QX 重写里从 URL 添加 / Script Hub cannot convert a Loon plugin into QX (QX is a source format only, never a target), so the QX build is a hand-adapted rewrite; add it from URL in QX rewrites:

```
https://raw.githubusercontent.com/Versahein/Youtube_YTMusic-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics_QX.conf
```

QX 版未经真机验证；歌词脚本 `ytm_bilingual_lyrics_qx.js` 由 Loon 版适配（`$task.fetch` / `$prefs` / `bodyBytes`），逻辑一致。

The QX build is not yet verified on a real device. Its lyrics script `ytm_bilingual_lyrics_qx.js` is adapted from the Loon version (`$task.fetch` / `$prefs` / `bodyBytes`) with identical logic.

## 作者与上游 / Credits

合并修复：Versahein-Nora。去广告与双语字幕部分来自 Maasea、VirgilClyne、Choler、DivineEngine、app2smile 等上游作者，get_panel 双语歌词脚本为本仓库自写。客户端图标来自 Sub-Store 前端仓库。

Merged and fixed by Versahein-Nora. Ad-blocking and bilingual subtitle parts come from upstream authors Maasea, VirgilClyne, Choler, DivineEngine and app2smile; the get_panel bilingual lyrics script is original to this repo. Client icons from the Sub-Store front-end repository.
