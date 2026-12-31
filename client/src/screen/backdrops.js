import silk from '../assets/backdrops/silk.webp';
import dusk from '../assets/backdrops/dusk.webp';
import hall from '../assets/backdrops/hall.webp';
import LIST from '../../../shared/backdrops.json';

// רקעים ניטרליים למסך ההקרנה (settings.backdrop). ריק = אש וקרח
const URLS = { silk, dusk, hall };
export const BACKDROPS = LIST.map((b) => ({ ...b, url: URLS[b.k] }));
export const backdropUrl = (k) => URLS[k] || null;
