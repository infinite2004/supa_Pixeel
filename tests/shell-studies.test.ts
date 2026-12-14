import test from 'node:test';
import assert from 'node:assert/strict';
import { ARTIST_EDITION, getShellStudy, SHELL_STUDIES, TRACE_APPEARANCE } from '../src/utils/shellStudies';
import { sanitizeEnclosureDesign } from '../src/utils/enclosurePresets';
import { decodeCharmPayload, encodeCharmPayload } from '../src/utils/oledProcessor';

test('Trace, Veil, and Artist retain distinct shell presets after saving a design', () => {
  const art = Uint8Array.from({ length:128 * 64 }, (_,i) => Number(i % 31 === 0));
  const targeted = [...SHELL_STUDIES.filter(study => study.image !== 'offset'), ARTIST_EDITION];
  assert.equal(new Set(targeted.map(study => study.appearance.finish)).size,3);
  for (const study of targeted) {
    const enclosure = sanitizeEnclosureDesign({ ...study.appearance, engraving:'TEST' });
    const decoded = decodeCharmPayload(encodeCharmPayload(art,'drift','Test',enclosure));
    assert.ok(decoded);
    assert.equal(getShellStudy(decoded.enclosure)?.image, study.image);
    assert.deepEqual(decoded.buffer,art);
    assert.equal(decoded.enclosure.engraving,'TEST');
    assert.equal(getShellStudy({...decoded.enclosure,...TRACE_APPEARANCE})?.image,'trace');
  }
});
