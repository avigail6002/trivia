import { backdropUrl } from './backdrops.js';
import '../styles/neutral.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FlipProvider, useFlipEngine } from './flip.js';
import { ScreenPaused, useOnce, usePhase, useViewport } from './hooks.js';
import { TIMED, isFire, nameVariants, unit01 } from './heat.js';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { sound } from './sound.js';
import { disposeConfetti } from './confetti.js';
import { AvatarPicker, Embers, LogoSettings, OwnLogo, InfoStrip, ThermalEdges, IntroCard, PausedOverlay, QuestionText, SoundControls, TimedMedia, TopBar, isBoomType } from './parts.jsx';
import QuestionView, { REVEAL_SCHEDULE } from './QuestionView.jsx';
import BoomView from './BoomView.jsx';
import MinesView from './MinesView.jsx';
import WordBoomView from './WordBoomView.jsx';
import SquadStage from './SquadViews.jsx';
import EventStage, { isEvent } from './event/EventStage.jsx';
import { EventAsk } from './event/EventAsk.jsx';
import { EventNumberBoom, EventWordBoom } from './event/EventBoom.jsx';
import { useSoft } from './event/soft.js';
import MistScene from './event/MistScene.jsx';
import EventMines from './event/EventMines.jsx';
import { Face } from './event/EventFace.jsx';
import TeamView, { teamLead } from './TeamView.jsx';
import { isTeamType, TeamChapterStrip } from './fireice.jsx';
import { TeamBadge } from './teamBadge.jsx';
import { SquadBadge } from './SquadBadge.jsx';
import DrawShow from './DrawShow.jsx';
import { GoFlash, IntroScene, PRE_STAGES, PreTicker, hasPreTimer, useBoomCard, useGoFlash } from './PreView.jsx';
import { PollResultView } from './PollView.jsx';
import WaitPage from './WaitPage.jsx';
import { ChapterEnd, EveningBoard, Lobby, Podium } from './boards.jsx';

const Q_STAGES = ['show', 'options', 'est_show', 'open', 'closed', 'est_open', 'est_closed', 'revealed'];
const NO_BOARD = ['intro', 'show', 'options', 'est_show', 'open', 'est_open', 'boom']; // בזמן מענה ובזמן בום לא מוצגת טבלה (SPEC §9)
const NONE = [];
const Q_BUSY = ['open', 'closed', 'est_open', 'est_closed'];
const FINALE_MS = 7000;
const DRAW_FROM = { all: 'מכל השחקנים', top: 'מבין המובילים בערב', chapter_top: 'מבין המובילים בפרק', list: 'מרשימת שמות' };

// "אש נגד קרח": שלבי הפריט הקבוצתי (docs/SPEC-teams.md B4). בסבב החי לא מכסים את המסך ב"מסך הקבוצות"
const TEAM_STAGES = ['teams', 'show', 'team', 'team_end'];
const NO_TEAMS_OVERLAY = ['team', 'boom', ...TIMED];

// איזו "סצנה" להציג לפי ה-snapshot
function sceneOf(state, now) {
  const { game, stage, question: q, chapter } = state;
  // משחק קבוצות: מסכי הקבוצות (לובי, מענה, חשיפה, טבלה, בחירת שחקני הגמר, סוף) – SquadViews.jsx
  // בחירת הנציגים לבום מוצגת עד until, ואז הבום עצמו
  if (state.squad && !(state.squad.until <= now)) return 'squad';
  if (game.status === 'ended') return 'podium';
  // פריט קבוצתי: מסך הקבוצות / כרטיס הסבב / הסבב החי / התוצאה – סצנה אחת (TeamView)
  if (stage === 'teams' || (isTeamType(q?.type) && TEAM_STAGES.includes(stage))) return state.team || stage === 'teams' ? 'team' : 'wait';
  // מסך הקבוצות שהמנחה מציגה (teams.show) – מעל כל מסך אחר, חוץ משאלה פתוחה / בום / סבב חי
  if (state.teams?.show && !NO_TEAMS_OVERLAY.includes(stage)) return 'teams';
  if (stage === 'chapter_end') return 'chapterEnd';
  if (game.status === 'draft' || !chapter) return 'lobby';
  if ((stage === 'media' || stage === 'media_after') && q?.media) return 'media';
  if (stage === 'idle') return chapter.item_no == null || chapter.item_no <= 1 ? 'chapterIntro' : 'wait';
  if (stage === 'intro') return q ? 'intro' : 'wait'; // מסך הסבר (בלי נוסח השאלה)
  // שדה מוקשים (סוג של שאלת בום): הלוח – מ-stage 'boom' ועד הלחיצה הבאה של המנחה (boom_end)
  if (q?.type === 'mines' && (stage === 'boom' || stage === 'boom_end')) return state.mines ? 'mines' : 'wait';
  // בום מילה ("המטרה") – WordBoomView.jsx
  if (state.boom?.kind === 'word' && (stage === 'boom' || stage === 'boom_end')) return 'wordboom';
  // בבום: ב-show מוצגת שאלת הבום (עם טיימר); סצנת הבום עצמה – רק מ-stage 'boom'
  if (stage === 'boom' || (q?.type === 'boom' && !PRE_STAGES.includes(stage))) return q || state.boom ? 'boom' : 'wait';
  if (stage === 'poll_result' && q) return 'pollResult';
  if (q && Q_STAGES.includes(stage)) return 'question';
  return 'wait';
}

