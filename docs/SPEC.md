# אפיון: "חם וקר" – גרסה 2

מסמך זה הוא החוזה המשותף בין השרת, מסך ההקרנה ומערכת הניהול. כל שינוי בחוזה – מעדכנים כאן.
ממשק המשתמש בעברית ו-RTL. השחקנים עונים מטלפון כשר (ימות המשיח) בהקשה 1–6.

## 1. רעיון המשחק
- לכל שאלה 2–6 תשובות, ולכל תשובה **אחוז נכונות** (0–100). 100 = "רותח" (הכי מדויק), 0 = "קפוא" (לגמרי לא בכיוון).
- על המסך יש **מד חום** (מקפוא בכחול לרותח באדום). כל שחקן מיוצג ב**אייקון** (תמונה, או ראשי תיבות של שמו/מילה שבחר על רקע צבעוני).
- כשהשחקן עונה, האייקון שלו "עף" למסך. בחשיפה, התשובות מסתדרות על המד לפי האחוז שלהן והאייקונים גולשים למקומם על המד.

### מדרגות טמפרטורה (משותף לשרת, למסך ולטלפון)
| אחוז | שם | צבע |
|---|---|---|
| 90–100 | רותח | `#FF3B1F` |
| 70–89 | חם | `#FF8A1F` |
| 40–69 | פושר | `#F2C14E` |
| 15–39 | קר | `#4FB3E8` |
| 0–14 | קפוא | `#2F6FD6` |

## 2. סוגי פריטים במשחק
כל משחק הוא רשימה מסודרת של **פריטים** (game items). כל פריט מפנה לשאלה מהמאגר ויש לו **מצב**:

| מצב | תיאור |
|---|---|
| `normal` | שאלת חם-וקר רגילה |
| `knockout` | **שאלה מפילה** ❄: שחקן שלא הגיע לסף (`ko_threshold`, ברירת מחדל 70%) או לא ענה בזמן – **קופא**. משך הקיפאון: `freeze_for` = N שאלות (N>0), `-1` = עד סוף הפרק, `-2` = עד סוף המשחק |
| `boom` | **שאלת בום** 💥: רק השחקנים הפעילים (לא קפואים) משתתפים. הם מוצגים בגדול ו"רצים" על המד בזמן אמת לפי התשובה. המנצח (האחוז הגבוה ביותר, ובשוויון – המהיר ביותר) מקבל `boom_bonus` (ברירת מחדל 300) וחגיגה גדולה על המסך |
| `poll` | **שאלת סקר** 📊: נקבע אוטומטית כשהשאלה במאגר היא מסוג `poll`. מתנהלת בשלושה שלבים: הצבעה ← הימור "איזו תשובה קיבלה הכי הרבה קולות?" ← חשיפת תוצאות הסקר |

**פרקים**: לכל פריט יש מספר פרק (`chapter`). לכל פרק יש כותרת אופציונלית. כשנכנסים לפרק חדש המסך מציג כרטיס פתיחה של הפרק.

**שחקן קפוא**: לא משתתף בשום פריט (כולל סקר והימור) עד שהוא מופשר. ההפשרה אוטומטית כשנפתח הפריט שמיקומו ≥ `frozen_until_pos`. המנחה יכול גם להפשיר ידנית.

## 3. ניקוד
- **שאלה רגילה / מפילה / בום**: `points = round(percent × (1 + 0.5 × speed))`, כאשר `speed = 1 − response_ms / time_limit_ms` (בין 0 ל-1). כלומר 100% מהר = 150, 100% לאט = 100, 0% = 0.
- **רצף חם 🔥**: תשובה של 90% ומעלה מגדילה את `streak` של השחקן; תשובה פחותה או אי-מענה מאפסים. מהתשובה ה-3 ברצף ומעלה מקבלים עוד **+25** לכל תשובה.
- **בום**: המנצח מקבל בנוסף `boom_bonus`.
- **סקר**: ההצבעה עצמה = 0 נקודות. **הימור** נכון (על אחת מהתשובות שקיבלו הכי הרבה קולות) = `100 + round(50 × speed)`.
- הניקוד הכולל תמיד מחושב מסכום `points` בטבלת התשובות (אין עמודת ניקוד נפרדת). בונוסים (רצף, בום) נשמרים בתוך ה-`points` של אותה תשובה.

