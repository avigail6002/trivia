import silk from '../assets/backdrops/silk.webp';
import dusk from '../assets/backdrops/dusk.webp';
import hall from '../assets/backdrops/hall.webp';
import fireIce from '../assets/backdrops/fire-ice.webp';
import LIST from '../../../shared/backdrops.json';

// רקעים ניטרליים למסך ההקרנה (settings.backdrop). ריק = אש וקרח
const URLS = { silk, dusk, hall };
export const FIRE_ICE = fireIce;   // צילום של הרקע הרגיל, רק לתמונה בבחירה
export const BACKDROPS = LIST.map((b) => ({ ...b, url: URLS[b.k] }));
// רקע שהועלה למשחק מורחב נשמר בשם הקובץ שלו
export const uploadedUrl = (file) => `/brand-assets/${encodeURIComponent(file)}`;
export const backdropUrl = (k) => URLS[k] || (/^backdrop-[a-f0-9]+\.(png|jpg)$/.test(k) ? uploadedUrl(k) : null);