// הבמה: בוחרת תצוגה לפי ה-snapshot ומנהלת רקע, צלילים ושכבות-על
// reel – רק להדמיה של דף הבית (Reel.jsx): { reveal: זמני שלבי החשיפה (מקוצרים), hit: זמני הפגיעה בבום,
// music: false – מנגינת הרקע בשליטת ההדמיה (כדי שלא תתחיל מחדש בכל הבזק) }
export default function ScreenStage({ state: raw, left, serverNow, demoBar, overlay, reel = null }) {
  const event = isEvent(raw);   // משחק מורחב של מוסד: עיצוב נפרד, טור לכל קבוצה (screen/event)
  const state = useSoft(raw, event);
  const rootRef = useRef(null);
  const run = useFlipEngine(rootRef);
  useLayoutEffect(() => { run(); });
  useScreenDocument();
  const vp = useViewport();
  const { stage } = state;

  const until = state.squad?.until ?? 0;
  const [, wake] = useState(0);
  useEffect(() => {
    const ms = until - serverNow();
    if (!until || ms <= 0) return undefined;
    const t = setTimeout(() => wake((n) => n + 1), ms + 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until]);
  const scene = sceneOf(state, serverNow());
  const phaseKey = `${state.chapter?.number}:${state.index}:${stage}`;
  const phase = usePhase(phaseKey, scene === 'question' && stage === 'revealed'
    ? (reel?.reveal || REVEAL_SCHEDULE) : NONE, Boolean(state.paused));
  usePausedMedia(rootRef, Boolean(state.paused));
  const finale = useFinale(state, scene);
  // שאלת בום: כרטיס "בום!" בתחילת שלב ההצגה, ואחריו השאלה עם הטיימר. מי שראה את שלב ההצגה לא יראה את הכרטיס שוב בפתיחת הניחושים
  const boomCard = useBoomCard(state, serverNow);
  const cardSeen = useRef(new Set());
  const cardKey = `${state.chapter?.number}:${state.index}`;
  if (event || (stage === 'show' && isBoomType(state.question?.type)) || state.squad?.view === 'pick') cardSeen.current.add(cardKey);
  const { intro: boomIntro, draw: boomDraw, endDraw } = useBoomIntro(state, scene, serverNow, cardSeen);

  useCues(state, { scene, phase, phaseKey, left, rootRef, music: reel?.music !== false });
  const timeUp = useTimeUp(state, scene);
  const goFx = useGoFlash(state);
  const preOn = PRE_STAGES.includes(stage) && (scene === 'intro' || scene === 'question');

  // מסך שנפתח כשמסך הסיום כבר מוצג: המנצחים (והתרועה שלהם) מחכים עד שחוזרים אליהם
  const endFirst = useRef(state.wait?.kind === 'end');
  if (!state.wait) endFirst.current = false;
  const showScene = endFirst.current ? 'none' : finale ? (finale.mines ? 'mines' : finale.word ? 'wordboom' : 'boom') : scene;
  const boomLike = showScene === 'boom' || showScene === 'mines' || showScene === 'wordboom';
  const teamScene = showScene === 'team' || showScene === 'teams';
  const showLB = !!state.showLeaderboard && !NO_BOARD.includes(stage) && ['question', 'chapterIntro', 'wait'].includes(scene);

  let view = null;
  const props = { state, phase, left, serverNow, vp };
  if (event && showScene === 'squad') view = <EventStage state={state} serverNow={serverNow} vp={vp} phases={reel?.phases} />;
  else if (event && showScene === 'boom') view = <EventNumberBoom {...props} finale={!!finale} />;
  else if (event && showScene === 'wordboom') view = <EventWordBoom {...props} />;
  else if (event && showScene === 'mines') view = <EventMines state={state} serverNow={serverNow} vp={vp} finale={!!finale} />;
  else if (event && showScene === 'question' && Q_BUSY.includes(stage)) view = <EventAsk {...props} />;
  else if (showScene === 'podium') view = <Podium state={state} />;
  else if (showScene === 'lobby') view = <Lobby state={state} />;
  else if (showScene === 'chapterEnd') view = <ChapterEnd key={`ce:${state.chapter?.number}`} state={state} />;
  else if (showScene === 'squad') view = <SquadStage state={state} serverNow={serverNow} vp={vp} />;
  else if (showScene === 'wordboom') view = <WordBoomView {...props} />;
  else if (showScene === 'boom') view = <BoomView {...props} finale={!!finale} hitSchedule={reel?.hit} />;
  else if (showScene === 'mines') view = <MinesView state={state} serverNow={serverNow} finale={!!finale} />;
  else if (teamScene) view = <TeamView state={state} serverNow={serverNow} overlay={showScene === 'teams'} />;
  else if (showScene === 'intro') view = <IntroScene state={state} serverNow={serverNow} />;
  else if (showScene === 'question') view = boomCard ? null : <QuestionView {...props} />;
  else if (showScene === 'pollResult') view = (
    <>
      <TopBar state={state} left={left} serverNow={serverNow} phase={5} />
      <PollResultView key={state.question.id} q={state.question} poll={state.poll} />
    </>
  );
  else if (showScene === 'media') view = <MediaView state={state} left={left} serverNow={serverNow} />;
  // בחירת אייקונים: מוצגת בכל שלב (גם באמצע המשחק), חוץ משאלה פתוחה ומהבום – אז השחקנים עונים והטלפון לא שואל על אייקון
  const picker = !!state.avatarPick && !boomLike && !(showScene === 'team' && ['show', 'team'].includes(stage)) && showScene !== 'intro' && !(showScene === 'question' && (TIMED.includes(stage) || PRE_STAGES.includes(stage)));

  const timed = scene === 'question' && TIMED.includes(stage) && !state.paused;
  const urgent = timed && left > 0 && left <= 5;
  const limit = state.time_limit_sec || 0;
  const frac = timed && limit ? Math.max(0, Math.min(1, left / limit)) : 1;
  const tLevel = !timed ? '' : left <= 5 ? 'sx-t-crit' : frac <= 0.25 ? 'sx-t-hot' : frac <= 0.5 ? 'sx-t-warm' : 'sx-t-calm';
  // סבב קבוצתי: הרקע חם בצד האש וקר בצד הקרח, לפי מי שמובילה (--lead)
  const lead = teamScene ? teamLead(state) : 0;
  const temp = teamScene ? (0.5 + lead * 0.4).toFixed(3) : roomTemp(state, scene, phase);
  // גוון אש וקרח: מסך ההסבר של שאלה קבוצתית
  const teamTint = showScene === 'intro' && isTeamType(state.intro?.type || state.question?.type);
  // גוון הבום: שאלת הבום בשלב ההצגה, והסבר על בום
  const boomTint = (showScene === 'question' && isBoomType(state.question?.type)) || (showScene === 'intro' && isBoomType(state.intro?.type || state.question?.type));
  const heatBg = (showScene === 'question' && !boomTint) || showScene === 'chapterIntro' || showScene === 'wait';
  // הלוגו האישי בפינה: בגדול במסכים המרכזיים; בזמן השאלות הוא בסרגל העליון, ואז הפינה מוסתרת (screen.css)
  const bigLogo = ['lobby', 'chapterIntro', 'wait', 'chapterEnd', 'podium'].includes(showScene) && !showLB;
  // במשחק מוסד הבום, מההסבר ועד הסוף, על הרקע הערפילי של אש וקרח
  const mist = event && (boomLike || boomTint || (showScene === 'squad' && state.squad?.view === 'pick'));
  const backdrop = mist ? null : backdropUrl(state.game?.settings?.backdrop);
  const cls = [
    'sx-root',
    event ? 'ev-root' : '',
    backdrop ? 'is-neutral' : '',
    mist ? 'is-mist' : '',
    heatBg ? 'sx-heatbg' : '',
    boomLike ? 'sx-boom' : '',
    showScene === 'mines' ? 'mn-root' : '',
    showScene === 'squad' ? `sq-root sq-is-${state.squad?.view}` : '',
    teamScene || teamTint ? 'fi-root' : '',
    boomTint ? 'sx-boomtint' : '',
    showScene === 'intro' ? 'sx-is-intro' : '',
    preOn && showScene === 'question' ? 'sx-pre-stage' : '',
    urgent ? 'sx-urgent' : '',
    tLevel,
    showScene === 'question' && stage !== 'revealed' ? 'sx-q-pre' : '',
    showScene === 'question' && stage === 'revealed' ? 'sx-reveal' : '',
    showScene === 'lobby' ? 'sx-is-lobby' : '',
    showScene === 'podium' || showScene === 'chapterEnd' ? 'sx-is-end' : '',
    state.paused ? 'is-paused' : '',
  ].join(' ');

  return (
    <LogoSettings value={state.game?.settings || null}>
    <FlipProvider value={run}>
    <ScreenPaused value={Boolean(state.paused)}>
      <div className={cls} ref={rootRef} style={{ '--temp': temp, '--lead': lead.toFixed(3) }}>
        {backdrop && <div className="sx-backdrop" style={{ backgroundImage: `url(${backdrop})` }} aria-hidden />}
        {mist && <MistScene bal={state.paused ? 0.02 : 0.14} power={state.paused ? 0.1 : 0.3} dim={0.7} speed={state.paused ? 0.04 : 1} />}
        <div className="sx-bg" aria-hidden><i /><i /><i /></div>
        <div className="sx-grad" aria-hidden><i /></div>
        {showScene !== 'podium' && !backdrop && !mist && <ThermalEdges />}
        {(showScene === 'boom' || showScene === 'wordboom') && <Embers />}
        {showScene === 'mines' && <Embers n={22} />}
        {teamScene && <Embers n={18} />}
        <div className="sx-vignette" aria-hidden />
        {timed && limit > 0 && <Fuse key={`${state.opened_at}:${stage}`} state={state} serverNow={serverNow} />}
        {urgent && <div key={left} className="sx-bigcount" aria-hidden>{left}</div>}
        <main className="sx-main">
          {view}
        </main>
        {state.chapter?.team && (showScene === 'question' || showScene === 'pollResult') && <TeamChapterStrip state={state} />}
        {/* במשחק מוסד "כולם ענו" כתוב מתחת לכל קבוצה, והבאנר היה מסתיר את השמות */}
        {timeUp && !(event && state.all_answered) && (state.all_answered ? <AllAnsweredFx key={timeUp} /> : <TimeUpFx key={timeUp} />)}
        {goFx && <GoFlash key={goFx} />}
        {preOn && !state.paused && hasPreTimer(state) && <PreTicker key={`${state.index}:${stage}`} pre={state.pre} serverNow={serverNow} />}
        {scene === 'chapterIntro' && <IntroCard state={state} kind="chapter" />}
        {scene === 'wait' && <IntroCard state={state} kind="wait" />}
        {boomDraw && (
          <DrawShow
            key={boomDraw.key} drawn={boomDraw.drawn} onDone={endDraw}
            players={boomDraw.pool.map((id) => state.players.find((p) => p.id === id)).filter(Boolean)}
            from={DRAW_FROM[state.chapter?.draw] || ''}
          />
        )}
        {boomIntro && <IntroCard key={boomIntro} state={state} kind="boom" />}
        {boomCard && !finale && <IntroCard key={`card:${cardKey}`} state={state} kind="boom" />}
        {showLB && <EveningBoard players={state.players} overlay sub={state.chapter ? `פרק ${state.chapter.number}` : null} />}
        {picker && <AvatarPicker players={state.players} />}
        {/* משחק קבוצות: המצטרפים מוצגים בכרטיסי הקבוצות – בלי בועות */}
        <JoinToasts players={state.players} lobby={scene === 'lobby' || !!state.squads} />
        {!picker && <OwnLogo className={`is-corner ${bigLogo ? 'is-big' : ''} ${showScene === 'lobby' ? 'is-lobby' : ''}`} />}
        {state.paused && !state.wait && <PausedOverlay />}
        {state.wait && <WaitPage kind={state.wait.kind} page={state.wait_page} settings={state.game.settings} phone={state.yemotPhone} code={state.game.join_code} />}
        {!state.wait && <InfoStrip state={state} />}
        <SoundControls />
        {overlay}
        {demoBar}
      </div>
    </ScreenPaused>
    </FlipProvider>
    </LogoSettings>
  );
}

// שלב מדיה: לפני השאלה (media) או אחריה (media_after) – המדיה על כל המסך
function MediaView({ state, left, serverNow }) {
  const { question: q, stage } = state;
  const after = stage === 'media_after';
  return (
    <div className={`sx-mediaview ${after ? 'is-after' : 'is-before'}`}>
      <TopBar state={state} left={left} serverNow={serverNow} phase={5} />
      <div className="sx-mediaview-stage">
        <TimedMedia key={`${q.id}:${stage}`} media={q.media} openedAt={state.opened_at} serverNow={serverNow} big />
      </div>
      {after && q.text && <div className="sx-mediaview-cap"><QuestionText q={q} small /></div>}
    </div>
  );
}

// בועה קטנה בצד (בגודל כפתור) כששחקן הצטרף באמצע המשחק, או חזר (התקשר שוב) אחרי ניתוק
function JoinToasts({ players, lobby }) {
  const seen = useRef(null);
  const wasOnline = useRef(null);
  const [list, setList] = useState([]);
  useEffect(() => {
    const ids = new Set(players.map((p) => p.id));
    const onNow = new Set(players.filter((p) => p.online).map((p) => p.id));
    if (seen.current && !lobby) {
      const fresh = players.filter((p) => !seen.current.has(p.id)).map((p) => ({ p, back: false }));
      const back = players.filter((p) => seen.current.has(p.id) && onNow.has(p.id) && !wasOnline.current.has(p.id))
        .map((p) => ({ p, back: true }));
      const all = [...fresh, ...back];
      if (all.length) {
        sound.play('bubble');
        const at = Date.now();
        setList((l) => [...l, ...all.map((x) => ({ ...x, at, key: `${x.p.id}:${at}` }))].slice(-3));
      }
    }
    seen.current = ids;
    wasOnline.current = onNow;
  }, [players, lobby]);
  useEffect(() => {
    if (!list.length) return undefined;
    const t = setTimeout(() => setList((l) => l.filter((x) => Date.now() - x.at < 4500)), 4600);
    return () => clearTimeout(t);
  }, [list]);
  if (!list.length) return null;
  return (
    <div className="sx-joins">
      {list.map(({ p, key, back }) => (
        <div key={key} className="sx-join-toast">
          <span className="fi-avwrap">{p.squad?.own ? <Face p={p} inside={false} mini size={35} /> : <><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={35} /><SquadBadge squad={p.squad} mini /></>}<TeamBadge team={p.team} mini /></span>
          <FitText as="b" min={0.7} variants={nameVariants(p.name)} />
          <span>{back ? 'חזר/ה 📞' : 'הצטרף/ה'}</span>
        </div>
      ))}
    </div>
  );
}

// מצב מסמך: גודל rem יחסי למסך ורקע כהה; ניקוי ביציאה
function useScreenDocument() {
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add('sx-html');
    return () => { html.classList.remove('sx-html'); disposeConfetti(); };
  }, []);
}

