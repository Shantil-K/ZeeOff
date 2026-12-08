# ZeeOff development notes

## How the ZEE5 webOS app works

The ZEE5 IPK (`com.zee5.app` 16.1.3) is only a launcher: its (NCG-encrypted)
`index.html` sets `location.href = "https://lg.zee5.com/"`. All app code is a
remote React/webpack bundle (`index_<hash>.bundle.js`, `438_<hash>.bundle.js`).
ZeeOff therefore uses a WebAppManager user script, like HotsOff.

Getting the launcher: `lg-ipk download com.zee5.app`, `lg-ipk fetch-cek`,
`lg-ipk decrypt` (see OffCore docs/SERVICE.md). lg-ipk 1.x posts the Right Object
request over plain HTTP to port 80. The store now returns an `https://` RO URL,
so the RO POST has to go to port 443 over TLS.

## Where the ads come from (bundle 49bb0c5b6da8af6c72)

| Ad | Mechanism in the bundle | ZeeOff counter-measure | Morphe equivalent |
|---|---|---|---|
| Pre-roll / mid-roll (VOD + live) | `spapi.zee5.com/singlePlayback/v2/getDetails/secure` returns `ssaiDetails` (AWS MediaTailor DASH/HLS, ad-stitched, tracked through `avails`) and `daiDetails` (Google DAI `cms_id`/`asset_key`/`auth_token`, then POST to `dai.google.com/.../stream` → `hls_master_playlist` + `ad_breaks`). `VIDEO_URL_SELECTION_PRIORITY` tries `ssaiDetails.*`, `daiDetails.hls_master_playlist` and only then `assetDetails.videoUrl.mpd` / `assetDetails.hlsUrl` / `keyOsDetails.video_token`. | `ssaiDetails`, `daiDetails`, `adDetails` set to `null` in the getDetails response, so the player picks the clean `assetDetails` URL. `dai.google.com` requests fail as a backstop. | chiggi "Remove video ads" (`MediaData.getAdsUrl()` → null, `toPreRollDaiSlateMedia()` → null), WZSE "Disable ads" (no IMA insertion) |
| Pause ad | Player calls `GET spapi.zee5.com/singlePlayback/displayAds/v3` (`UPDATE_PAUSE_ADS_DATA` ← `data.pause_ads`), shows `<iframe title="pauseAd">` after `ENABLE_PAUSE_ADS_CAMPAIGN.delayToDisplayPauseAdsSec` | displayAds response answered with all fields `null`; CSS hides the iframe | chiggi "Remove display ads" (`toPauseAds()` → null) |
| Home masthead ad | Same displayAds call, `data.native_masthead` → `UPDATE_MASTHEAD_AD_DATA`, rail item `masthead-ad-thumbnail-id` with `<iframe title="Masthead Ads" id="ad-iframe">` | same as above | chiggi "Remove display ads" (`getNeedToShowNativeMastheadAd()` → false) |
| Analytics | Conviva app tracker (`lib/convivaAppTracker`), Mixpanel, GA4, New Relic | blocked in the script, Conviva/Mixpanel/GA/New Relic hosts in `/etc/hosts` | WZSE "Disable analytics" |

Not done (yet): the "Buy Plan" upsell popup and app-rating prompt (chiggi "Disable
nuisance popups"). Both are driven by Firestore remote config (`FirestoreUtil`,
WebChannel transport), which the user script cannot rewrite easily.

Useful searches when the bundle changes: `VIDEO_URL_SELECTION_PRIORITY`,
`getDaiRequestDetails`, `GET_DISPLAY_ADS`, `pauseAdsData`, `native_masthead`,
`getSSAITrackingDetails`.

## Debugging

WebAppManager does not list ZEE5 as an inspectable DevTools target on webOS 10.
To check that the script ran:

```
# sessionStorage marker written by the user script on first load
strings "/var/lib/wam/Default/Session Storage/"*.log | grep ZEEOFF
```
