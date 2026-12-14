import { ArrowRight } from 'lucide-react';
import { ShellEditions, type ShellAppearance } from './ShellEditions';

import { editionImage } from '../utils/editionImage';

export function EditionArchive({ onDesign, onRequest, onShellPreview, price, limit }: {
  onDesign: () => void; onRequest: () => void; onShellPreview: (appearance: ShellAppearance) => void; price: string; limit: number;
}) {
  return (
    <main id="main-content" tabIndex={-1} className="edition-archive edition-frame">
      <section className="edition-hero" aria-labelledby="edition-title">
        <div className="edition-hero-copy">
          <p className="edition-eyebrow">Edition Archive</p>
          <h1 id="edition-title">One core. A different story each time.</h1>
          <p className="edition-intro">You bring the artwork. Abdul designs the circuit, solders it, prints the shell, writes the code, and engraves each charm by hand.</p>
          <div className="edition-actions">
            <button className="edition-primary" type="button" onClick={onDesign}>Preview Trace with your art <ArrowRight size={22} aria-hidden="true" /></button>
            <button className="edition-secondary" type="button" onClick={onRequest}>Request a charm</button>
          </div>
          <p className="edition-terms">{limit} handmade pieces planned <span aria-hidden="true">·</span> {price} each <span aria-hidden="true">·</span> Free to request</p>
        </div>
        <figure className="edition-hero-image">
          <img src={editionImage('trace')} width={735} height={616} alt="Olive translucent Trace charm with an orange side button and a pixel cat on its screen" fetchPriority="high" />
          <figcaption><strong>TRACE / 001</strong> <span>· Design concept</span></figcaption>
        </figure>
      </section>
      <section id="shell-editions" className="edition-shelf" aria-labelledby="shelf-title">
        <h2 id="shelf-title" className="edition-kicker">In the<br className="edition-break" /> archive</h2>
        <div className="edition-studies">
          {([{ id: 'veil', label: 'Veil' }, { id: 'offset', label: 'Offset' }] as const).map(({ id, label }) => (
            <a href={`#study-${id}`} className="edition-study" key={id}>
              <img src={editionImage(id)} width={460} height={401} loading="lazy" alt="" />
              <span><strong>{label}</strong> <span className="edition-study-state">/ future study</span></span>
            </a>
          ))}
        </div>
      </section>
      <section className="edition-story" aria-labelledby="story-title">
        <p className="edition-eyebrow">From Abdul’s workbench</p>
        <h2 id="story-title">Make it about something.</h2>
        <p>A doodle from someone you love. A character you drew on a bus ride. A joke that only the two of you get. See how it reads on the little screen before you ask me to make it.</p>
        <ol>
          <li><strong>01 / Design</strong><span>I design the circuit and print the shell.</span></li>
          <li><strong>02 / Build</strong><span>I solder the parts and code how your artwork moves.</span></li>
          <li><strong>03 / Make it yours</strong><span>I engrave your piece and check it by hand.</span></li>
        </ol>
      </section>
      <ShellEditions onPreview={onShellPreview} />
    </main>
  );
}
