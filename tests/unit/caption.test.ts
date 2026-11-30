import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { readJson, toRawTrack, fixtureSettings, FIXTURE_DIR, type PoseFixture } from '../helpers/fixtures';
import { runPipeline } from '../../src/core/pipeline';
import { caption, exportSeconds } from '../../src/export/caption';

const fx = readJson<PoseFixture>(join(FIXTURE_DIR, 'IMG_4497.pose.json.gz'));
const D = runPipeline({ raw: toRawTrack(fx), settings: fixtureSettings(fx), env: fx.env });
const route = { environment: 'gym' as const, gym: 'Any gym · V-scale', gym_map: null, system: 'V' as const, grade: 'V4', tag: 'Red', tagHex: null, name: '' };

describe('social caption', () => {
  it('has the route, result, stats, link and platform hashtags', () => {
    const en = caption({ D, route, env: 'gym', preset: 'shorts', lang: 'en' }).split('\n');
    expect(en[0]).toMatch(/^V4 · Red · (Flash ✓|Sent on attempt \d ✓|Not sent yet)/);
    expect(en[1]).toMatch(/^Flow \d+\/100/);
    expect(en.some((l) => l.includes('peckkie.github.io/climbpose-lab'))).toBe(true);
    expect(en[en.length - 1]).toBe('#climbing #bouldering #indoorclimbing #v4 #shorts #climbpose');
    expect(en.filter((l) => l === '')).toHaveLength(1); // one blank line before the credit
    const th = caption({ D, route: { ...route, grade: '', tag: '' }, env: 'rock', preset: 'orig', lang: 'th' });
    expect(th).toContain('วิเคราะห์ด้วย CLIMB/POSE');
    expect(th.split('\n').pop()).toBe('#climbing #bouldering #rockclimbing #climbpose');
  });
  it('video length counts the clip plus freezes and end cards', () => {
    const plain = exportSeconds(D, false), withFreezes = exportSeconds(D, true);
    expect(plain).toBeGreaterThan(D.t1 - D.t0);
    expect(withFreezes).toBeGreaterThan(plain);
  });
});