// הקפאה באמצע וידאו / אודיו: הנגינה נעצרת, וממשיכה אחר כך מאותה נקודה
function usePausedMedia(rootRef, paused) {
  useEffect(() => {
    if (!paused) return undefined;
    const playing = [...rootRef.current.querySelectorAll('video, audio')].filter((el) => !el.paused && !el.ended);
    playing.forEach((el) => el.pause());
    return () => playing.forEach((el) => { if (el.isConnected) el.play().catch(() => {}); });
  }, [rootRef, paused]);
}

// אם עברנו מהבום ישר לסוף הפרק בלי שראינו את הפגיעה – מציגים קודם את רגע הפגיעה.
// שדה מוקשים שהכריע את הפרק: קודם תוצאת השדה (השורדים ומה קיבלו), ורק אחר כך סוף הפרק
function useFinale(state, scene) {
  const [finale, setFinale] = useState(null);   // { key, mines? }
  const prevScene = useRef(scene);
  const seen = useRef(new Set());
  const mines = state.question?.type === 'mines';
  const winner = state.boom?.winner_id ?? state.chapter?.winner_id ?? null;
  const key = mines ? (state.mines?.result ? `${state.chapter?.number}:m${state.index}` : null)
    : winner != null ? `${state.chapter?.number}:${winner}` : null;
  useEffect(() => {
    if (mines) {
      if (scene === 'chapterEnd' && prevScene.current === 'mines' && key && !seen.current.has(key)) {
        seen.current.add(key);
        setFinale({ key, mines: true });
      }
    } else {
      const wasBoom = prevScene.current === 'boom' || prevScene.current === 'wordboom';
      if ((scene === 'boom' || scene === 'wordboom') && state.boom?.winner_id != null && key) seen.current.add(key);
      if (scene === 'chapterEnd' && wasBoom && key && !seen.current.has(key) && state.boom) {
        seen.current.add(key);
        setFinale({ key, word: state.boom.kind === 'word' });
      }
    }
    prevScene.current = scene;
  }, [scene, key, state.boom, mines]);
  useEffect(() => {
    if (!finale || state.paused) return undefined;
    const t = setTimeout(() => setFinale(null), FINALE_MS);
    return () => clearTimeout(t);
  }, [finale, state.paused]);
  return finale;
}

