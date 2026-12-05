import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, songNotes, songById, secPerBeat } from '../src/songs.js';

test('every song uses bells 1–8 with positive lengths', () => {
  for (const s of SONGS) {
    assert.ok(s.notes.length > 0, s.id);
    for (const [b, beats] of s.notes) {
      assert.ok(Number.isInteger(b) && b >= 1 && b <= 8, `${s.id}: bell ${b}`);
      assert.ok(beats > 0, `${s.id}: beats ${beats}`);
    }
  }
});

test('songNotes lays notes out in time from the lead-in', () => {
  const s = songById('scale');
  const notes = songNotes(s, 100, 3);
  assert.equal(notes[0].t, 3);
  assert.equal(notes[1].t, 3 + secPerBeat(s, 100));
  for (let i = 1; i < notes.length; i++) assert.ok(notes[i].t > notes[i - 1].t);
});

test('tempo scales note spacing', () => {
  const s = songById('jingle');
  assert.equal(secPerBeat(s, 50), 2 * secPerBeat(s, 100));
});

test('unknown song id falls back to the first song', () => {
  assert.equal(songById('nope'), SONGS[0]);
});
