import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import { iconOf } from './IconGrid.jsx';
import ICONS from '../../../shared/icons.json';

// פעולות על כמה שחקנים יחד – בדף השחקנים ובלוח המנחה: חלון אישור → השרת → הודעה.
// מחזירות false אם בוטל / נכשל, ואחרת את מה שצריך להציג למשתמש: { title, lines } או null (הכול הצליח).
// who(n) – למי, לכותרת כשיש יותר משחקן אחד (למשל "5 השחקנים המסומנים", "כל 12 השחקנים")

const to = (w) => (/^\d/.test(w) ? `ל-${w}` : `ל${w}`);

// בחירת אייקון אקראי מהרשימה לכל שחקן – פנוי בכל המשחקים שלו. מי שיש לו תמונה – נשאר עם התמונה.
// gameId – המשחק שעובדים בו (האייקון יהיה פנוי גם בו)
export function useAutoIcons() {
  const toast = useToast();
  const confirm = useConfirm();
  return async (chosen, { who, gameId = null }) => {
    const withImage = chosen.filter((p) => p.avatar?.url);
    const withIcon = chosen.filter((p) => !p.avatar?.url && iconOf(p.avatar_text));
    const without = chosen.filter((p) => !p.avatar?.url && !iconOf(p.avatar_text));
    const withWord = without.filter((p) => p.avatar_text);
    if (!without.length && !withIcon.length) { toast(chosen.length === 1 ? 'לשחקן יש תמונה' : 'לכל השחקנים האלה יש תמונה – אין למי לבחור אייקון', 'error'); return false; }
    const n = chosen.length;
    const ok = await confirm({
      icon: '😀', tone: 'info',
      title: n === 1 ? `בחירת אייקון ל${chosen[0].name}` : `בחירת אייקונים ${to(who(n))}`,
      text: without.length
        ? `${without.length === 1 ? 'שחקן אחד יקבל' : `${without.length} שחקנים יקבלו`} אייקון אקראי מהרשימה.`
        : 'לכל השחקנים כבר יש אייקון מהרשימה. אפשר להגריל לכולם אייקונים חדשים.',
      body: (
        <ul>
          <li>אף פעם לא אייקון ששחקן אחר כבר בחר באותו משחק</li>
          {withIcon.length > 0 && without.length > 0 && <li><b>{withIcon.length}</b> כבר בחרו אייקון – {withIcon.length === 1 ? 'שומר' : 'שומרים'} עליו, אלא אם בוחרים "אייקונים חדשים לכולם"</li>}
          {withWord.length > 0 && <li><b>{withWord.length}</b> עם מילה באייקון – המילה תוחלף באייקון</li>}
          {withImage.length > 0 && <li><b>{withImage.length}</b> עם תמונה – נשארים עם התמונה</li>}
          <li>אפשר לשנות אחר כך לכל שחקן בעריכה</li>
        </ul>
      ),
      ok: without.length ? `בחירת אייקונים (${without.length})` : `אייקונים חדשים לכולם (${withIcon.length})`,
      extra: without.length && withIcon.length ? { label: `אייקונים חדשים לכולם (${without.length + withIcon.length})`, value: 'replace' } : null,
    });
    if (!ok) return false;
    const replace = ok === 'replace' || !without.length;
    try {
      const r = await api('/api/players/auto-icons', {
        method: 'POST',
        body: { ids: (replace ? [...without, ...withIcon] : without).map((p) => p.id), game_id: gameId ? Number(gameId) : null, replace },
      });
      toast(r.assigned === 1 ? 'נבחר אייקון לשחקן אחד' : `נבחרו אייקונים ל-${r.assigned} שחקנים`, r.assigned ? 'ok' : 'error');
      const lines = [
        r.full > 0 && `${r.full === 1 ? 'לשחקן אחד' : `ל-${r.full} שחקנים`} לא נשאר אייקון פנוי – יש ${ICONS.length} אייקונים, ובאותו משחק אין שני שחקנים עם אותו אייקון`,
        r.locked > 0 && `${r.locked === 1 ? 'שחקן אחד משתתף' : `${r.locked} שחקנים משתתפים`} גם במשחקים של חשבונות אחרים, ולכן האייקון לא שונה`,
      ].filter(Boolean);
      return lines.length ? { title: 'חלק מהשחקנים לא קיבלו אייקון:', lines } : null;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };
}

// איפוס נקודות. gameId – במשחק הזה (gameName – לחלון האישור); בלי gameId – בכל המשחקים של השחקנים,
// ו-all (למנהלת) – גם במשחקים של הלקוחות. points(p) – הנקודות שמוצגות לשחקן (רק מי שיש לו נקודות נשלח).
// התשובות, ההדחות והניצחונות בפרקים נשארים
export function useResetPoints() {
  const toast = useToast();
  const confirm = useConfirm();
  return async (chosen, { who, points, gameId = null, gameName = '', all = false }) => {
    const withPoints = chosen.filter((p) => points(p) > 0);
    if (!withPoints.length) { toast(chosen.length === 1 ? 'לשחקן אין נקודות לאפס' : 'לשחקנים האלה אין נקודות לאפס', 'error'); return false; }
    const n = withPoints.length;
    const where = gameId ? (gameName ? `במשחק "${gameName}"` : 'במשחק הזה') : all ? 'בכל המשחקים במערכת (גם של הלקוחות)' : 'בכל המשחקים שלך';
    const ok = await confirm({
      title: n === 1 ? `לאפס את הנקודות של ${withPoints[0].name}?` : `לאפס את הנקודות של ${who(n)}?`,
      text: `הניקוד ${where} יחזור ל-0, כולל בונוס הבום. אי אפשר לבטל.`,
      body: (
        <ul>
          <li>התשובות, ההדחות והניצחונות בפרקים – <b>נשארים</b>{gameId && ', והמשחק ממשיך מאותו מקום'}</li>
          {chosen.length > n && <li><b>{chosen.length - n}</b> {chosen.length - n === 1 ? 'מהמסומנים בלי נקודות – לא משתנה' : 'מהמסומנים בלי נקודות – לא משתנים'}</li>}
          {!gameId && <li>הנקודות נשמרות לכל משחק בנפרד – לאיפוס במשחק אחד, בחרו אותו ברשימת המשחקים</li>}
          <li>במשחק שנמצא באמצע שאלה או בום – אפשר לאפס רק אחרי החשיפה</li>
        </ul>
      ),
      ok: 'איפוס נקודות', tone: 'danger',
    });
    if (!ok) return false;
    const ids = withPoints.map((p) => p.id);
    try {
      const r = gameId
        ? await api(`/api/games/${gameId}/players/reset-points`, { method: 'POST', body: { player_ids: ids } })
        : await api('/api/players/reset-points', { method: 'POST', body: { ids, all } });
      toast(!r.reset ? 'לא היו נקודות לאפס' : r.reset === 1 ? 'הנקודות של שחקן אחד אופסו' : `הנקודות של ${r.reset} שחקנים אופסו`, r.reset ? 'ok' : 'error');
      return r.busy?.length
        ? { title: 'לא אופס במשחקים שנמצאים עכשיו באמצע שאלה או בום (אפשר לאפס בהם אחרי החשיפה):', lines: r.busy }
        : null;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };
}