## 4. שלבי פריט (`stage`)
- רגיל / מפילה / בום: `idle` → `open` → `closed` → `revealed`
- סקר: `idle` → `open` (הצבעה) → `closed` → `bet_open` → `bet_closed` → `revealed` (תוצאות הסקר)
- השלבים `open` ו-`bet_open` נסגרים אוטומטית כשהזמן נגמר (+1.5 שניות חסד).
- הקפאה במפילה מתבצעת ב**חשיפה** (`revealed`) – לדרמה.
- כש-`next` פותח פריט חדש, השלב הוא `open` מיד (המנחה לוחץ "פתיחת השאלה הבאה").

## 5. הגדרות משחק
- `reveal_mode`: `on_reveal` (ברירת מחדל – האייקונים נוחתים ב"מגש עונים" ומתמקמים על המד רק בחשיפה, כדי לא לגלות את התשובה למי שעוד עונה) או `live` (האייקון נוחת מיד במקומו על המד). **בשאלת בום תמיד live.**
- `boom_bonus`: ברירת מחדל 300.

## 6. מסד נתונים (SQLite, `data/trivia.db`)
המיגרציה ב-`db.js` אידמפוטנטית, ולפני שינוי מבנה היא מעתיקה את הקובץ ל-`data/backup-<timestamp>.db`. שאלות קיימות מומרות: התשובה הנכונה = 100%, השאר = 0%.
נתיב הקובץ ניתן לשינוי במשתנה הסביבה `DB_FILE` (לבדיקות).

```
questions      (id, text, type 'scored'|'poll', options TEXT JSON [{text, percent}] , category,
                difficulty 1-3, time_limit_sec, created_at)           -- percent=null בסקר
players        (id, phone UNIQUE, name, avatar_text, avatar_color, avatar_file, created_at)
games          (id, name, join_code, status 'draft'|'live'|'ended', current_q_index, q_state <stage>,
                q_opened_at, reveal_mode, boom_bonus, chapter_titles TEXT JSON {"1":"כותרת"}, created_at)
game_questions (game_id, question_id, position, mode, chapter, freeze_for, ko_threshold)
game_players   (game_id, player_id, joined_at, frozen_until_pos NULL, streak, frozen_at_pos NULL,
                thawed_at_pos NULL)   -- מיקום הפריט שבו הופשר (לחישוב newly_thawed)
answers        (id, game_id, question_id, player_id, kind 'answer'|'vote'|'bet', digit, percent,
                is_correct, response_ms, points, created_at, UNIQUE(game_id, question_id, player_id, kind))
```
(ללא אילוצי CHECK על ערכי שלבים, כדי שאפשר יהיה להוסיף שלבים.) תמונות אייקונים נשמרות ב-`data/avatars/` ומוגשות בכתובת הציבורית `/avatars/<file>`.

## 7. API

### שאלות (`/api/questions`, מנהלת בלבד)
- `GET /api/questions?q=&category=&type=` → `{ total, items: [Question] }`
- `Question = { id, text, type, category, difficulty, time_limit_sec, options: [{ text, percent }] }`
- `POST` / `PUT /:id` גוף: `{ text, type, category, difficulty, time_limit_sec, options: [{text, percent}] }`
  - אימות: 2–6 תשובות עם טקסט; ב-`scored` כל percent 0–100 ולפחות אחד > 0; ב-`poll` percent מתעלם (null).
