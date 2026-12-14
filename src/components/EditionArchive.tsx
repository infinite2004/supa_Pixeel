import { ArrowRight } from 'lucide-react';
import { ShellEditions } from './ShellEditions';
import { ARTIST_EDITION, type ShellAppearance } from '../utils/shellStudies';
import { editionImage } from '../utils/editionImage';

const PROCESS = [
  { name: 'Upload artwork', description: 'Bring a PNG, JPG, WebP, or simple SVG. Or start with one of ours.' },
  { name: 'See it on Trace', description: 'Preview your art on a 128 × 64 OLED. Add an engraving if you like.' },
  { name: 'Send a request', description: 'Ask Abdul to make it. Free to request, with no payment or reservation.' },
];
const DETAILS = [
  ['seam', 'Printed shell seam'],
  ['switch', 'Orange side switch'],
  ['loop', 'Keyring mount'],
];

export function EditionArchive({ onDesign, onArtistStarter, onShellPreview, price, limit }: {
  onDesign: () => void; onArtistStarter: () => void; onShellPreview: (appearance: ShellAppearance) => void; price: string; limit: number;
}) {
  return (
    <main id="main-content" tabIndex={-1} className="edition-archive edition-frame fm-archive">
      <section className="fm-hero" aria-labelledby="edition-title">
        <div className="fm-copy">
          <p className="edition-eyebrow">Trace / 001 <span>· Design concept</span></p>
          <h1 id="edition-title">Built to carry your art.</h1>
          <p className="fm-intro">You bring the artwork. Abdul designs the circuit, solders it, prints the shell, writes the code, and engraves each charm by hand.</p>
          <button className="edition-primary fm-primary" type="button" onClick={onDesign}>Design your Trace <ArrowRight size={24} aria-hidden="true" /></button>
          <p className="edition-terms fm-terms">{price.replace(/\.00$/, '')} if approved <span aria-hidden="true">·</span> {limit}-piece first run <span aria-hidden="true">·</span> Free request</p>
        </div>
        <figure className="fm-figure">
          <div className="fm-render">
            <img src={editionImage('trace')} width={735} height={616} alt="Trace concept: a translucent olive OLED charm, orange side switch, steel ring, and a pixel cat on the display" fetchPriority="high" />
          </div>
          <span className="fm-screen-label" aria-hidden="true">128 × 64 OLED</span>
          <figcaption>Concept render</figcaption>
        </figure>
        <ol className="fm-process" aria-label="How to make a Trace request">
          {PROCESS.map(({name,description}, index) => (
            <li key={name}>
              <span className="fm-step-code" aria-hidden="true">0{index + 1} /</span>
              <h2>{name}</h2>
              <p>{description}</p>
            </li>
          ))}
        </ol>
      </section>
      <div className="fm-strip">
        <section className="fm-details" aria-labelledby="detail-heading">
          <h2 id="detail-heading" className="edition-kicker">Handwork<br /> details</h2>
          {DETAILS.map(([id, name]) => (
            <figure key={id}>
              <img src={`${import.meta.env.BASE_URL}assets/field-manual/${id}.webp`} width={420} height={422} loading="lazy" alt="" />
              <figcaption>{name}</figcaption>
            </figure>
          ))}
        </section>
        <section id="shell-editions" className="fm-archive-strip" aria-labelledby="shelf-title">
          <h2 id="shelf-title" className="edition-kicker">In the<br /> archive</h2>
          {([{ id:'veil',label:'Veil' },{ id:'offset',label:'Offset' }] as const).map(({id,label}) => (
            <a href={`#study-${id}`} className="fm-study" key={id}>
              <img src={editionImage(id)} width={460} height={401} loading="lazy" alt="" />
              <span><strong>{label} /</strong><span>Future study</span></span>
            </a>
          ))}
        </section>
      </div>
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
      <section id="artist-edition" className="grid gap-6 items-center border-b border-zinc-400 py-8 sm:py-12 md:grid-cols-2" aria-labelledby="artist-edition-title">
        <figure className="min-w-0">
          <img src={editionImage('artist')} width={880} height={660} alt="Cobalt Artist Edition concept with a silver switch and monochrome pixel artwork" loading="lazy" className="block w-full max-h-[420px] object-contain" />
          <figcaption className="mt-2 text-xs font-mono uppercase text-zinc-700">Concept render · AE–01</figcaption>
        </figure>
        <div>
          <p className="edition-eyebrow">Separate studio study</p>
          <h2 id="artist-edition-title" className="mt-4 text-3xl sm:text-5xl font-bold tracking-tight">Artist Edition</h2>
          <p className="mt-3 max-w-md text-zinc-700">{ARTIST_EDITION.idea}</p>
          <p className="mt-2 text-sm text-zinc-600">Preview with your art. Not part of the Trace batch or available to order.</p>
          <button type="button" className="edition-primary fm-primary" onClick={() => onShellPreview(ARTIST_EDITION.appearance)}>Preview Artist Edition <ArrowRight size={22} aria-hidden="true" /></button>
          <button type="button" onClick={onArtistStarter} className="ml-0 mt-3 block min-h-11 text-sm font-semibold underline underline-offset-4">Try the Paper Steps sample (replaces current art)</button>
        </div>
      </section>
      <ShellEditions onPreview={onShellPreview} />
    </main>
  );
}
