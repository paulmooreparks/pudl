'use strict';

const assert = require('node:assert/strict');
const { launch, ROOT, out, settled, resize } = require('./lib');
const { finishRegression } = require('./regression-cleanup');

const FIX = ROOT + '/tests/fixtures/floating-window-defects.html';

function closeTo(actual, expected, tol, label) {
  assert.ok(Math.abs(actual - expected) <= tol, label + ': expected ' + expected + ', got ' + actual);
}

function assertRect(actual, expected, tol, label) {
  closeTo(actual.x, expected.x, tol, label + ' x');
  closeTo(actual.y, expected.y, tol, label + ' y');
  closeTo(actual.w, expected.w, tol, label + ' w');
  closeTo(actual.h, expected.h, tol, label + ' h');
}

(async () => {
  const browser = await launch();
  const errors = [];
  let page, primary;

  try {
    page = await browser.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 1 });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if ((m.type() === 'error' || m.type() === 'warning') && !/favicon|404/.test(m.text())) errors.push(m.text());
    });

    const rectOf = key => page.evaluate(k => {
      const r = document.querySelector('.win[data-win="' + k + '"]').getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    }, key);

    // 1. Shared docks at 25% each: preserve rect across rail/open/close/reopen.
    await page.goto(FIX + '?shared=1&open=left-panel,right-panel,notes&top=notes' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.1,0.12,0.8,0.56');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);

    const baseline = await rectOf('notes');
    assertRect(baseline, { x: 510, y: 120, w: 680, h: 560 }, 1, 'shared baseline');

    await page.evaluate(() => { pudlWindows.dockMode('left', 'rail'); pudlWindows.dockMode('right', 'rail'); });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks minimized to rails');

    await page.evaluate(() => { pudlWindows.dockMode('left', 'auto'); pudlWindows.dockMode('right', 'auto'); });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks expanded again');

    await page.evaluate(() => { pudlWindows.close('left-panel'); pudlWindows.close('right-panel'); });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks closed');

    await page.evaluate(async () => {
      await pudlWindows.open('left-panel');
      await pudlWindows.open('right-panel');
      pudlWindows.raise('notes');
    });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks reopened');
    console.log('PASS shared 25% side docks preserve floating rect across minimize, expand, close and reopen');

    // 2. Unshared docks at 25% each: preserve rect across collapse, expand, close and reopen.
    await page.goto(FIX + '?open=left-panel,right-panel,notes&top=notes' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.1,0.12,0.8,0.56');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);

    const unsharedBase = await rectOf('notes');
    assertRect(unsharedBase, { x: 510, y: 120, w: 680, h: 560 }, 1, 'unshared baseline');

    await page.click('.win[data-win="left-panel"] [data-win-action="minimize"]');
    await page.click('.win[data-win="right-panel"] [data-win-action="minimize"]');
    await settled(page);
    assertRect(await rectOf('notes'), unsharedBase, 1, 'unshared both docks collapsed');

    await page.click('.win[data-win="left-panel"] [data-win-action="minimize"]');
    await page.click('.win[data-win="right-panel"] [data-win-action="minimize"]');
    await settled(page);
    assertRect(await rectOf('notes'), unsharedBase, 1, 'unshared both docks expanded');

    await page.click('.win[data-win="left-panel"] [data-win-action="close"]');
    await page.click('.win[data-win="right-panel"] [data-win-action="close"]');
    await settled(page);
    assertRect(await rectOf('notes'), unsharedBase, 1, 'unshared both docks closed');
    console.log('PASS unshared 25% side docks preserve floating rect across collapse, expand and close');

    // 3. Minimal translation when size fits but position overlaps an opened dock.
    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:' +
      (180 / 1700).toFixed(6) + ',0.12,' + (520 / 1700).toFixed(6) + ',0.5');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    assertRect(await rectOf('notes'), { x: 180, y: 120, w: 520, h: 500 }, 1, 'left translation initial');

    await page.evaluate(async () => { await pudlWindows.open('left-panel'); pudlWindows.raise('notes'); });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 425, y: 120, w: 520, h: 500 }, 1, 'left dock translates minimally');

    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:' +
      (1000 / 1700).toFixed(6) + ',0.12,' + (520 / 1700).toFixed(6) + ',0.5');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    await page.evaluate(async () => { await pudlWindows.open('right-panel'); pudlWindows.raise('notes'); });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 755, y: 120, w: 520, h: 500 }, 1, 'right dock translates minimally');
    // Reopen the saved, constrained layout before releasing the dock.
    const pinnedAddress = page.url();
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 2);
    await settled(page);
    assertRect(await rectOf('notes'), { x: 755, y: 120, w: 520, h: 500 }, 2, 'saved constrained rectangle');
    await page.evaluate(() => pudlWindows.close('right-panel'));
    await settled(page);
    assertRect(await rectOf('notes'), { x: 1000, y: 120, w: 520, h: 500 }, 2, 'saved intent after releasing right dock');
    const legacy = new URL(pinnedAddress);
    assert.ok(legacy.searchParams.has('p.intent.notes'));
    legacy.searchParams.delete('p.intent.notes');
    await page.goto(legacy.href);
    await settled(page);
    await page.evaluate(address => {
      history.pushState({}, '', address);
      dispatchEvent(new PopStateEvent('popstate'));
    }, pinnedAddress);
    await page.waitForFunction(() => !!pudlWindows.state().place.notes.intent);
    await page.goBack();
    await page.waitForFunction(() => !pudlWindows.state().place.notes.intent);
    await page.evaluate(() => pudlWindows.close('right-panel'));
    await settled(page);
    assertRect(await rectOf('notes'), { x: 755, y: 120, w: 520, h: 500 }, 2, 'legacy Back keeps its recorded rectangle');

    // Both peers lose space. Only the explicitly dragged and resized one
    // adopts a new rectangle; the untouched peer still has its own intent.
    await page.goto(FIX + '?shared=1&open=w1,w2&top=w1&p.w1=floating:0.04,0.08,0.28,0.32&p.w2=floating:0.66,0.55,0.29,0.35');
    await settled(page);
    const peer = await rectOf('w2');
    await page.evaluate(async () => {
      await pudlWindows.open('left-panel');
      await pudlWindows.open('right-panel');
      pudlWindows.raise('w1');
    });
    await settled(page);
    async function gesture(selector, dx, dy) {
      const b = await page.locator('.win[data-win="w1"] ' + selector).boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 5 });
      await page.mouse.up();
      await settled(page);
    }
    const clamped = await rectOf('w1');
    await gesture('.win-title', 95, 47);
    await gesture('.win-rh[data-edge="se"]', 60, 53);
    const edited = await rectOf('w1');
    assertRect(edited, { x: clamped.x + 95, y: clamped.y + 47, w: clamped.w + 60, h: clamped.h + 53 }, 2, 'explicit pinned geometry');
    const editedAddress = new URL(page.url());
    assert.equal(editedAddress.searchParams.has('p.intent.w1'), false);
    assert.ok(editedAddress.searchParams.has('p.intent.w2'));
    await page.reload();
    await settled(page);
    await page.evaluate(() => { pudlWindows.close('right-panel'); pudlWindows.close('left-panel'); });
    await settled(page);
    assertRect(await rectOf('w1'), edited, 2, 'explicit pinned move and resize after reopen');
    assertRect(await rectOf('w2'), peer, 2, 'untouched peer after reopen');
    console.log('PASS minimal translation preserves size and perpendicular coordinates');

    // 4. Shrink only dimensions that cannot fit (horizontal overflow preserves height/top; vertical preserves width/left).
    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:' +
      (300 / 1700).toFixed(6) + ',0.12,' + (1100 / 1700).toFixed(6) + ',0.5');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    await page.evaluate(async () => {
      await pudlWindows.open('left-panel');
      await pudlWindows.open('right-panel');
      pudlWindows.raise('notes');
    });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 425, y: 120, w: 850, h: 500 }, 1, 'horizontal overflow shrinks width only');

    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:0.3,0.08,' +
      (600 / 1700).toFixed(6) + ',0.86');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    await page.evaluate(async () => {
      await pudlWindows.open('top-panel');
      await pudlWindows.open('bottom-panel');
      pudlWindows.raise('notes');
    });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 510, y: 250, w: 600, h: 500 }, 1, 'vertical overflow shrinks height only');
    console.log('PASS overflowing dock dimensions shrink independently without altering fitting axes');

    // 5. Preserve authored/restored initial placements and existing host-resize behavior.
    await page.goto(FIX + '?shared=1&open=left-panel,right-panel,notes&top=notes' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.1,0.12,0.8,0.56');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);
    const beforeHostResize = await page.evaluate(() => JSON.stringify(pudlWindows.state().place));
    await resize(page, { width: 800, height: 700 });
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 2);
    assert.equal(await page.evaluate(() => JSON.stringify(pudlWindows.state().place)), beforeHostResize, 'host resize to narrow leaves canonical placements unchanged');
    await resize(page, { width: 1700, height: 1000 });
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 0);
    assert.equal(await page.evaluate(() => JSON.stringify(pudlWindows.state().place)), beforeHostResize, 'host resize back to wide restores original placements');
    assertRect(await rectOf('notes'), { x: 510, y: 120, w: 680, h: 560 }, 1, 'host resize round trip');
    console.log('PASS authored/restored placements and host-resize behavior remain intact');

    // A saved desired width can scale below the CSS minimum on another monitor.
    await resize(page, { width: 1200, height: 800 });
    const smallIntent = '0.761,0.1,0.193333,0.23';
    await page.goto(FIX + '?shared=1&open=left-panel,right-panel,notes&top=notes' +
      '&d.left=open:left-panel&d.right=open:right-panel' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.613,0.1,0.387,0.23&p.intent.notes=' + smallIntent);
    await settled(page);
    for (const side of ['right', 'left']) {
      await page.evaluate(edge => pudlWindows.dockMode(edge, 'rail'), side);
      await settled(page);
      assertRect(await rectOf('notes'), { x: 840, y: 80, w: 320, h: 200 }, 1, 'minimum-sized window after releasing ' + side);
      assert.equal(new URL(page.url()).searchParams.get('p.intent.notes'), smallIntent);
      if (side === 'right') {
        await page.reload();
        await settled(page);
        assertRect(await rectOf('notes'), { x: 840, y: 80, w: 320, h: 200 }, 1, 'minimum-sized window after intermediate reopen');
        assert.equal(new URL(page.url()).searchParams.get('p.intent.notes'), smallIntent);
      }
    }
    await resize(page, { width: 1700, height: 1000 });

    // 6. Dock changes that activate or deactivate room-saving rails (roomRails).
    await page.goto(FIX + '?shared=1&open=left-panel,right-panel,notes,room-note&top=room-note' +
      '&d.left=open:left-panel&d.right=open:right-panel' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.1,0.12,0.8,0.56' +
      '&p.room-note=floating:0,0.14,1,0.5');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 4);
    await settled(page);
    const roomBase = await rectOf('room-note');
    const noteRoomBase = await rectOf('notes');
    assertRect(roomBase, { x: 425, y: 140, w: 850, h: 500 }, 1, 'room-note initial with pinned docks');
    assertRect(noteRoomBase, { x: 510, y: 120, w: 680, h: 560 }, 1, 'notes initial with pinned docks');

    // Switching left dock to 'auto' while room-note (data-win-room="80rem") is in front
    // activates room-saving rail on left (40px rail + 425px pinned right, inner 40..1275).
    await page.evaluate(() => { pudlWindows.dockMode('left', 'auto'); });
    await settled(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 1);
    assertRect(await rectOf('room-note'), roomBase, 1, 'room-note preserved when left room rail activates');
    assertRect(await rectOf('notes'), noteRoomBase, 1, 'notes preserved when left room rail activates');

    // Switching right dock to 'auto' activates room-saving rail on right as well (inner 40..1660).
    await page.evaluate(() => { pudlWindows.dockMode('right', 'auto'); });
    await settled(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 2);
    const innerAutoRail = await page.evaluate(() => {
      const r = document.querySelector('.win-inner').getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    });
    assertRect(innerAutoRail, { x: 40, y: 0, w: 1620, h: 1000 }, 1, 'inner area with two room rails');
    const roomAfterAuto = await rectOf('room-note');
    const noteAfterAuto = await rectOf('notes');
    assertRect(roomAfterAuto, roomBase, 1, 'room-note preserved under two roomRails');
    assertRect(noteAfterAuto, noteRoomBase, 1, 'notes preserved under two roomRails');
    assert.ok(roomAfterAuto.x >= 0 && roomAfterAuto.x + roomAfterAuto.w <= 1700, 'room-note stays inside viewport');
    assert.ok(noteAfterAuto.x >= 0 && noteAfterAuto.x + noteAfterAuto.w <= 1700, 'notes stays inside viewport');

    // Closing left dock while right stays in a room-saving rail preserves both rects (inner 0..1660).
    await page.evaluate(() => { pudlWindows.close('left-panel'); });
    await settled(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 1);
    assertRect(await rectOf('room-note'), roomBase, 1, 'room-note preserved when closing left dock beside right room rail');
    assertRect(await rectOf('notes'), noteRoomBase, 1, 'notes preserved when closing left dock beside right room rail');

    // Raising notes (no data-win-room) deactivates right room rail (expands to 425px, inner 0..1275):
    // both 425..1275 and 510..1190 fit and preserve their pixel rects.
    await page.evaluate(() => { pudlWindows.raise('notes'); });
    await settled(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 0);
    assertRect(await rectOf('notes'), noteRoomBase, 1, 'notes preserved when right room rail expands');
    assertRect(await rectOf('room-note'), roomBase, 1, 'room-note preserved when right room rail expands');
    console.log('PASS dock changes activating and deactivating room-saving rails use authoritative inner geometry');

    // 7. Content-sized floating windows preserve position without overriding intrinsic sizing.
    await page.goto(FIX + '?shared=1&open=left-panel,right-panel,palette&top=palette' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.palette=floating:0.1,0.12,0.4,0.4');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);
    const paletteBase = await rectOf('palette');
    assertRect({ x: paletteBase.x, y: paletteBase.y, w: 0, h: 0 }, { x: 510, y: 120, w: 0, h: 0 }, 1, 'content-sized initial pos');

    await page.evaluate(() => { pudlWindows.dockMode('left', 'rail'); pudlWindows.dockMode('right', 'rail'); });
    await settled(page);
    assertRect(await rectOf('palette'), paletteBase, 1, 'content-sized preserved across minimize to rails');

    await page.evaluate(() => { pudlWindows.close('left-panel'); pudlWindows.close('right-panel'); });
    await settled(page);
    assertRect(await rectOf('palette'), paletteBase, 1, 'content-sized preserved across closing docks');

    await page.evaluate(async () => {
      await pudlWindows.open('left-panel');
      await pudlWindows.open('right-panel');
      pudlWindows.raise('palette');
    });
    await settled(page);
    assertRect(await rectOf('palette'), paletteBase, 1, 'content-sized preserved across reopening docks');

    // Intrinsic content growth still determines the content-sized window's size.
    const intrinsicCheck = await page.evaluate(() => {
      const el = document.querySelector('.win[data-win="palette"]');
      const before = el.getBoundingClientRect().height;
      document.getElementById('palette-box').style.height = '180px';
      const after = el.getBoundingClientRect().height;
      return { styleW: el.style.width, styleH: el.style.height, deltaH: Math.round(after - before) };
    });
    assert.equal(intrinsicCheck.styleW, '');
    assert.equal(intrinsicCheck.styleH, '');
    closeTo(intrinsicCheck.deltaH, 60, 1, 'content-sized grows intrinsically after dock transitions');

    // Overlapping dock minimally translates content-sized window without altering intrinsic size.
    await page.goto(FIX + '?shared=1&open=palette&top=palette&p.palette=floating:' + (180 / 1700).toFixed(6) + ',0.12,0.4,0.4');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    const paletteOverlapBefore = await rectOf('palette');
    assertRect({ x: paletteOverlapBefore.x, y: paletteOverlapBefore.y, w: 0, h: 0 }, { x: 180, y: 120, w: 0, h: 0 }, 1, 'content-sized overlap initial pos');
    await page.evaluate(async () => { await pudlWindows.open('left-panel'); pudlWindows.raise('palette'); });
    await settled(page);
    assertRect(await rectOf('palette'), { x: 425, y: 120, w: paletteOverlapBefore.w, h: paletteOverlapBefore.h }, 1, 'content-sized translates minimally with intrinsic size preserved');
    await page.evaluate(() => pudlWindows.close('left-panel'));
    await settled(page);
    assertRect(await rectOf('palette'), paletteOverlapBefore, 1, 'content-sized position after dock release');
    await page.goto(FIX + '?shared=1&open=palette&top=palette&p.palette=floating:0.67,0.12,0.32,0.4');
    await settled(page);
    const rightPalette = await rectOf('palette');
    await page.evaluate(async () => { await pudlWindows.open('right-panel'); pudlWindows.raise('palette'); });
    await settled(page);
    const pinnedPalette = await rectOf('palette');
    assert.ok(pinnedPalette.x < rightPalette.x);
    await page.reload();
    await settled(page);
    assertRect(await rectOf('palette'), pinnedPalette, 2, 'content-sized pinned reopen');
    await page.evaluate(() => pudlWindows.close('right-panel'));
    await settled(page);
    assertRect(await rectOf('palette'), rightPalette, 2, 'content-sized intent after pinned reopen');
    console.log('PASS content-sized floating windows preserve position across dock transitions without overriding intrinsic sizing');

    // 8. Provisional roomRails rollback when nextInner equals lastInner leaves placements untouched.
    await resize(page, { width: 1200, height: 800 });
    await page.goto(FIX + '?shared=1&open=left-panel,room-note,notes&top=notes' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.75,0.25' +
      '&p.room-note=floating:0.1,0.1,0.18,0.5' +
      '&p.notes=floating:0.55,0.2,0.3,0.4');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);
    await page.evaluate(() => {
      document.querySelector('.win[data-win="room-note"]').setAttribute('data-win-room', '180px');
    });

    const snapshot = () => page.evaluate(() => {
      const layer = document.querySelector('[data-win-layer]');
      const q = new URLSearchParams(location.search);
      return {
        dockLeft: getComputedStyle(layer).getPropertyValue('--dock-left').trim(),
        rails: document.querySelectorAll('[data-dock-rail]').length,
        top: pudlWindows.state().top,
        urlTop: q.get('top'),
        urlRoom: q.get('p.room-note'),
        urlNotes: q.get('p.notes')
      };
    });

    const rollbackBefore = await snapshot();
    const rollbackRoomRect = await rectOf('room-note');
    const rollbackNotesRect = await rectOf('notes');
    assert.equal(rollbackBefore.dockLeft, '25%');
    assert.equal(rollbackBefore.rails, 0);
    assert.equal(rollbackBefore.top, 'notes');

    // Activating room-note triggers provisional Pass 1 roomRails -> settledRails rollback to nextInner === lastInner.
    await page.click('.win[data-win="room-note"] .win-head');
    await settled(page);
    const afterActivate = await snapshot();
    assert.equal(afterActivate.dockLeft, '25%', 'dock stays at 25% on activation');
    assert.equal(afterActivate.rails, 0, 'no dock rail remains active on activation');
    assert.equal(afterActivate.top, 'room-note', 'active window changes to room-note');
    assert.equal(afterActivate.urlTop, 'room-note', 'URL top reflects room-note');
    assertRect(await rectOf('room-note'), rollbackRoomRect, 1, 'room-note rect unchanged on rollback');
    assertRect(await rectOf('notes'), rollbackNotesRect, 1, 'notes rect unchanged on rollback');
    assert.equal(afterActivate.urlRoom, rollbackBefore.urlRoom, 'room-note URL placement unchanged on activation');
    assert.equal(afterActivate.urlNotes, rollbackBefore.urlNotes, 'notes URL placement unchanged on activation');

    // Subsequent settled update (switching focus back to notes) preserves dock, rects, and URL placements.
    await page.click('.win[data-win="notes"] .win-head');
    await settled(page);
    const afterSettled = await snapshot();
    assert.equal(afterSettled.dockLeft, '25%', 'dock stays at 25% on subsequent settled update');
    assert.equal(afterSettled.rails, 0, 'no dock rail active on subsequent settled update');
    assert.equal(afterSettled.top, 'notes', 'active window changes back to notes');
    assert.equal(afterSettled.urlTop, 'notes', 'URL top reflects notes');
    assertRect(await rectOf('room-note'), rollbackRoomRect, 1, 'room-note rect unchanged after subsequent update');
    assertRect(await rectOf('notes'), rollbackNotesRect, 1, 'notes rect unchanged after subsequent update');
    assert.equal(afterSettled.urlRoom, rollbackBefore.urlRoom, 'room-note URL placement unchanged after subsequent update');
    assert.equal(afterSettled.urlNotes, rollbackBefore.urlNotes, 'notes URL placement unchanged after subsequent update');
    console.log('PASS provisional roomRails rollback preserves dock, viewport rects, and URL placements');

    assert.deepEqual(errors, []);
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    await finishRegression(primary, [
      ['screenshot', async () => { if (page) await page.screenshot({ path: out('window-dock-floating-rect.png') }); }],
      ['browser', () => browser.close()]
    ]);
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
