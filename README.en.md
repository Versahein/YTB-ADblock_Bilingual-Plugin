# YouTube / YT Music AdBlock + Bilingual Translation Plugin

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/中文版-Switch-lightgrey?style=for-the-badge" alt="中文版" /></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/English-Current-2ea44f?style=for-the-badge" alt="English" /></a>
</p>

<p>
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/loon.png" width="28" alt="Loon" />
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/surge.png" width="28" alt="Surge" />
  <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/quanx.png" width="28" alt="Quantumult X" />
</p>

Ad-blocking, background playback and picture-in-picture for YouTube / YouTube Music, plus bilingual lyrics for YouTube Music (original line on top, translation below, Simplified Chinese by default). Both static and synced lyrics are supported, all under a single switch.

## Background

The two existing plugins cannot be enabled together: the ad-blocker (kelee's YouTube_remove_ads) ships its own lyrics/subtitle translation and intercepts the same requests as the bilingual plugins (DualSubs: YouTube and YouTube Subtitles Translation); its documentation states the conflict explicitly. In practice it was either/or — ad-blocking without bilingual lyrics, or bilingual lyrics with ads back.

This plugin merges them into one: the ad-blocker runs first with its built-in subtitle translation disabled by default (`captionLang=off`), then the bilingual lyrics layer runs after it. Enable only this plugin and turn the three old ones off.

## Bug Fixes

The old bilingual plugin no longer shows any translation in the current YouTube Music app. Packet capture traced it to several stacked issues:

1. **Lyrics endpoint changed**: lyrics now come from `youtubei/v1/get_panel` (`music_watch_lyrics_panel`); the browse / player / timedtext paths the old plugin intercepted are never hit. A custom script in this repo intercepts the get_panel response, parses the lyric lines out of the protobuf, translates each line and writes back "original / translation", leaving all other bytes untouched.
2. **Subtitle requests rate-limited (429)**: subtitle requests carrying the `tlang` parameter get throttled. The plugin pins Type to Translate so the translator handles it and strips `tlang`.
3. **Synced lyrics missing**: synced lyric lines carry timestamp fields; rewriting only the text and preserving the timestamps makes both static and synced lyrics bilingual.
4. **Translation endpoint throttling and wrong target language**: Google Translate's `client=gtx` returns 429 on some node IPs, so this uses `client=it`; `hl=zh-CN` is pinned to stop Japanese lyrics occasionally being translated into English.
5. **Double translation**: the script guards against processing the same lyrics twice.

AI-refined translation was also tried and dropped: the app only waits about 8 seconds for the lyrics request, and AI generation usually exceeds that, leaving the lyrics page blank. Machine translation only, so lyrics always show up first.

## Installation

Enable only this plugin; turn off the old YouTube ad-block, subtitle translation and DualSubs plugins to avoid double interception. MitM over HTTP/2 and QUIC fallback protection are required. tvOS is not supported.

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/loon.png" width="22" alt="Loon" /> Loon

Install from URL in Loon plugins (verified on device):

```
https://raw.githubusercontent.com/Versahein/YTB-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics.lpx
```

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/surge.png" width="22" alt="Surge" /> Surge

Converted on the fly from the Loon plugin via [Script Hub](https://script.hub/) (requires the Script Hub MitM module):

```
https://script.hub/file/_start_/https://raw.githubusercontent.com/Versahein/YTB-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics.lpx/_end_/YouTube_AdBlock_BilingualLyrics.sgmodule?type=loon-plugin&target=surge-module
```

### <img src="https://raw.githubusercontent.com/sub-store-org/Sub-Store-Front-End/master/src/assets/icons/quanx.png" width="22" alt="Quantumult X" /> Quantumult X

Script Hub cannot convert a Loon plugin into QX (QX is a source format only, never a target), so the QX build is a hand-adapted rewrite; add it from URL in QX rewrites:

```
https://raw.githubusercontent.com/Versahein/YTB-ADblock_Bilingual-Plugin/main/YouTube_AdBlock_BilingualLyrics_QX.conf
```

The QX build is not yet verified on a real device. Its lyrics script `ytm_bilingual_lyrics_qx.js` is adapted from the Loon version (`$task.fetch` / `$prefs` / `bodyBytes`) with identical logic.

## Known Issue: Translation Comes and Goes

The translation occasionally disappears for a whole song and later comes back on its own. This is not the plugin breaking: Google Translate rate-limits the node's egress IP (HTTP 429). The same endpoint (`client=it`) can be throttled on one IP and fine on another, with no predictable pattern for when throttling starts or lifts, and Google publishes no explanation. Observed on 2026-12-30: Japan and Hong Kong egress IPs were both throttled, and switching to a Taiwan node restored translation immediately; earlier the reverse also happened (`client=it` throttled while `client=gtx` worked, then flipped back).

If the translation disappears, switch the YouTube policy group to a node in another region (a different egress IP) and retry; reinstalling the plugin is not needed. The current build uses the simplest script: if translation fails it returns the original lyrics immediately, so the lyrics page never loads slowly because of it.

## Credits

Merged and fixed by Versahein-Nora. Ad-blocking and bilingual subtitle parts come from upstream authors Maasea, VirgilClyne, Choler, DivineEngine and app2smile; the get_panel bilingual lyrics script is original to this repo. Client icons from the Sub-Store front-end repository.
