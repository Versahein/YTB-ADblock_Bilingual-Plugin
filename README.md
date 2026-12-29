# YouTube / YT Music 去广告 + 双语翻译插件

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/中文版-当前-2ea44f?style=for-the-badge" alt="中文版" /></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/English-Switch-lightgrey?style=for-the-badge" alt="English" /></a>
</p>

<p>
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/loon.png" width="28" alt="Loon" />
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/surge.png" width="28" alt="Surge" />
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/quanx.png" width="28" alt="Quantumult X" />
</p>

YouTube / YouTube Music 去广告、后台播放、画中画，并为 YouTube Music 歌词添加双语翻译（原文在上、译文在下，默认译为简体中文），静态歌词与逐句同步歌词都支持。一个开关同时管去广告和双语歌词。

## 项目背景

市面上现成的两个插件没法一起开：去广告插件（kelee 的 YouTube_remove_ads）自带一份歌词/字幕翻译，和双语插件（DualSubs: YouTube、YouTube字幕翻译）拦截同一批请求，作者说明里明确写了两者冲突。实际用起来就是二选一——开了去广告就没有双语歌词，开了双语歌词广告又回来。

所以把它们合并成一个插件：去广告本体优先执行，它自带的字幕翻译默认关闭（`captionLang=off`），双语歌词再接在后面，只启用这一个，旧的三个插件全部关掉，不再互相打架。

## 问题修复

旧双语插件在现在的 YouTube Music App 上已经完全不显示译文，抓包后确认是几个问题叠在一起：

1. **歌词接口变更**：App 的歌词现在走 `youtubei/v1/get_panel` 的 `music_watch_lyrics_panel`，旧插件拦截的 browse / player / timedtext 路径一次都不会命中。本仓库自写脚本拦截 get_panel 响应，解析 protobuf 里的歌词行，逐行翻译后拼成「原文 / 译文」写回，其余字节原样保留。
2. **字幕请求 429**：App 端带 `tlang` 参数请求字幕会被限流返回 429。插件把 Type 固定为 Translate，由翻译器自行翻译并删掉 `tlang`，绕开限流。
3. **同步歌词不显示**：逐句同步歌词的行带时间戳字段，只改文本、保留时间戳后，静态和同步歌词都能双语显示。
4. **机翻入口限流与错译**：Google 翻译 `client=gtx` 在部分节点 IP 上返回 429，改用 `client=it`；并把语言参数固定为 `hl=zh-CN`，修复日文歌词偶尔被译成英文的问题。
5. **重复翻译**：脚本带防重复处理，同一份歌词被拦截两次也不会译两遍。

另外试过 AI 精修译文，但 App 歌词请求只等约 8 秒，AI 生成普遍超时会导致歌词页直接不显示，所以已放弃 AI 路线，只保留机翻，保证歌词先出来。

## 安装

只启用本插件，请关闭旧的「YouTube去广告」「YouTube字幕翻译」与「DualSubs: YouTube」，避免重复拦截。需要启用 MitM over HTTP/2 和 QUIC 回退保护，不支持 tvOS。

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/loon.png" width="22" alt="Loon" /> Loon

在 Loon 插件里从 URL 安装（真机验证版）：

```
https://raw.githubusercontent.com/Versahein/YTB-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics.lpx
```

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/surge.png" width="22" alt="Surge" /> Surge

经 [Script Hub](https://script.hub/) 把 Loon 插件实时转换成 Surge 模块后导入（需已安装 Script Hub 的 MitM 模块）：

```
https://script.hub/file/_start_/https://raw.githubusercontent.com/Versahein/YTB-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics.lpx/_end_/YouTube_AdBlock_BilingualLyrics.sgmodule?type=loon-plugin&target=surge-module
```

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/quanx.png" width="22" alt="Quantumult X" /> Quantumult X

Script Hub 不支持把 Loon 插件转成 QX（QX 只能作为来源，不能作为目标），所以 QX 版是手工适配的重写文件，在 QX 重写里从 URL 添加：

```
https://raw.githubusercontent.com/Versahein/YTB-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics_QX.conf
```

QX 版未经真机验证；歌词脚本 `ytm_bilingual_lyrics_qx.js` 由 Loon 版适配（`$task.fetch` / `$prefs` / `bodyBytes`），逻辑一致。

## 已知问题：译文时有时无

译文偶尔会整首消失、过一阵又自己回来，这不是插件坏了，而是 Google 机翻接口对节点出口 IP 的限流（返回 429）：同一个入口（`client=it`）在某些节点 IP 上被限、换个 IP 就正常，限流何时开始、何时解除没有规律，Google 那边也没有公开说明。实测记录：2026-12-30 日本、香港节点出口均被限流，切到台湾节点后译文立即恢复；更早也出现过 `client=it` 被限而 `client=gtx` 可用、之后又反过来的情况。

遇到译文消失时，先把 YouTube 策略组切到另一个地区的节点再试（换出口 IP），一般就能恢复；插件本身无需重装。当前版本用的是最简脚本：机翻失败立即交回原文，不会拖慢歌词页加载。

## 作者与上游

合并修复：Versahein-Nora。去广告与双语字幕部分来自 Maasea、VirgilClyne、Choler、DivineEngine、app2smile 等上游作者，get_panel 双语歌词脚本为本仓库自写。客户端图标来自 Sub-Store 前端仓库。