- `DELETE /:id`, `GET /categories`
- `GET /template.csv` ו-`POST /import` (קובץ בשדה `file`). עמודות ה-CSV:
  `שאלה, סוג (ריק/חם-קר/סקר), קטגוריה, זמן מענה, תשובה 1, אחוז 1, תשובה 2, אחוז 2, … עד תשובה 6, אחוז 6`.
  תשובה עם טקסט ריק – מדלגים עליה. תשובת הייבוא: `{ inserted, duplicates, errors: [{line, message}] }`.

### שחקנים (`/api/players`, מנהלת בלבד)
- `GET` → `[{ id, name, phone, avatar: {url, text, color}, avatar_text, avatar_color, games_count, total_points, created_at }]`
- `POST` / `PUT /:id` גוף: `{ name, phone, avatar_text, avatar_color }`
- `POST /:id/avatar` (multipart, שדה `file`, png/jpg/webp/gif עד 3MB) → השחקן המעודכן; `DELETE /:id/avatar`
- `DELETE /:id`

### משחקים (`/api/games`, מנהלת בלבד)
- `GET /api/games` → רשימה: `{ id, name, join_code, status, question_count, player_count, created_at }`
- `GET /api/games/:id` → `{ id, name, join_code, status, settings: {reveal_mode, boom_bonus}, chapters: [{number, title}], items: [Item] }`
  - `Item = { position, question_id, mode, chapter, freeze_for, ko_threshold, played: bool, question: Question }`
- `POST` / `PUT /:id` גוף: `{ name, settings: {reveal_mode, boom_bonus}, chapters: [{number, title}], items: [{question_id, mode, chapter, freeze_for, ko_threshold}] }`
  - פריט עם שאלת סקר מקבל `mode = 'poll'` אוטומטית. אותה שאלה יכולה להופיע רק פעם אחת במשחק.
  - במשחק שכבר התחיל: אפשר לשנות שם, הגדרות, כותרות פרקים, ופריטים **שעוד לא שוחקו** (אפשר גם להוסיף פריטים לסוף).
- `PATCH /api/games/:id/items/:position` גוף: `{ mode?, freeze_for?, ko_threshold?, chapter? }` – שינוי מהיר של פריט שעוד לא שוחק, גם במהלך משחק (למשל להפוך את השאלה הבאה לשאלת בום).
- `DELETE /api/games/:id`
- **שליטה** (`POST`, כולם מחזירים את ה-snapshot של המנחה):
  `/:id/start`, `/:id/next` (פותח את הפריט הבא בשלב open), `/:id/close` (סוגר open או bet_open), `/:id/open_bet` (מ-closed בסקר), `/:id/reveal` (סוגר אם צריך וחושף; בסקר – מ-bet_closed/bet_open), `/:id/end`, `/:id/reset`,
  `/:id/leaderboard` גוף `{show}`, `/:id/players/:pid/unfreeze`
- `GET /api/games/:id/host` → snapshot מלא (מנחה)

### מסך הקרנה
- `GET /api/screen/:id` (ללא סיסמה) → snapshot מסונן.
- Socket.IO: הלקוח שולח `watch(gameId)`, השרת משדר `changed` לחדר `game:<id>`, והלקוח טוען את ה-snapshot מחדש (כבר ממומש ב-`client/src/live.js`).