// כרטיס "שאלת בום" לזמן קצר בכניסה לבום – רק אם לא הוצג כבר לפני שאלת הבום (שלב show)
// פתיחת בום: אם השחקנים הוגרלו – קודם סצנת ההגרלה (DrawShow), ובסופה כרטיס הפתיחה של הבום
function useBoomIntro(state, scene, serverNow, cardSeen) {
  const [intro, setIntro] = useState(null);
  const [draw, setDraw] = useState(null);   // { key, pool, drawn }
  const prev = useRef(null);
  const key = `${state.chapter?.number}:${state.index}`;
  useEffect(() => {
    const was = prev.current;
    prev.current = scene;
    if (scene === 'mines') {
      // שדה מוקשים: אותה פתיחה – הגרלת השחקנים (אם מישהו לא עלה), ואז הכרטיס (אם לא הוצג לפני השאלה)
      const m = state.mines;
      if (!m || m.result || m.log.length) return;
      const fresh = (was && was !== 'mines') || (state.opened_at && serverNow() - state.opened_at < 4000);
      if (!fresh) return;
      const drawn = m.drawn && m.draw_pool?.length > 1 ? m.players.filter((id) => m.draw_pool.includes(id)) : [];
      if (drawn.length && drawn.length < m.draw_pool.length) setDraw({ key, pool: m.draw_pool, drawn });
      else if (!cardSeen.current.has(key)) setIntro(key);
      return;
    }
    if ((scene !== 'boom' && scene !== 'wordboom') || state.boom?.winner_id != null) return;
    const fresh = (was && was !== scene) || (state.opened_at && serverNow() - state.opened_at < 4000);
    if (!fresh || state.boom?.guesses?.length) return;
    const b = state.boom;
    const drawn = b?.drawn && b.pool?.length > 1 ? (b.finalists || []).filter((id) => b.pool.includes(id)) : [];
    if (drawn.length && drawn.length < b.pool.length) setDraw({ key, pool: b.pool, drawn });
    else if (!cardSeen.current.has(key)) setIntro(key);   // הכרטיס כבר הוצג לפני השאלה – ישר לניחושים
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, key]);
  useEffect(() => {
    if (!intro) return undefined;
    const t = setTimeout(() => setIntro(null), 3300);
    return () => clearTimeout(t);
  }, [intro]);
  const endDraw = useCallback(() => { setDraw((d) => { if (d && !cardSeen.current.has(d.key)) setIntro(d.key); return null; }); }, [cardSeen]);
  if (scene !== 'boom' && scene !== 'mines' && scene !== 'wordboom') return { intro: null, draw: null, endDraw };
  return { intro, draw: draw && draw.key === key ? draw : null, endDraw };
}

