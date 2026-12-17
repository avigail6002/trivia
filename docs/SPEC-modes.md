# שאלת מספר / מילה אחת – שלושה אופנים (בום · אישי · קבוצתי)

החוזה המשותף לשרת, למסך, לניהול ולהדגמות. גובר על הסעיפים הסותרים ב-SPEC-teams.md.

## 1. נתונים
- **סוג גלובלי במאגר** (`questions.type`): `number` (קיים) ו-`word` (חדש). השאלה נשמרת פעם אחת, עם התשובה.
  - `word`: `text` = השאלה/הרמז. `options` = JSON `[{ word, decoys, code }]` (אותו מבנה כמו team_word – אפשר שיהיו בו עוד שדות ישנים, לא מוחקים).
    `answer_value` = NULL. המילה: 2–6 אותיות, כולה עברית או כולה אנגלית (החוקים של `teams.js`: WORD_MIN/WORD_MAX, codeProblem).
  - `number`: כמו היום. `options` = `[]`, או `[{ range_min, range_max }]` (טווח לרמז, לא חובה – הגיע מ-team_number).
  - `toQuestion` מחזיר תמיד `options: []` ל-number/word, ואת השדות בנפרד: number → `range_min, range_max`; word → `word, decoys, code`.
- **האופן לכל משחק** (`game_questions.mode TEXT`, NULL = ברירת מחדל): `boom` | `individual` | `team`. רק ל-number/word.
  `modeOf(type, mode)`: number/word → הערך אם תקין, אחרת `individual`. כל סוג אחר → `null`.
- **`boom` (מספר סודי מוגרל, בלי שאלה) ו-`mines`** – נשארים סוגים בפני עצמם, בלי שינוי.
- **הגירה (חד־פעמית, אידמפוטנטית, ב-db.js):** `team_number` → `number`, `team_word` → `word` (רק `type`; ה-JSON נשאר);
  כל שורות `game_questions` שלהן → `mode = 'team'`; במשחקים שיש בהם פריט קבוצתי → `settings.teams = true`.
  קלט ישן (ייבוא, חבילות רעיונות, API) עם `team_number`/`team_word` מתקבל ומומר ל-number/word (+ אופן team כשנוסף למשחק).
- **הגדרת משחק** `settings.teams` (boolean): משחק עם קבוצות (אש נגד קרח). אופן `team` מותר רק כשהיא דולקת (השרת דוחה).
- **תנאים לשמירת משחק:** number באופן `boom` – `answer_value` שלם 0..999,999,999 (חייבים לפגוע בדיוק בהקשה). word – תמיד תקין.

## 2. API של עורך המשחק
- קריאה (`gameDetail`): `items[i].mode` = האופן בפועל (או null), `items[i].type` = הסוג הגלובלי, `settings.teams`.
- שמירה: `items: [{ question_id, chapter, mode }]` + `settings.teams`. פריט `boom` (כמו סוג boom/mines) סוגר פרק בחלוקה הישנה.
- שגיאות בעברית (GameError) – למשל "ניחוש קבוצתי זמין רק במשחק עם קבוצות", "בום על שאלת מספר – התשובה חייבת להיות מספר שלם…".

## 3. המנוע – "סוג בפועל" (services/game.js → items())
| סוג + אופן | `question.type` בפועל | הזרימה |
|---|---|---|
| number + individual | `number` | כמו היום (שאלת הדחה, ניחוש אחד, דיוק לפי scale/tolerance) |
| number + boom | `boom` | הבום הקיים, היעד = `answer_value` |
| number + team | `team_number` | סבב אש/קרח – **ניחוש אחד לשחקן** (`single`) |
| word + individual | `word` | חדש: כמו number (open → closed → revealed, שאלת הדחה), הניחוש = ספרות → מילה |
| word + boom | `boom` + `question.word` | בום מילה: אותם תורות/שעונים/הדחות של הבום, חום = דמיון המילה |
| word + team | `team_word` | סבב אש/קרח – ניחוש אחד לשחקן |

לכל פריט גם `item.mode`, `question.base` (`number`/`word`), `question.mode`. כך כל הבדיקות הקיימות (`isBoom`, `isTeam`, חלוקה לפרקים) עובדות בלי שינוי.

## 4. לוח האותיות והקשה בטלפון (כל האופנים של word)
- לוח של 9 אותיות (מקשים 1–9, 3×3 כמו בטלפון): האותיות השונות של המילה + מסיחים. נבנה ב-`teams.buildTiles` (קוד התשובה נשמר).
- **דטרמיניסטי:** `teams.boardFor(word, decoys, code, seedKey)` עם `seedKey = "<gameId>:<questionId>"` – אותו לוח במסך, בשרת ובטלפון, גם אחרי אתחול.
- **הקשה:** בדיוק `n` ספרות (n = מספר האותיות במילה), כל ספרה 1–9; ספרה d = האות `tiles[d-1]`. אות שחוזרת = אותה ספרה פעמיים.
  0, תו אחר, אורך אחר → `invalid` (הטלפון מבקש שוב). הערך נשמר כ-`Number(digits)`.