### Snapshot
```js
{
  game: { id, name, join_code, status, settings: { reveal_mode, boom_bonus } },
  server_now, yemotPhone,
  total,                 // מספר הפריטים
  index,                 // אינדקס הפריט הנוכחי (0-based), ‎-1 בלובי
  stage,                 // ראו סעיף 4
  opened_at, time_limit_sec,   // של השלב המתוזמן הנוכחי (open / bet_open)
  chapter: { number, title, first: bool } | null,   // first = הפריט הנוכחי הוא הראשון בפרק
  item: { position, mode, chapter, freeze_for, ko_threshold } | null,
  next_item: { position, mode, type, chapter, text } | null,   // text רק למנחה
  question: { id, number, type, text, category, options: [{ n, text, percent }] } | null,
        // percent במסך: null עד stage==='revealed' (בשאלות scored). בסקר תמיד null.
  players: [{ id, name, avatar: {url, text, color}, score, rank, status: 'active'|'frozen',
              frozen_left,  // מספר שאלות שנותרו, ‎-1 = עד סוף הפרק, ‎-2 = עד סוף המשחק, null אם פעיל
              streak, phone /* מנחה בלבד */ }],     // ממוין לפי דירוג
  responses: [{ player_id, kind: 'answer'|'vote'|'bet', digit, percent, points, ms }],
        // של הפריט הנוכחי, ממוין לפי ms. במסך:
        //   answer: digit/percent/points = null עד revealed, אלא אם reveal_mode==='live' או mode==='boom'
        //   vote:   digit = null עד revealed
        //   bet:    digit גלוי תמיד; points = null עד revealed
  counts: { players, active, frozen, answered },   // answered = מספר התגובות מהסוג הרלוונטי לשלב הנוכחי
  poll: { votes: [מספר לכל תשובה], top: [n,...] } | null,   // במסך null עד revealed; למנחה תמיד
  boom: { winner_id, bonus } | null,                  // אחרי חשיפת שאלת בום
  newly_frozen: [player_id],    // שחקנים שקפאו בחשיפה הנוכחית (מפילה)
  newly_thawed: [player_id],    // שחקנים שהופשרו בפתיחת הפריט הנוכחי
  showLeaderboard: bool,
}
```

## 8. הטלפון (ימות המשיח)
- הקשה מותרת: `1..n` (n = מספר התשובות).
- פתיחת שאלה: "שאלה X" (בבום: "שאלת בום!", במפילה: "שאלה מפילה! מי שלא יגיע לסף יוקפא") ← "הקישו את מספר התשובה".
- סקר: "שאלת סקר. הקישו את בחירתכם". הימור: "הימור! איזו תשובה קיבלה הכי הרבה קולות? הקישו".
- אחרי חשיפה: "רותח! 95 אחוז. קיבלת 140 נקודות" (לפי מדרגות הטמפרטורה); ברצף: "אתה ברצף חם".
- הוקפא: "קפאת! אתה מוקפא ל-3 שאלות" / "עד סוף הפרק" / "עד סוף המשחק". בזמן קיפאון ההמתנה אומרת "אתה עדיין מוקפא".
- הופשר: "הופשרת! חזרת למשחק".
- בום – מנצח: "ניצחת בשאלת הבום! קיבלת 300 נקודות בונוס".

