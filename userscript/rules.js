/*
 * ZeeOff rules for the ZEE5 webOS app (https://lg.zee5.com, bundle 49bb0c5b).
 * See development/NOTES.md for where each ad comes from.
 *
 * Mirrors the Morphe ZEE5 Android TV patches (chiggi "Remove video ads" /
 * "Remove display ads", WZSE "Disable ads" / "Disable analytics"):
 *  1. Video ads: the player picks its stream from VIDEO_URL_SELECTION_PRIORITY,
 *     ssaiDetails (AWS MediaTailor, ad-stitched) and daiDetails (Google DAI)
 *     first, the clean assetDetails URLs last. Ad-free accounts get no
 *     ssai/dai entries, so clearing them from the playback response makes the
 *     player use the clean stream: no pre-roll, mid-roll or ad slate.
 *  2. Google DAI stream requests are failed as a second line of defence.
 *  3. Pause ad + home masthead: both come from the displayAds API
 *     (data.pause_ads, data.native_masthead), which is answered empty.
 *  4. Third-party analytics (Conviva, Mixpanel, Google Analytics, New Relic)
 *     are blocked.
 */
var SPAPI_AD_KEYS = ['ssaiDetails', 'daiDetails', 'adDetails'];

OffCore.run({
  name: 'ZeeOff',
  version: SERVICE_VERSION,
  debugBodies: /spapi[^\/]*\/singlePlayback\//i,
  global: '__ZEEOFF__',
  pages: /(^|\.)zee5\.com$/,

  telemetry: /(^https?:\/\/[^\/]*\.conviva\.com\/)|api-js\.mixpanel\.com|api\.mixpanel\.com|google-analytics\.com|googletagmanager\.com|nr-data\.net|clevertap-prod\.com|wzrkt\.com/i,

  // Google DAI / IMA ad stream and ad server requests.
  block: /^https?:\/\/(dai\.google\.com|pubads\.g\.doubleclick\.net|securepubads\.g\.doubleclick\.net|imasdk\.googleapis\.com|pagead2\.googlesyndication\.com)\//i,

  json: [{
    // https://spapi.zee5.com/singlePlayback/v2/getDetails/secure
    url: /^https:\/\/spapi[a-z0-9-]*\.zee5\.(com|dev)\/singlePlayback\/v\d+\/getDetails/,
    name: 'playback',
    fn: function (obj) {
      if (!obj || typeof obj !== 'object') return false;
      var changed = false;
      for (var i = 0; i < SPAPI_AD_KEYS.length; i++) {
        var k = SPAPI_AD_KEYS[i];
        if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== null) {
          obj[k] = null;
          changed = true;
        }
      }
      return changed;
    }
  }, {
    // https://spapi.zee5.com/singlePlayback/displayAds/v3: { pause_ads, native_masthead, ... }
    url: /^https:\/\/(spapi|adtech-api)[a-z0-9-]*\.zee5\.(com|dev)\/singlePlayback\/displayAds\//,
    name: 'displayAds',
    fn: function (obj) {
      if (!obj || typeof obj !== 'object' || OffCore.util.isArray(obj)) return false;
      var changed = false;
      for (var k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== null) {
          obj[k] = null;
          changed = true;
        }
      }
      return changed;
    }
  }],

  // Fallback if an ad iframe is rendered anyway (pause ad overlay, masthead tile).
  css: 'iframe[title="pauseAd"],iframe[title="Masthead Ads"],#ad-iframe' +
    '{display:none!important;visibility:hidden!important}'
});