// צלילים לפי מעברים בין snapshots
function useCues(state, { scene, phase, phaseKey, left, rootRef, music }) {
  const shake = (kind = 'sx-shake-sm') => {
    const el = rootRef.current;
    if (!el) return;
    el.classList.remove('sx-shake-sm', 'sx-shake-lg');
    void el.offsetWidth;
    el.classList.add(kind);
    setTimeout(() => el.classList.remove(kind), 700);
  };
  const prev = useRef({});
  const { stage, index } = state;
  const lobby = scene === 'lobby';

  // הגעת תגובות (diff לפי player_id+kind) / הצטרפות ללובי
  useEffect(() => {
    const p = prev.current;
    const keys = new Set(state.responses.filter((r) => r.kind !== 'gallery').map((r) => `${r.player_id}:${r.kind}`));
    if (p.index === index && p.respKeys) {
      let fresh = 0;
      keys.forEach((k) => { if (!p.respKeys.has(k)) fresh++; });
      if ((fresh || state.counts?.answered > p.answered) && TIMED.includes(stage)) sound.play('pop');
    }
    p.respKeys = keys;
    p.answered = state.counts?.answered ?? 0;
    const ids = new Set(state.players.map((x) => x.id));
    if (lobby && p.lobbyIds) {
      let joined = 0;
      ids.forEach((id) => { if (!p.lobbyIds.has(id)) joined++; });
      if (joined) sound.play('bubble');
    }
    p.lobbyIds = lobby ? ids : null;
    p.index = index;
  }, [state.responses, state.counts, state.players, index, lobby, stage]);

  // מעברי שלבים
  useEffect(() => {
    const p = prev.current;
    const before = p.stageKey;
    p.stageKey = `${index}:${stage}`;
    if (!before || before === p.stageKey || lobby) return;
    const wasPre = PRE_STAGES.includes(String(before).split(':')[1]);
    if (stage === 'open' || stage === 'est_open') sound.play(wasPre ? 'go' : 'open');
    if (stage === 'intro') sound.play('chime');
    const bang = () => { sound.play('boomIntro'); setTimeout(() => { sound.play('boomBlast'); shake('sx-shake-lg'); }, 900); };
    if (stage === 'show' && isBoomType(state.question?.type) && state.pre?.card_ms > 0) bang();   // כרטיס "בום!" לפני השאלה
    if (stage === 'boom') {
      if (String(before).split(':')[1] === 'show') sound.play('go');   // הכרטיס כבר נשמע – עכשיו רק פתיחת הניחושים
      else if (!isEvent(state)) bang();   // במשחק מוסד הכרטיס עצמו משמיע (event/EventMoments.jsx)
    }
    if (stage === 'closed' || stage === 'est_closed') {
      if (state.all_answered) sound.play('chime');   // כולם ענו לפני סוף הטיימר
      else { shake('sx-shake-lg'); sound.play('timeup'); }
      sound.play('suspense'); sound.play('riser');
    }
    if (stage === 'idle' && scene === 'chapterIntro') sound.play('chapter');
    if (stage === 'media' || stage === 'media_after') sound.play('mediaIn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, stage, lobby]);

  // פתיחת מסך בחירת האייקונים
  useEffect(() => {
    const was = prev.current.pick;
    prev.current.pick = !!state.avatarPick;
    if (state.avatarPick && was === false) sound.play('chime');
  }, [state.avatarPick]);

  // הטיימר: מחצית הזמן – טיק כל שנייה; 10 אחרונות – דופק; 5 אחרונות – טיק חד + דופק חזק
  const limit = state.time_limit_sec || 0;
  const running = scene === 'question' && TIMED.includes(stage) && !state.paused;
  useEffect(() => {
    if (!running || left <= 0) return;
    if (left > 5 && limit && left <= limit / 2) sound.play('tick');
    if (left <= 10 && left > 5) sound.play('heartbeat');
    if (left > 5) return;
    sound.play(left <= 3 ? 'tickHi' : 'tick');
    sound.play(left <= 3 ? 'heartbeatHard' : 'heartbeat');
    if (left <= 3) shake('sx-shake-sm');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, running]);

  // שכבת מתח רציפה בזמן שהשעון רץ
  useEffect(() => {
    if (!running || left <= 0) { sound.tension(null); return; }
    sound.tension(limit ? 1 - left / limit : 0.5);
  }, [running, left, limit]);
  useEffect(() => () => sound.tension(null), []);

  // מוזיקת רקע: מלאה בין השאלות, חלשה יותר כשהשעון רץ. בבום – מנגינה קצבית ודרמטית משלה,
  // שנעצרת ברגע ההכרעה (מקום לפיצוץ ולתרועה). שקטה בזמן וידאו/אודיו של שאלה (כדי לא להתנגש בקול שלהם)
  const mkind = state.question?.media?.kind;
  const mediaSound = (mkind === 'video' || mkind === 'audio')
    && (scene === 'media' || (scene === 'question' && state.question?.media?.mode === 'with' && stage !== 'revealed'));
  const boomScene = scene === 'boom' || scene === 'mines' || scene === 'wordboom';
  const boomDecided = scene === 'mines' ? state.mines?.result != null : boomScene && state.boom?.winner_id != null;
  // סבב קבוצתי: מנגינה קצבית ושקטה (כמו בהדמיה) מכרטיס הסבב ועד ההכרעה; אחריה – רגועה ושקטה
  const teamLive = scene === 'team' && (stage === 'show' || stage === 'team');
  const teamEnd = scene === 'team' && stage === 'team_end';
  const musicStyle = !state.wait && (boomScene || teamLive) ? 'boom' : 'calm';
  const musicLevel = state.wait ? 0.6 : mediaSound || boomDecided ? 0 : state.paused ? 0.3 : teamLive ? 0.3 : teamEnd ? 0.2 : boomScene ? 0.8 : running ? 0.5 : 1;
  useEffect(() => { if (music) sound.music(musicLevel, musicStyle); }, [musicLevel, musicStyle, music]);
  useEffect(() => () => { if (music) sound.music(0); }, [music]);

  // שלבי החשיפה
  useEffect(() => {
    if (scene !== 'question' || stage !== 'revealed') return;
    const elim = (state.elimination?.eliminated || []).length;
    const out = state.game.settings?.eliminated_mode !== 'gallery';
    if (phase === 0) sound.play('reveal');
    if (phase === 1) {
      const kind = state.question?.type === 'poll' ? 'estimate' : 'answer';
      const fire = state.responses.some((r) => r.kind === kind && isFire(r.accuracy));
      sound.play(fire ? 'crown' : 'pop');
      if (fire) sound.play('ignite');
    }
    if (phase === 2) sound.play('swoosh');
    if (phase === 3 && elim) { sound.play('iceRise'); sound.play('shatter'); }
    if (phase === 3 && !elim) sound.play('points');
    if (phase === 4 && elim) sound.play(out ? 'fall' : 'swoosh');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseKey, phase]);
}

// "הזמן נגמר": מופעל רק במעבר אמיתי משאלה פתוחה לסגורה (לא בטעינת דף באמצע), ונעלם אחרי 2.8 שניות
function useTimeUp(state, scene) {
  const { stage, index } = state;
  const prev = useRef(null);
  const [fx, setFx] = useState(null);
  useEffect(() => {
    const was = prev.current;
    const key = `${state.chapter?.number}:${index}:${stage}`;
    prev.current = { key, stage };
    const closed = stage === 'closed' || stage === 'est_closed';
    if (!was || !closed || scene !== 'question' || state.paused) return undefined;
    if (!(was.stage === 'open' || was.stage === 'est_open')) return undefined;
    setFx(key);
    const t = setTimeout(() => setFx((f) => (f === key ? null : f)), 2800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, index]);
  // רק בשלב שבו הופיע: מי שממשיך מהר לחשיפה לא יראה את העשן מעל התשובה
  return fx === `${state.chapter?.number}:${index}:${stage}` ? fx : null;
}

// עשן שממלא את המסך, גל הדף אפור וחותמת "הזמן נגמר!" – הפתיל כבה
const SMOKE = Array.from({ length: 16 }, (_, i) => ({
  x: (i * 61) % 100, y: 55 + ((i * 37) % 45), s: 22 + ((i * 13) % 18), d: (i % 6) * 0.07, dx: ((i * 29) % 21) - 10,
}));
function TimeUpFx() {
  return (
    <div className="sx-timeup" aria-hidden>
      <div className="sx-timeup-dim" />
      <div className="sx-timeup-smoke">
        {SMOKE.map((p, i) => (
          <i key={i} style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.s}rem`, height: `${p.s}rem`, animationDelay: `${p.d}s`, '--dx': `${p.dx}rem` }} />
        ))}
      </div>
      <div className="sx-timeup-ring" />
      <div className="sx-timeup-stamp"><span>⏱</span>הזמן נגמר!</div>
    </div>
  );
}

// כולם ענו לפני סוף הטיימר: באנר קטן בתחתית (במקום "הזמן נגמר" על כל המסך)
function AllAnsweredFx() {
  return (
    <div className="sx-go sx-allin" aria-hidden>
      <div className="sx-go-banner"><span>✓</span>כולם ענו!</div>
    </div>
  );
}

// פתיל בוער לרוחב המסך – מתקצר עד סוף הזמן
function Fuse({ state, serverNow }) {
  const total = (state.time_limit_sec || 1) * 1000;
  // מחושב פעם אחת בלבד – אחרת הפתיל קופץ קדימה בכל רענון ונגמר מוקדם
  const elapsed = useOnce(`${state.opened_at}:${total}`, () => Math.max(0, Math.min(total, serverNow() - (state.opened_at || 0))));
  return (
    <div className="sx-fuse" aria-hidden>
      <i style={{ animationDuration: `${total}ms`, animationDelay: `${-elapsed}ms` }} />
    </div>
  );
}

// "טמפרטורת החדר": ממוצע החום של התשובות אחרי החשיפה (0 קפוא – 1 רותח)
function roomTemp(state, scene, phase) {
  if (scene !== 'question' || state.stage !== 'revealed' || phase < 1) return 0.5;
  const kind = state.question?.type === 'poll' ? 'estimate' : 'answer';
  const vals = state.responses.filter((r) => r.kind === kind).map((r) => unit01(r.accuracy)).filter((v) => v != null);
  if (!vals.length) return 0.5;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
}