### הערות מימוש (שרת)
- **תיקיית אייקונים**: `<תיקיית קובץ המסד>/avatars` (כלומר `data/avatars` כברירת מחדל; בבדיקות – ליד `DB_FILE`).
- **אייקון ברירת מחדל**: השרת תמיד מחזיר `avatar.text` ו-`avatar.color` מלאים: אם לא נבחר טקסט – ראשי תיבות של השם (שם אוטומטי "שחקן 1234" → "1234"), אם לא נבחר צבע – צבע קבוע לפי id. `avatar_text` עד 12 תווים, `avatar_color` בפורמט `#RRGGBB` או ריק.
- **דירוג**: תחרותי – ניקוד שווה = אותו `rank`.
- **frozen_left**: מספר הפריטים שהשחקן עוד יפסיד, כולל הפריט הנוכחי אם הוא לא נחשף עדיין. 0 = יופשר בפתיחת הפריט הבא. במפילה עם `freeze_for=-1` ההפשרה בפריט הראשון שבפרק אחר מפרק השאלה המפילה.
- **מפילה**: קופא רק מי שהיה פעיל ורשום למשחק לפני פתיחת השאלה (מי שהצטרף באמצע ולא ענה – לא קופא). ההקפאה מאפסת את הרצף.
- **רצף**: מתעדכן בסגירת השאלה (`open`→`closed`) לכל השחקנים הפעילים; בונוס ה-+25 נכנס ל-`points` ברגע הסגירה. בסקר אין השפעה על הרצף. שחקנים קפואים – הרצף לא משתנה.
- **בום**: המנצח חייב אחוז > 0; אם אין – `boom.winner_id = null`. `boom.bonus` = `boom_bonus` הנוכחי של המשחק.
- **סקר**: שלב ההימור משתמש באותו `time_limit_sec` של השאלה, ו-`opened_at` מתעדכן לזמן פתיחת ההימור. `reveal` מותר גם מ-`closed` (דילוג על ההימור). `poll.top` ריק אם לא היו קולות.
- **is_correct**: בתשובה – אחוז ≥ 90; בהימור – הימור נכון.
- **שאלות**: `Question` כולל גם `created_at`. `PUT` יכול לשנות כל שאלה, גם שאלה ששוחקה. שינוי סוג / מספר תשובות של שאלה ששוחקה: המשחקים ששיחקו אותה עוברים להעתק שמור של הגרסה הישנה (`history_of`, לא מוצג במאגר), ובאיפוס לטיוטה חוזרים לגרסה שבמאגר. רק שאלה שמוצגת ברגע זה במשחק פעיל – 409. ב-CSV אחוז יכול להיות גם "80%"; הסוג: ריק / `חם-קר` / `חם וקר` / `סקר` (גם `scored` / `poll`).
- **משחקים**: `GET /api/games` ו-`GET /api/games/:id` כוללים גם `current_q_index` ו-`created_at`. `POST`/`PUT` מקבלים לתאימות גם `question_ids: [...]` במקום `items`. במשחק שהתחיל, `items` חייב להתחיל בפריטים ששוחקו (אותן שאלות באותו סדר), ההגדרות שלהם לא משתנות.
- **ימות**: שמות המשתנים: `code`, `wait`, `ans_<question_id>`, `vote_<question_id>`, `bet_<question_id>`. משוב אחרי חשיפה – פעם אחת לכל פריט, ורק למי שהשתתף בו (או קפא בו).
- **בדיקות**: `node tests/e2e.js` (מרים שרת על פורט 3999 עם מסד זמני, ומריץ בסוף גם את `node tests/migration.js`).

## 9. מסך ההקרנה – חוויה
- **לובי**: קוד ענק, מספר הקו, האייקונים של המצטרפים "מבעבעים" פנימה.
- **כרטיס פרק**: כשנכנסים לפרק חדש.
- **שאלה פתוחה**: השאלה, התשובות ממוספרות (ללא חשיפת חום), שעון טבעת, מד חום ריק בצד. אייקון של מי שענה עף ונוחת ב"מגש העונים" (או ישר על המד במצב live). מפילה: מסגרת קרח ותג "שאלה מפילה ❄" וקו הסף על המד.
- **חשיפה**: התשובות עפות ומסתדרות על המד לפי האחוז, האייקונים גולשים אליהן, נקודות קופצות, 🔥 לרצפים. במפילה: מי שמתחת לסף מתכסה קרח ועובר ל"תיבת הקרח".
- **תיבת הקרח**: בכל שלב, השחקנים הקפואים מוצגים בצד עם מספר השאלות שנותרו. הפשרה = אנימציית קרח נמס.
- **סקר**: הצבעה – אייקונים נוחתים במגש בלי לגלות בחירה. הימור – אייקונים עפים לתשובה שעליה הימרו (גלוי). חשיפה – עמודות גדלות, התשובה המנצחת מוכתרת, המהמרים הנכונים מקבלים נקודות.
- **בום**: רקע דרמטי, אייקונים גדולים על מסלול מרוץ מקפוא לרותח, קופצים למקומם ברגע שענו; בחשיפה – זום למנצח, פיצוץ חגיגי וקונפטי.
- **טבלת מובילים**: אייקונים, דירוג עם אנימציית החלפת מקומות.
- **סיום**: בימת מנצחים עם אייקונים וקונפטי.
- **צלילים**: מסונתזים בדפדפן (Web Audio), כפתור השתקה; לחיצה ראשונה מפעילה צליל.
- **מצב הדגמה**: `/screen/demo` מציג את כל השלבים עם נתונים מדומים, ללא שרת.
