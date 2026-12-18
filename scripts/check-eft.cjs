// Browser acceptance check. Run against a local production preview with Chrome and Playwright.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function run(browser) {
  const url = process.argv[2] || 'http://127.0.0.1:4173/#/eft';
  const output = process.argv[3] || 'work/eft-check';
  await fs.mkdir(output, {recursive:true});
  const page = await browser.newPage({ viewport: { width: 1400, height: 980 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.url().includes('/avatars/') && response.status() >= 400) errors.push(response.url());
  });
  await page.goto(url, {waitUntil: 'domcontentloaded'});
  const stage = page.getByTestId('eft-stage');
  const video = page.getByTestId('eft-avatar-video');
  const click = name => page.getByRole('button', { name, exact:true }).click();
  const state = () => video.evaluate(v => ({
    time:v.currentTime, duration:v.duration, rate:v.playbackRate, muted:v.muted,
    audio:v.webkitAudioDecodedByteCount, frames:v.getVideoPlaybackQuality().totalVideoFrames,
    width:v.videoWidth, height:v.videoHeight, paused:v.paused
  }));

  await click('Start');
  const ids = ['karate-chop','eyebrow','side-eye','under-eye','under-nose','chin','collarbone','top-head'];
  for (const id of ids) {
    await page.waitForFunction(id => {
      const v = document.querySelector('[data-testid="eft-avatar-video"]');
      return v.currentSrc.includes('/maya/videos/'+id+'.mp4') && !v.paused && v.currentTime > 1.5;
    }, id, {timeout: 22000});
    const info = await state();
    assert.equal(info.width,720);
    assert.equal(info.height,960);
    assert(Math.abs(info.duration-14.4) < .05 && info.frames > 20);
    assert(!info.muted && info.audio > 0);
    await stage.getByText('Speaking').waitFor({timeout:2000});
    await stage.screenshot({path:path.join(output,id+'.png')});
    for (let round=1; round<=3; round++) {
      await page.waitForFunction(round => {
        const stage = document.querySelector('[data-testid="eft-stage"]');
        return stage.innerText.includes('Round '+round+' / 3') &&
          stage.querySelector('[role=progressbar]').getAttribute('aria-valuenow') === '6';
      }, round, {timeout:7000});
    }
    console.log(id, 'completed 3 rounds', info);
  }
  await page.getByText('Session complete').waitFor({timeout:3000});
  await click('Restart');
  await page.waitForFunction(() => document.querySelector('[data-testid="eft-avatar-video"]').currentTime > 1.3);
  await click('Pause');
  const paused = await state();
  assert(paused.paused);
  await page.waitForTimeout(300);
  assert.equal((await state()).time,paused.time);
  await click('Start');
  assert((await state()).time >= paused.time);
  await click('Mute voice');
  assert((await state()).muted);
  await click('Unmute voice');
  assert(!(await state()).muted);
  await click('Slow');
  assert.equal((await state()).rate,.9);
  await click('Brisk');
  assert.equal((await state()).rate,1.2);
  await click('Repeat voice guidance');
  assert((await state()).time < .5);
  await click('Next');
  await stage.getByText('Point 2 / 8').waitFor();
  await click('Previous');
  await stage.getByText('Point 1 / 8').waitFor();
  await click('Pause');
  await page.getByTestId('avatar-option-classic').click();
  await click('Start');
  await page.waitForFunction(() => {
    const v = document.querySelector('[data-testid="eft-avatar-video"]');
    return v.currentSrc.includes('/videos/eft/') && v.currentTime > .5;
  });
  await page.getByTestId('avatar-option-maya').click();
  await page.getByTestId('avatar-customize-btn').click();
  await page.getByTestId('mood-option-forest').click();
  await page.getByTestId('avatar-customize-panel').getByRole('checkbox').uncheck();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.setViewportSize({width:390,height:844});
  await click('Start');
  await page.waitForTimeout(1500);
  const bounds = await stage.boundingBox();
  assert(bounds.y >= 56 && bounds.y+bounds.height <= 785);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  await stage.screenshot({path:path.join(output,'mobile.png')});
  const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('restnest.eft.avatarPrefs')));
  assert.deepEqual(prefs,{moodId:'forest',showGuideRing:false});
  await click('Filmed demo');
  const demo = page.getByRole('dialog');
  await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .3);
  const frozen = await state();
  assert(frozen.paused);
  await demo.getByRole('checkbox').check();
  assert.equal(await demo.locator('video').evaluate(v => v.playbackRate), .5);
  for (const label of ['Chin', 'Under nose', 'Side of eye', 'Under eye', 'Eyebrow']) {
    const chapter = demo.getByRole('button', {name:label, exact:true});
    await chapter.click();
    await demo.locator('button[aria-pressed=true]').filter({hasText:label}).waitFor({timeout:1500});
    assert(await demo.locator('video').evaluate(v => !v.paused && v.muted && v.videoWidth === 720));
  }
  assert.equal((await state()).time, frozen.time);
  await click('Close demonstration');
  await demo.waitFor({state:'detached'});
  await click('Start');
  await page.waitForTimeout(350);
  assert((await state()).time > frozen.time);
  assert.deepEqual(errors,[]);
  console.log('Session, controls and mobile layout passed');
}

(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
