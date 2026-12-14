// A deliberately small standalone SVG subset. Files are rasterized through an
// image object, not injected into the page. Export SVGs with external resources
// or complex features as PNG rather than silently stripping artwork.
const svgNS = 'http://www.w3.org/2000/svg';
const elements = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polygon', 'polyline', 'title', 'desc']);
const attributes = new Set([
  'viewBox', 'width', 'height', 'preserveAspectRatio', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'transform', 'fill', 'fill-rule',
  'fill-opacity', 'stroke', 'stroke-width', 'stroke-linejoin', 'stroke-linecap',
  'stroke-opacity', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'opacity',
]);

export function prepareSvgArtwork(bytes: Uint8Array): Blob {
  const unsupported = () => new Error('Use a simple, self-contained SVG without styles or linked assets, or export it as PNG.');
  if (bytes.length > 128 * 1024) throw new Error('SVGs must be 128 KB or smaller. Export larger designs as PNG.');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (/<!doctype|<!entity|<\?(?!xml\s)/i.test(text)) throw unsupported();
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.namespaceURI !== svgNS || root.localName !== 'svg') throw unsupported();
  const nodes = [root, ...root.querySelectorAll('*')];
  if (nodes.length > 1024) throw unsupported();
  for (const node of nodes) {
    if (node.namespaceURI !== svgNS || !elements.has(node.localName) || (node !== root && node.localName === 'svg')) throw unsupported();
    for (const attr of Array.from(node.attributes)) {
      if (node === root && attr.name === 'xmlns' && attr.value === svgNS) continue;
      if (attr.namespaceURI || !attributes.has(attr.name) || /url\s*\(/i.test(attr.value)) throw unsupported();
    }
    if (Array.from(node.childNodes).some((child) => child.nodeType === Node.PROCESSING_INSTRUCTION_NODE)) throw unsupported();
  }
  const length = (v: string | null) => v && /^\s*(?:\d+(?:\.\d+)?|\.\d+)(?:px)?\s*$/.test(v) ? Number.parseFloat(v) : 0;
  const view = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (view && (view.length !== 4 || !view.every(Number.isFinite) || view[2] <= 0 || view[3] <= 0)) throw unsupported();
  const width = length(root.getAttribute('width')) || view?.[2] || 0;
  const height = length(root.getAttribute('height')) || view?.[3] || 0;
  if (!(width > 0 && height > 0 && width <= 4096 && height <= 4096 && width * height <= 12_000_000)) {
    throw new Error('Give the SVG a usable viewBox or dimensions up to 4,096 pixels per side and 12 megapixels.');
  }
  root.setAttribute('width', String(Math.ceil(width)));
  root.setAttribute('height', String(Math.ceil(height)));
  return new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' });
}
