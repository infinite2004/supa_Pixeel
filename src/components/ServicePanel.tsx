import { useState, type ReactNode, type Ref } from 'react';
import { ArrowRight, Upload, Wrench } from 'lucide-react';

interface ServicePanelProps {
  title: string;
  editionName: string;
  editionId: string;
  label: string;
  isTrace: boolean;
  titleRef: Ref<HTMLHeadingElement>;
  artwork: ReactNode;
  physicalPreview: ReactNode;
  advancedPreview: ReactNode | null;
  tools: ReactNode;
  makerExport?: ReactNode;
  galleryNote?: string;
  hasSourceImage: boolean;
  contrast: number;
  onContrast: (value: number) => void;
  engraving: string;
  onEngraving: (value: string) => void;
  onReplace: () => void;
  onReview: () => void;
  onExitAdvanced: () => void;
}

export function ServicePanel(p: ServicePanelProps) {
  const [view, setView] = useState<'device' | 'pixels'>('device');
  const switchView = (next: 'device' | 'pixels') => {
    p.onExitAdvanced();
    setView(next);
  };
  return (
    <section className="service-panel" aria-labelledby="service-heading">
      <div className="service-panel-inner">
        <div className="service-index">
          <h1 id="service-heading" ref={p.titleRef} tabIndex={-1}>{p.title}</h1>
          <span>{p.editionName} / {p.editionId}</span>
        </div>
        {p.galleryNote && <p className="service-gallery-note">{p.galleryNote}</p>}
        {p.makerExport}
        <div className="service-viewport" aria-label={p.advancedPreview ? 'Technical preview' : view === 'device' ? 'Live shell preview' : 'Pixel editing surface'}>
          <span className="service-calibration service-calibration-left" aria-hidden="true">{p.editionName} / {p.editionId}</span>
          <span className="service-calibration service-calibration-right" aria-hidden="true">128 × 64 OLED</span>
          <div className={`service-view-content ${view === 'pixels' && !p.advancedPreview ? 'service-edit-view' : ''}`}>
            {p.advancedPreview ?? (view === 'device' ? p.physicalPreview : null)}
            <div hidden={view !== 'pixels' || !!p.advancedPreview} className="service-pixel-surface">{p.artwork}</div>
          </div>
        </div>
        <div className="service-modes" role="group" aria-label="Display mode">
          <button type="button" aria-pressed={view === 'device' && !p.advancedPreview} onClick={() => switchView('device')}>
            {p.isTrace ? 'On Trace' : 'On shell'}
          </button>
          <button type="button" aria-pressed={view === 'pixels' && !p.advancedPreview} onClick={() => switchView('pixels')}>Edit pixels</button>
        </div>
        <div className="service-toolbar" aria-label="Workbench controls">
          <button type="button" className="service-control" onClick={p.onReplace}><Upload size={16} aria-hidden="true" />Replace art</button>
          <div className="service-contrast">
            <label htmlFor="service-contrast">Contrast</label>
            <output htmlFor="service-contrast">{p.contrast}%</output>
            <input id="service-contrast" type="range" min={50} max={200} step={5} value={p.contrast} disabled={!p.hasSourceImage}
              onChange={e => p.onContrast(Number(e.target.value))}
              aria-describedby={!p.hasSourceImage ? 'service-contrast-help' : undefined} />
            {!p.hasSourceImage && <span id="service-contrast-help" className="service-muted">Original image needed for contrast</span>}
          </div>
          <details className="service-tools">
            <summary className="service-control"><Wrench size={15} aria-hidden="true" />Tools</summary>
            <div className="service-tools-content">{p.tools}</div>
          </details>
        </div>
        <details className="service-engraving">
          <summary>Engraving <span>Optional{p.engraving.trim() ? ` · ${p.engraving}` : ''}</span></summary>
          <label htmlFor="service-engraving-input">Text for the bezel</label>
          <input id="service-engraving-input" maxLength={14} value={p.engraving} onChange={e => p.onEngraving(e.target.value)}
            aria-describedby="service-engraving-limit" />
          <span id="service-engraving-limit">{p.engraving.length}/14</span>
        </details>
        <div className="service-footer">
          <p><strong>{p.label || 'Untitled artwork'}</strong>{p.isTrace ? ' · No payment now' : ' · Study only. Requests use Trace.'}</p>
          <button className="service-primary" type="button" onClick={p.onReview}>{p.isTrace ? 'Review request' : 'Review with Trace'} <ArrowRight size={20} aria-hidden="true" /></button>
        </div>
      </div>
    </section>
  );
}
