import { useState } from 'react';
import type { AnimationMode, EnclosureDesign } from '../types/charm';
import { KeychainHardwareModel } from './KeychainHardwareModel';
import { OledMatrixCanvas } from './OledMatrixCanvas';

export function TraceFrontPreview({ buffer, animation, enclosure, label }: { buffer: Uint8Array; animation: AnimationMode; enclosure: EnclosureDesign; label: string }) {
  const [ready, setReady] = useState(false);
  return (
    <figure className="service-trace" aria-label={`Trace with ${label || 'your artwork'}`}>
      <img src={`${import.meta.env.BASE_URL}assets/editions/trace-front.webp`} alt="" width={720} height={755}
        className={ready ? 'service-front-image' : 'service-front-image service-front-pending'} onLoad={() => setReady(true)} />
      {ready ? <OledMatrixCanvas buffer={buffer} animation={animation} isPaused={true} osdUntil={0} monochrome
        className="service-front-oled" /> : <div className="service-front-fallback"><KeychainHardwareModel buffer={buffer} animation={animation}
        enclosure={enclosure} charmLabel={label} isPaused={true} size="responsive" /></div>}
      <figcaption className="sr-only">Concept render with live monochrome artwork</figcaption>
    </figure>
  );
}
