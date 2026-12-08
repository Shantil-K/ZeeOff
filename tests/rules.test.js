// ZeeOff rule tests. Run: node tests/rules.test.js
'use strict';
const assert = require('assert');
const path = require('path');
const { load } = require('../core/test/harness');

const ROOT = path.join(__dirname, '..');
const SPAPI = 'https://spapi.zee5.com/singlePlayback/v2/getDetails/secure?content_id=0-0-1z5x&device_id=x';
const DISPLAY_ADS = 'https://spapi.zee5.com/singlePlayback/displayAds/v3?platform_name=webos&country=IN&is_kids_profile=false';

// Shape of the playback response as read by the web player (spapiDetails).
function playback() {
  return {
    assetDetails: {
      id: '0-0-1z5x', businessType: 'free_downloadable', orderedAudioLanguages: ['hi'],
      videoUrl: { mpd: 'https://zee5vod.akamaized.net/x/manifest.mpd' }, hlsUrl: 'https://zee5vod.akamaized.net/x/index.m3u8'
    },
    keyOsDetails: { sdrm: 'abc', nl: 'https://spapi.zee5.com/widevine/getLicense' },
    ssaiDetails: {
      dash: { manifestUrl: 'https://xyz.mediatailor.ap-south-1.amazonaws.com/v1/dash/x.mpd', trackingUrl: '/v1/tracking/x' },
      hls: { manifestUrl: 'https://xyz.mediatailor.ap-south-1.amazonaws.com/v1/master/x.m3u8', trackingUrl: '/v1/tracking/y' }
    },
    daiDetails: { asset_key: '', cms_id: '2546', auth_token: 't', targeting_params: { tfcd: 0, gender: 'm' } },
    adDetails: { adTags: [{ tag_name: 'pre', tag: 'https://pubads.g.doubleclick.net/gampad/ads?iu=/x' }] },
    entitlement: { isEntitled: true },
    tobaccoAdvisoryDetails: null
  };
}

(async function () {
  const t = load(ROOT, { hostname: 'lg.zee5.com' });
  const api = t.api;
  assert(api && api.internal, 'debug handle');
  assert.strictEqual(t.svc.target.appIds[0], 'com.zee5.app');

  // 1. Playback: ssai / dai / ad details cleared, clean stream + DRM kept
  let x = t.xhr('POST', SPAPI, { body: '{"x-access-token":"t"}', text: playback() });
  let out = JSON.parse(x.responseText);
  assert.strictEqual(out.ssaiDetails, null);
  assert.strictEqual(out.daiDetails, null);
  assert.strictEqual(out.adDetails, null);
  assert.deepStrictEqual(out.assetDetails, playback().assetDetails, 'clean stream URLs kept');
  assert.deepStrictEqual(out.keyOsDetails, playback().keyOsDetails, 'DRM kept');
  assert.deepStrictEqual(out.entitlement, { isEntitled: true });

  // already ad-free response is passed through untouched
  const clean = playback(); clean.ssaiDetails = null; clean.daiDetails = null; clean.adDetails = null;
  assert.strictEqual(api.internal.transformText(SPAPI, JSON.stringify(clean)), null);

  // QA / UAT hosts and other spapi endpoints
  assert.notStrictEqual(api.internal.transformText('https://spapi-uat-gcp.zee5.com/singlePlayback/v2/getDetails/secure', JSON.stringify(playback())), null);
  assert.strictEqual(api.internal.transformText('https://spapi.zee5.com/widevine/getLicense', JSON.stringify(playback())), null);
  assert.strictEqual(api.internal.transformText('https://gwapi.zee5.com/content/details', JSON.stringify(playback())), null);

  // 2. Display ads: pause ad + masthead emptied (also via fetch)
  x = t.xhr('GET', DISPLAY_ADS, {
    text: { pause_ads: { ad_unit: '/x/pause', creative_url: 'https://displayads-ctv.zee5.com/p.html' }, native_masthead: { url: 'https://displayads-ctv.zee5.com/m.html' } }
  });
  out = JSON.parse(x.responseText);
  assert.strictEqual(out.pause_ads, null);
  assert.strictEqual(out.native_masthead, null);

  const tf = load(ROOT, {
    hostname: 'lg.zee5.com',
    responses: [{ match: /displayAds/, body: { pause_ads: { a: 1 }, native_masthead: { b: 2 } } },
      { match: /getDetails/, body: playback() }]
  });
  let r = await tf.fetch(DISPLAY_ADS);
  assert.deepStrictEqual(await r.json(), { pause_ads: null, native_masthead: null });
  r = await tf.fetch(SPAPI, { method: 'POST', body: '{}' });
  assert.strictEqual((await r.json()).ssaiDetails, null);

  // 3. Google DAI stream request fails like a network error
  x = t.xhr('POST', 'https://dai.google.com/ondemand/v1/hls/content/2546/vid/0-0-1z5x/stream');
  assert(x.openedUrl.indexOf('127.0.0.1:9') > 0);
  await assert.rejects(tf.fetch('https://dai.google.com/linear/v1/hls/event/abc/stream'));
  x = t.xhr('GET', 'https://pubads.g.doubleclick.net/gampad/ads?iu=x');
  assert(x.openedUrl.indexOf('127.0.0.1:9') > 0);

  // 4. Analytics blocked, ZEE5 APIs not
  for (const u of ['https://cws.conviva.com/0/wsg', 'https://pings.conviva.com/ping.ping', 'https://api-js.mixpanel.com/track/',
    'https://region1.google-analytics.com/g/collect', 'https://bam.nr-data.net/1/x']) {
    assert(api.internal.isTelemetry(u), u);
  }
  for (const u of ['https://spapi.zee5.com/singlePlayback/v2/getDetails/secure', 'https://gwapi.zee5.com/x',
    'https://zee5vod.akamaized.net/x/manifest.mpd', 'https://useraction.zee5.com/x', 'https://launchapi.zee5.com/x']) {
    assert(!api.internal.isTelemetry(u) && !api.internal.isBlocked(u), u);
  }
  assert.strictEqual(t.win.navigator.sendBeacon('https://pings.conviva.com/x'), true);

  // CSS fallback for ad iframes
  assert(/iframe\[title="pauseAd"\]/.test(t.head.children[0].children[0].text));

  // Script stays passive outside ZEE5 pages (e.g. the local launcher page)
  const other = load(ROOT, { hostname: 'localhost' });
  assert.strictEqual(other.xhr('GET', 'https://dai.google.com/x').openedUrl, 'https://dai.google.com/x');

  console.log('ZeeOff: ALL TESTS PASSED', JSON.stringify(api.stats));
})().catch(function (e) { console.error(e); process.exit(1); });