- התשובה לא נשלחת לשחקנים/למסך לפני ההכרעה (`question.word` / `ans` רק למנחה או אחרי החשיפה).

## 5. ניקוד – shared/wordScore.mjs + services/scoring.js
- **נרמול:** הסרת ניקוד וטעמים (U+0591–U+05C7), סופיות → רגילות (ם→מ…), אנגלית → אותיות גדולות, כל מה שאינו אות – נמחק.
- **דמיון מילה** (A = התשובה, n אותיות; G = הניחוש, m אותיות):
  `h` = מקומות i < min(n,m) עם G[i] = A[i]; `p` = חפיפת מולטי־סט של שאר האותיות (בלי מקומות h, בלי ספירה כפולה);
  **`score = (h + 0.5·p) / max(n, m)`**, `percent = exact ? 100 : min(99, round(100·score))`. 100 רק בהתאמה מלאה.
  `marks[i]` לכל אות בניחוש: `hit` | `near` | `miss` (near מוקצה משמאל לימין בקריאה, עד מיצוי המופעים).
- **מספר:** האלגוריתם הקיים (`numberAccuracy`: percent/log/linear), תיקוני קצה בלבד (שליליים, 0).
- **נקודות:** `scoring.points(acc, ms, limit, exact_bonus)` הקיים – 1000 × (85% דיוק + 15% מהירות) + בונוס פגיעה.
- **בום:** חום = הדמיון (מילה) / `boomHeat` (מספר). מגמה = שיפור/הרעה **ביחס לניחוש הקודם של אותו שחקן** (`warmer`/`colder`/`same`).

## 6. קבוצתי – ניחוש אחד (teams.js, `single: true`)
- כל שחקן ברשימה מנחש **פעם אחת**; ניחוש נוסף → `dup` (השרת לא משנה כלום). אין סיום מוקדם בפגיעה, אין העלמת אותיות.
  הסבב נגמר כשכולם ניחשו (אחרי רגע קצר) או כשנגמר הזמן.
- לכל ניחוש: `acc` (מספר – הדיוק של השאלה לפי scale/tolerance, כמו באישי; מילה – score) ו-`pts = scoring.points(acc, ms, sec, exact_bonus)`.
- **ציון קבוצה = ממוצע** הנקודות של כל חברי הקבוצה שברשימה (מי שלא ניחש = 0) – גודל הקבוצה לא נותן יתרון.
  המנצחת = הממוצע הגבוה יותר (שוויון = תיקו, אין מנצחת).
- **טבלת הערב:** כל מי שניחש בקבוצה מקבל את ציון הקבוצה. לא נספר בהדחות ובניקוד הפרק (כמו היום).
- `result = { single: true, teams: { fire: {avg, size, guessed}, ice: {...} }, team: 'fire'|'ice'|null, timeout, at }`.

## 7. snapshot למסך / לטלפון
- `question.type` (בפועל), `question.base`, `question.mode`.
- word (כל האופנים, כשהשאלה מוצגת): `question.board = { tiles: [9], length: n, latin }`; `question.word` = התשובה (עם סופית) רק למנחה / אחרי חשיפה.
- אישי-מילה, בחשיפה: לכל תשובה ב-`responses` גם `text` (הניחוש כמילה), `marks`, `percent`.
- בום: `boom.kind = 'number' | 'word'`. במילה: `boom.board`, ולכל ניחוש `text`, `marks`, `heat`, `trend`; `boom.word` בסיום.
- במשחק עם קבוצות: `boom.teams` / `mines.teams` = `{ [player_id]: 'fire' | 'ice' }` – תג הקבוצה על כל שחקן גמר.
- קבוצתי (`team`): `single: true`; בזמן הסבב (לא למנחה) – בלי חום/טקסט, רק `answered: {fire, ice}` ו-`sizes: {fire, ice}`;
  בסיום – לכל שחקן `heat` (=acc), `pts`, `text` (+`marks` במילה), ו-`result.teams`.
- טלפון: word – `digits: n` (כמה ספרות להקיש).

## 8. תוויות
סוגים: number = "שאלת מספר", word = "שאלת מילה". אופנים: boom = "בום (סיום פרק)", individual = "ניחוש אישי", team = "ניחוש קבוצתי".
