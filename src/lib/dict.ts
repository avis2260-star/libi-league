// Shared Hebrew → English dictionary used by both client (TranslationProvider) and server (getLang)
import { PLAYER_NAMES } from './player-names';

export const DICT: Record<string, string> = {
  // Player name transliterations (UI keys below override on any collision)
  ...PLAYER_NAMES,

  // Nav
  'בית': 'Home',
  'משחקים': 'Games',
  'טבלאות': 'Standings',
  'קבוצות': 'Teams',
  'גביע': 'Cup',
  'ליגה': 'League',
  'תחרויות': 'Competitions',
  'מידע': 'Info',
  'עוד': 'More',
  'עוד דפים': 'More Pages',

  // Bottom nav more links
  'כרטיסי שחקן': 'Player Cards',
  'משחק חי': 'Live Game',
  'הגשת תוצאות': 'Submit Results',
  'תוצאות': 'Results',
  'פלייאוף': 'Playoff',
  'תקנון': 'Rules',
  'אודות': 'About',
  'סובב מסך לרוחב': 'Rotate Screen',
  'בטל סיבוב מסך': 'Cancel Rotation',

  // Player cards page
  'שחקנים': 'Players',
  'פעילים': 'Active',
  'לא פעילים': 'Inactive',
  'הכל': 'All',
  'חיפוש שם שחקן...': 'Search player name...',
  'כל הקבוצות': 'All Teams',
  'מיין: שם': 'Sort: Name',
  'מיין: קבוצה': 'Sort: Team',
  'מיין: נקודות': 'Sort: Points',
  'מיין: מספר שחקנים': 'Sort: Player Count',
  'מיין: מספר חולצה': 'Sort: Jersey Number',
  'גיל': 'Age',
  'כל השחקנים': 'All Players',
  'נצ׳': 'W',
  'הפ׳': 'L',
  'תק׳': 'D',
  'עב׳': 'F',
  'פעיל': 'Active',
  'לא פעיל': 'Inactive',

  // Stats
  'נק׳': 'PTS',
  'נקודות': 'Points',
  '3נק׳': '3PT',
  'פאולים': 'Fouls',
  'משחקים שהשתתף': 'Games Played',
  'נקודות בממוצע': 'PPG',
  '3נק׳ בממוצע': '3PT Avg',
  'עבירות בממוצע': 'Fouls Avg',
  'ממוצעי עונה': 'Season Averages',
  'גרף ביצועים': 'Performance Chart',
  'היסטוריית משחקים': 'Game History',
  'סה״כ נק׳': 'Total PTS',
  'סה״כ 3נק׳': 'Total 3PT',
  'סה״כ עבירות': 'Total Fouls',

  // Game history table
  'תאריך': 'Date',
  'יריב': 'Opponent',
  'תוצאה': 'Score',
  'נגד': 'vs',

  // Standings
  'מחוז צפון': 'North Division',
  'מחוז דרום': 'South Division',
  'צפון': 'North',
  'דרום': 'South',
  'נצחונות': 'Wins',
  'הפסדים': 'Losses',

  // Team page
  '← חזרה לרשימת הקבוצות': '← Back to Teams',
  'יומן משחקים': 'Game Log',
  'משחקי גביע': 'Cup Games',
  'נקודות לניצחון': 'Points For',
  'נקודות נגד': 'Points Against',
  'אחוז נצחונות': 'Win %',
  'קפטן': 'Captain',
  'מאמן': 'Coach',
  'ממוצעים עונתיים': 'Season Averages',
  'טרם שוחק': 'Not played yet',

  // Submit flow
  'הגשת התוצאות': 'Submit Results',
  'הקבוצה שלך *': 'Your Team *',
  'בחר משחק': 'Select Game',
  'שמך המלא *': 'Your Full Name *',
  'המשך להעלאת טופס ←': 'Continue to Upload',
  'העלה טופס משחק': 'Upload Scoresheet',
  'צלם את דף הסטטיסטיקות של המשחק': 'Take a photo of the game stats sheet',
  '📷 צלם / בחר תמונה': '📷 Take / Select Photo',
  'החלף תמונה': 'Change Photo',
  '✅ שלח נתונים לאישור': '✅ Submit for Approval',
  '← חזור': '← Back',
  'תודה!': 'Thank You!',
  'הנתונים התקבלו וממתינים לאישור מנהל הליגה': 'Data received and pending league manager approval',

  // Cropper
  '✂️ סמן את אזור הטופס': '✂️ Mark Form Area',
  '✂️ חתוך והמשך': '✂️ Crop & Continue',
  'איפוס': 'Reset',
  'דלג': 'Skip',

  // Scorers
  'קלעי הליגה': 'League Scorers',
  'רשימת קלעי הליגה': 'League Scorers List',

  // General
  '← כל השחקנים': '← All Players',
  'גלריית סרטונים': 'Video Gallery',
  'לא נמצאו משחקים': 'No Games Found',

  // Home page
  'סקירה כללית': 'Overview',
  'משחקי ליגה': 'League Games',
  'מחזורים עד כה': 'Rounds Played',
  'מחזורי עונה': 'Season Rounds',
  'ביצועי שיא עונה': 'Season Records',
  'שיא סלים במשחק': 'Top Single-Game Score',
  'שיא סלים משני הצדדים': 'Highest Combined Score',
  'הפרש גדול ביותר': 'Biggest Win Margin',
  'משחקים שהוכרעו ב-3 נקודות או פחות': 'Games Decided by 3 or Less',
  '🥇 מוביל צפון': '🥇 North Leader',
  '🥇 מוביל דרום': '🥇 South Leader',
  'עובדות עונה': 'Season Facts',
  'מוביל סלים בדרום': 'South Scoring Leader',
  'מוביל סלים בליגה': 'League Scoring Leader',
  'סלים': 'baskets',
  'גמר הגביע': 'Cup Final',
  'מחזורים שנותרו': 'Rounds Remaining',
  'מתוך': 'out of',
  'מחזורים': 'rounds',
  'מחזור': 'Round',

  // Games page
  'לוח המשחקים': 'Game Schedule',
  'הסתיים': 'Finished',
  'קרובים': 'Upcoming',
  'חוץ': 'Away',

  // Standings page
  'דירוג': 'Rank',
  'קבוצה': 'Team',
  'מ': 'G',
  'נ': 'W',
  'ה': 'L',
  'עבירות': 'Fouls',
  'נק׳ ליגה': 'League PTS',

  // Playoff
  'שמינית גמר': 'Round of 16',
  'שמיניית גמר': 'Round of 16',
  'רבע גמר': 'Quarter Finals',
  'חצי גמר': 'Semi Finals',
  'גמר': 'Final',
  'תוצאות פלייאוף': 'Playoff Results',
  'לעץ הפלייאוף ←': 'To the bracket ←',
  'סדרה': 'Series',
  'הטוב מ-3': 'Best of 3',
  'משחק אחד': 'Single game',
  'מיין לפי': 'Sort by',
  'ניצחונות': 'Wins',
  'טרם החל': 'Not Started',
  'שוויון': 'Tied',
  'מוביל': 'Leading',
  'ניצח בסדרה': 'Won Series',
  'טרם נקבע': 'TBD',
  'הרכב': 'Roster',
  'הצג הרכבים': 'Show Rosters',
  'הסתר הרכבים': 'Hide Rosters',
  'לא נמצאו שחקנים': 'No Players Found',

  // Popup / modal
  'משחקים קרובים': 'Upcoming Games',
  'כל המשחקים': 'All Games',
  'סגור': 'Close',
  'לחץ לפרטים': 'Tap for Details',
  '← כל המשחקים': '← All Games',
  '← כל משחקי המחזור': '← All Round Games',
  'בית ': 'Home ',
  'חוץ ': 'Away ',
  'סגל': 'Roster',

  // Footer
  'עמוד הבית': 'Home',
  'לוח משחקים': 'Game Schedule',
  'טבלת הליגה': 'Standings',
  'לוח תוצאות חי': 'Live Scoreboard',
  'תקנון הליגה': 'League Rules',
  'תנאי שימוש ומדיניות פרטיות': 'Terms & Privacy',
  'תנאי שימוש': 'Terms of Use',
  'צור קשר': 'Contact Us',
  'ניווט מהיר': 'Quick Navigation',
  'ליגת ליבי': 'Libi League',
  'ליגת כדורסל קהילתית — מביאים את המשחק לשכונה, עם לוח משחקים, טבלאות ותוצאות בזמן אמת.':
    'A community basketball league — bringing the game to the neighborhood, with schedules, standings and live results.',
  'הנתונים באתר הינם לידיעה בלבד.': 'Site data is for information purposes only.',
  'נמצאה טעות?': 'Found a mistake?',
  'פנו אלינו': 'Contact us',
  'קיים סרטון משחק': 'Game video available',
  'סטטיסטיקה': 'Stats',
  'מובילי המחזור': 'Round leaders',
  'נוספים': 'more',
  'מוביל הנקודות': 'Top scorer',
  'מוביל השלשות': 'Most 3-pointers',
  'מוביל העבירות': 'Most fouls',
  'שלשות': '3PT',
  'קיים גיליון סטטיסטיקה למשחק': 'Box score available',
  'כל הזכויות שמורות': 'All rights reserved',
  'נבנה באהבה לקהילה': 'Built with love for the community',
  'עונה 2025–2026': 'Season 2025–2026',
  'עונת 2025–2026': 'Season 2025–2026',
  'ליגת ליבי · כדורסל קהילתי': 'Libi League · Community Basketball',

  // About page
  'פורמט הליגה': 'League Format',
  'שלב הבית': 'Regular Season',
  '14 מחזורים — כל קבוצה משחקת נגד כל קבוצה אחרת במחוזה פעמיים (בית וחוץ).':
    '14 rounds — every team plays every other team in its division twice (home and away).',
  'ארבעת המובילות מכל מחוז נפגשות בסדרות של הטוב מ-3 משחקים — רבע גמר, חצי גמר וגמר.':
    'The top four from each division meet in best-of-3 series — quarterfinals, semifinals and finals.',
  'טורניר גביע מקביל הפתוח לכל קבוצות הליגה, בפורמט נוקאאוט חד-שלבי.':
    'A parallel cup tournament open to all league teams, in a single-elimination knockout format.',
  'כלל הבית': 'Home-Court Rule',
  'הקבוצה המדורגת גבוה יותר מארחת את משחקים 1 ו-3. הקבוצה הנמוכה מארחת את משחק 2.':
    'The higher-seeded team hosts games 1 and 3. The lower-seeded team hosts game 2.',
  'שיטת הניקוד': 'Scoring System',
  'נקודות לקבוצה המנצחת': 'Points for the winning team',
  'נקודה לקבוצה המפסידה': 'Point for the losing team',
  '* קבוצה שלא מגיעה למשחק מקבלת 0 נקודות ועלולה להיקנס בניכוי נקודות.':
    '* A team that does not show up for a game receives 0 points and may be penalized.',
  'קבוצות משתתפות': 'Participating Teams',
  'מחוזות': 'Divisions',
  'ליגה קהילתית לכדורסל הפועלת משנת 2012 המאגדת קבוצות מרחבי הארץ, עם שני מחוזות — צפון ודרום — ומערכת גביע ופלייאוף מרגשת.':
    'A community basketball league running since 2012, uniting teams from across the country across two divisions — North and South — with an exciting cup and playoff system.',

  // Cup page
  '🏆 גביע ליגת ליבי': '🏆 Libi League Cup',
  'טורניר הגביע העונתי 2025–2026': 'Cup Tournament 2025–2026',
  '💡 לחצו על כל קבוצה כדי לצפות במסע שלה בטורניר':
    '💡 Click any team to follow its tournament journey',
  'טורניר': 'Tournament',
  'הימור עוצמתי': 'Underdog Story',

  // Cup brackets / journey
  'טורניר הגביע': 'Cup Tournament',
  'הנתונים יופיעו לאחר סנכרון קובץ האקסל': 'Data will appear after Excel file sync',
  'הגמר': 'The Final',
  'תאריך טרם נקבע': 'Date TBD',
  'אלוף': 'Champion',
  'הושלם ✓': 'Completed ✓',
  '● פעיל': '● Active',
  'משחק': 'game',
  'מחזיקת הגביע 2025–2026': 'Cup Holder 2025–2026',
  'טרם נקבע — ממתין לגמר': 'TBD — awaiting final',
  'משחק בית': 'Home game',
  'משחק חוץ': 'Away game',
  'מגרש ניטרלי': 'Neutral court',
  'משחקים נותרו': 'games left',
  'מסע בגביע': 'Cup Journey',
  'הודחה ב': 'Eliminated in ',
  'מתחילה את הדרך ב': 'Starting in ',
  'בדרך ל': 'heading to ',
  '🏆 אלופת הגביע!': '🏆 Cup Champion!',
  'בבית': 'at home',
  'בחוץ': 'away',
  'ניצחון': 'Win',
  'הפסד': 'Loss',
  'עתידי': 'Upcoming',
  'תפגוש את ': 'will face ',
  'מול ': 'vs ',
  'אין משחקים לקבוצה זו': 'No games for this team',
  'חזרה לטורניר': 'Back to Tournament',

  // Hall of Fame
  'היכל התהילה': 'Hall of Fame',
  'מורשת הכדורסל של ליגת ליבי': 'The Basketball Legacy of Libi League',
  'אלופת הליגה': 'League Champion',
  'מחזיקת הצלחת לשנים 2025–2026': 'Playoff Champion · 2025–2026',
  'מחזיקת הגביע': 'Cup Holder',
  'אלופת הגביע · 2025–2026': 'Cup Champion · 2025–2026',
  'אלופות הליגה': 'League Champions',
  'מחזיקות הגביע': 'Cup Holders',
  'אין עונות להצגה עדיין': 'No seasons to display yet',
  'אין מחזיקות גביע להצגה עדיין': 'No cup holders to display yet',
  'אין שיאים להצגה עדיין': 'No records to display yet',
  'סגנית אלופה:': 'Runner-up:',
  'MVP של העונה': 'Season MVP',
  'לחץ לפרטי הגמר ←': 'Click for final details →',
  'שיאי כל הזמנים': 'All-Time Records',
  'קטגוריה': 'Category',
  'בעל השיא': 'Record Holder',
  'נתון': 'Value',

  // Teams page
  'קפטן:': 'Captain:',
  'מאמן:': 'Coach:',
  'פרטי קשר:': 'Contact:',
  'לא נמצאו קבוצות במסד הנתונים.': 'No teams found in the database.',
  'הוסף קבוצות דרך לוח הניהול.': 'Add teams via the admin panel.',
  'קבוצות נוספות': 'Other Teams',
  'קבוצות ': 'teams ',

  // Scorers page
  '← חזרה לדף הבית': '← Back to Home',
  'טבלת מובילי הנקודות — עונת 2025–2026': 'Top Scorers — Season 2025–2026',
  'אין נתוני קליעה עדיין': 'No scoring data yet',
  'מקום': 'Rank',
  'שחקן': 'Player',
  'סובב למצב אופקי לצפייה בנתוני 3נק׳ ופאולים':
    'Rotate to landscape to view 3PT and fouls',

  // Last Round Results
  'תוצאות מחזור': 'Round Results',
  'הפסד טכני': 'Technical loss',
  '🔴 הפסד טכני': '🔴 Technical loss',
  'טכני *': 'Technical *',
  'כל התוצאות ←': 'All Results →',

  // Contact form
  'שגיאה לא ידועה': 'Unknown error',
  'בעיית חיבור לשרת': 'Server connection problem',
  'ההודעה נשלחה בהצלחה!': 'Message sent successfully!',
  'נחזור אליך בהקדם.': 'We will get back to you soon.',
  'שלח הודעה נוספת': 'Send another message',
  'לשאלות, עדכונים ומידע נוסף על הליגה':
    'For questions, updates and more info about the league',
  'שם מלא': 'Full name',
  'כתובת אימייל': 'Email address',
  'ההודעה שלך...': 'Your message...',
  'שולח...': 'Sending...',
  'שלח הודעה': 'Send message',

  // Submit / scoresheet upload (longer phrases)
  'הגשת תוצאות משחק': 'Submit Game Results',
  'בחר את הקבוצה שלך, המשחק, וצלם את דף הסטטיסטיקות':
    'Select your team, the game, and take a photo of the stats sheet',

  // Cup bracket / journey
  'המסע של': 'Journey of',
  'אין משחקים בטורניר עדיין': 'No tournament games yet',
  'מנצחת': 'Winner',
  'מפסידה': 'Loser',
  'הוכרע': 'Decided',
  'הסיבוב הבא': 'Next Round',

  // Live / scoreboard extras
  'אין משחק חי כרגע': 'No live game right now',
  'משחק חי כעת': 'Game Live Now',
  'התחיל ב': 'Started at',

  // Misc
  'נשמר': 'Saved',
  'שגיאה': 'Error',
  'טוען...': 'Loading...',
  'טוען…': 'Loading…',
  'לא נמצאו תוצאות': 'No results found',
  'קליק לפרטים': 'Click for details',

  // Nav composite labels (emoji + Hebrew)
  '🃏 כרטיסי שחקן': '🃏 Player Cards',
  '🔴 משחק חי': '🔴 Live Game',
  '📥 הגשת תוצאות': '📥 Submit Results',
  '🏆 היכל התהילה': '🏆 Hall of Fame',
  'גביע 🏆': 'Cup 🏆',
  'היכל התהילה 🏅': 'Hall of Fame 🏅',
  'תקנון 📋': 'Rules 📋',

  // MobileNav group headers
  'ראשי': 'Main',
  'עונה שוטפת': 'Current Season',
  'כללי': 'General',

  // Search dialog
  'חיפוש': 'Search',
  'חיפוש (/)': 'Search (/)',
  'חפש קבוצה, שחקן או דף…': 'Search team, player or page…',
  'דף הבית': 'Home',
  'טבלאות ליגה': 'League Standings',
  'לוח ניקוד': 'Scoreboard',
  'שידור חי': 'Live Broadcast',
  'דפים': 'Pages',
  'לניווט': 'navigate',
  'לפתיחה': 'open',
  'לסגירה': 'close',
  'ליגת ליבי · חיפוש': 'Libi League · Search',
  '· לא פעיל': '· Inactive',

  // Back button + chrome
  'חזרה': 'Back',
  'תפריט ניווט': 'Navigation menu',

  // Theme toggle
  'עבור למצב בהיר': 'Switch to light mode',
  'עבור למצב כהה': 'Switch to dark mode',
  'מצב בהיר': 'Light mode',
  'מצב כהה': 'Dark mode',

  // Standings table
  'טבלת דרום': 'South Table',
  'טבלת צפון': 'North Table',
  "מ'": 'G',
  "נ'": 'W',
  "ה'": 'L',
  "טכ'": 'T',
  "נק'": 'PTS',
  'זכות': 'PF',
  'חובה': 'PA',
  'רצף': 'Streak',
  'משחקים אחרונים': 'recent games',
  '← ישן': '← Older',
  'חדש →': 'Newer →',
  'הורדת נקודות על אי-הגעה לגמר אליפות / מפגש פתיחת עונה':
    'Points deducted for missing championship final / season-opening event',
  'עמודת "טכ׳" = מספר עונשים': 'Column "T" = number of penalties',

  // Generic (used in many pages)
  'הפרש קטן': 'Small margin',
  'אין מחזורים להצגה': 'No rounds to display',
  'אין תוצאות להצגה': 'No results to display',

  // Team names (and their alias variants used across tables)
  'ידרסל חדרה': 'Edersal Hadera',
  'כח עולה בת ים': 'Koach Ole Bat Yam',
  'כ.ע. בת-ים': 'Koach Ole Bat Yam',
  'כ.ע. בת ים': 'Koach Ole Bat Yam',
  'גוטלמן השרון': 'Gottleman HaSharon',
  'אדיס אשדוד': 'Addis Ashdod',
  'שועלי אדיס אשדוד': 'Foxes Addis Ashdod',
  'אשקלון': 'Ashkelon',
  'החבר\'ה הטובים גדרה': 'The Good Guys Gedera',
  'החברה הטובים גדרה': 'The Good Guys Gedera',
  'החברה הטובים': 'The Good Guys Gedera',
  'ה.ה. גדרה': 'The Good Guys Gedera',
  'אחים קריית משה': 'Achim Kiryat Moshe',
  'אחים קרית משה': 'Achim Kiryat Moshe',
  'בני נתניה': 'Bnei Netanya',
  'גלי בת ים': 'Gali Bat Yam',
  'גלי בת-ים': 'Gali Bat Yam',
  'חולון': 'Holon',
  'קריית מלאכי': 'Kiryat Malakhi',
  'ק. מלאכי': 'Kiryat Malakhi',
  'אוריה ירושלים': 'Oria Jerusalem',
  'ראשון "גפן" לציון': 'Rishon Geffen LeZion',
  'ראשון “גפן” לציון': 'Rishon Geffen LeZion',
  'ראשון ‟גפן‟ לציון': 'Rishon Geffen LeZion',
  'ראשון גפן לציון': 'Rishon Geffen LeZion',
  'בני מוצקין': 'Bnei Motzkin',
  'אופק רחובות': 'Ofek Rehovot',
  'א.ט. ק.גת': 'A.T. Kiryat Gat',
  'א.ט. ק. גת': 'A.T. Kiryat Gat',
  'א.ס. ק. גת': 'A.T. Kiryat Gat',
  'אריות קריית גת': 'A.T. Kiryat Gat',
  'אריות ק. גת': 'A.T. Kiryat Gat',

  // Results page
  'תוצאות משחקים': 'Game Results',
  'במחזור': 'in round',
  'כל המחזורים': 'All Rounds',
  'כל המחוזות': 'All Divisions',
  'הפסד טכני *': 'Technical loss *',
  '— תוצאה של 20:0 עקב אי-הגעה לאולם או פסילה.':
    '— a 20:0 result due to no-show or disqualification.',
  'כל עונה עד כה': 'All season so far',
  'רשימת קלעי הליגה ←': 'League Scorers →',

  // About page
  'הסיפור שלנו': 'Our Story',
  'הערכים שלנו': 'Our Values',
  'עמותת עוצמת ליב"י': 'Otzmat Libi Association',
  'עמותת עוצמת ליב״י': 'Otzmat Libi Association',
  'ספורטיביות ואתיקה': 'Sportsmanship & Ethics',
  'המגרש הוא מקום לכבוד הדדי. האתיקה הספורטיבית והתרבותית היא הבסיס לכל.':
    'The court is a place of mutual respect. Sporting and cultural ethics are the foundation of everything.',
  'העצמת הקהילה': 'Community Empowerment',
  'יצירת דמויות מפתח לנוער, מודלים לחיקוי, והוצאת הדור הצעיר לפעילות ספורטיבית בריאה.':
    'Creating key figures for the youth, role models, and getting the younger generation into healthy sporting activity.',
  'התנדבות': 'Volunteering',
  'שחקני הליגה מתנדבים בפעילויות הומניטריות — צביעת בתי ישישים, הפעלת ילדים ועוד.':
    'League players volunteer in humanitarian activities — painting senior homes, running activities for kids, and more.',
  'לכידות חברתית': 'Social Cohesion',
  'המפגשים השבועיים בין השחקנים יוצרים רשת חברתית ברמה הארצית שמתקיימת גם מחוץ למגרש.':
    'The weekly meetings between players create a nationwide social network that lives on off the court too.',
  'יו"ר העמותה:': 'Association Chair:',
  'יו״ר העמותה:': 'Association Chair:',
  'יאיר טקה': 'Yair Taka',
  'ליגת ליב"י — ליגת ביתא ישראל — היא ליגת כדורסל קהילתית שהוקמה לפני למעלה מ-13 שנים על ידי קבוצת חברים שמטרתם המשותפת הייתה פשוטה: לשחק את הכדורסל שהם כל כך אוהבים.':
    'Ligat Libi — the Beta Israel League — is a community basketball league founded over 13 years ago by a group of friends with one shared goal: to play the basketball they love so much.',
  'מה שהתחיל כמשחק שכונתי עם 5 קבוצות הפך לליגה ספורטיבית ומאתגרת המנוהלת על פי כללי כדורסל מקצועניים, ומונה כיום 15 קבוצות ומעל 200 שחקנים מרחבי הארץ.':
    'What started as a neighborhood game with 5 teams has grown into a competitive, challenging league run on professional basketball rules, today comprising 15 teams and over 200 players from across the country.',
  'חברי הליגה הם אנשים שעובדים בתפקידי מפתח בחברה הישראלית — אנשים שהחיים לא אפשרו להם לעסוק בספורט תחרותי. הגילאים נעים בין 18 ל-55, והמגוון האנושי הוא אחד מסימני ההיכר שלנו — שחקנים מעדות שונות, רקעים שונים, כולם על אותו מגרש.':
    'League members work in key roles in Israeli society — people whose lives never gave them the chance to pursue competitive sport. Ages range from 18 to 55, and our diversity is one of our hallmarks — players from different ethnic groups and backgrounds, all on the same court.',
  'הליגה מתנהלת תחת עמותת עוצמת ליב"י — עמותה ללא מטרת רווח, המושתת על תרבות הכדורסל תוך פתיחה לכל הגילאים, המגדרים והעדות.':
    'The league is run by the Otzmat Libi Association — a non-profit founded on basketball culture, open to all ages, genders, and ethnic groups.',
  'שם העמותה טומן בחובו הנצחה לקהילת יהודי אתיופיה — ביתא ישראל — ומשקף את המהות, הקשר והזיקה לקהילה. שעריה פתוחים לכולם.':
    'The association\'s name commemorates the Ethiopian Jewish community — Beta Israel — and reflects its essence, connection, and ties to the community. Its doors are open to everyone.',

  // Hall of fame
  'סגנית אלופה': 'Runner-up',
  'אלופה': 'Champion',
  'סגנית': 'Runner-up',

  // Footer
  'הצהרת נגישות': 'Accessibility Statement',
  'נגישות': 'Accessibility',
  'טפסים': 'Forms',

  // Cup page
  'טורניר הגביע העונתי': 'Seasonal Cup Tournament',
  'סטטיסטיקה גביע': 'Cup Stats',

  // Cup stats page
  '← חזרה לעמוד הגביע': '← Back to Cup',
  'מובילי הגביע וסיכומי קבוצות': 'Cup leaders & team summaries',
  'שחקנים פעילים': 'Active players',
  'מובילי הגביע': 'Cup Leaders',
  'עדיין אין סטטיסטיקה לגביע': 'No cup statistics yet',
  'ממוצע נק׳': 'Avg PTS',
  'ממוצע 3נק׳': 'Avg 3PT',
  'ממוצע פאולים': 'Avg PF',
  'למשחק': 'per game',
  'סובב למצב אופקי לצפייה בממוצעים': 'Rotate to landscape to view averages',
  'סיכום קבוצות בגביע': 'Cup Team Summary',
  'נצ': 'W',
  'הפ': 'L',
  'הפרש': 'Diff',

  // Events / match previews page
  'לקראת המשחק': 'Match Preview',
  'פרשנות מקצועית למשחקי הגביע': 'Professional commentary on cup games',
  'עדיין לא פורסמו כתבות.': 'No articles published yet.',
  'עקוב אחרי המסך הזה לקראת משחקי הגביע הקרובים — פרשנות מלאה תופיע כאן.':
    'Follow this space ahead of upcoming cup games — full commentary will appear here.',

  // Forms page
  'טפסים להורדה': 'Downloadable Forms',
  'טפסים זמינים': 'forms available',
  'אין טפסים זמינים כרגע': 'No forms available right now',
  'עדיין לא הועלו טפסים.': 'No forms uploaded yet.',
  'בקרוב יתווספו טפסים ניתנים להורדה.': 'Downloadable forms will be added soon.',
  'הורדה': 'Download',
  'הקבצים נפתחים בלשונית חדשה. אם הדפדפן לא הוריד אוטומטית, שמור עם קליק ימני → שמירה בשם.':
    'Files open in a new tab. If the browser did not download automatically, save with right-click → Save As.',

  // Hall of fame — record labels + notes
  'שיא נקודות במשחק': 'Most points in a game',
  'שיא שלשות במשחק': 'Most threes in a game',
  'שיא נקודות לקבוצה במשחק': 'Most team points in a game',
  'שיא הפרש במשחק': 'Largest margin in a game',
  'מלך הסלים העונתי': 'Season scoring leader',
  'מלך השלשות העונתי': 'Season threes leader',
  'הכי הרבה ניצחונות בעונה': 'Most wins in a season',
  'הפרש סלים מצטבר הטוב ביותר': 'Best cumulative point differential',
  'אוטומטי': 'Auto',
  'שיא זה מחושב אוטומטית מהנתונים הזמינים. ניתן לדרוס ידנית דרך לוח הניהול.':
    'This record is computed automatically from available data. It can be overridden manually via the admin panel.',
  '⚡ סימון "אוטומטי" = השיא נגזר מהנתונים הקיימים בליגה.':
    '⚡ The "Auto" tag = the record is derived from existing league data.',

  // Player profile page
  'ממוצע': 'Average',
  'סה״כ נקודות': 'Total points',
  'סטטיסטיקת עונה': 'Season stats',
  'סטטיסטיקת פלייאוף': 'Playoff Stats',
  'היסטוריית פלייאוף': 'Playoff History',
  'היסטורייה עונתית': 'Season History',
  'שלב': 'Stage',
  'אין מספיק משחקים להצגת הגרף עדיין.': 'Not enough games to show the chart yet.',

  // Scorers page
  'טבלת מובילי הנקודות': 'Top scorers table',

  // Season review page
  'סקירות הליגה': 'League Reviews',
  'ניתוח מעמיק על עונת הליגה': 'In-depth analysis of the league season',
  'סקירות נוספות': 'More reviews',
  'בקרוב': 'Coming soon',

  // Team page — technical results
  'הפסד טכני הדדי': 'Mutual technical loss',
  'ניצחון טכני': 'Technical win',

  // Season picker
  'עונה:': 'Season:',
  'נוכחית': 'current',

  // Report-error button
  'דווח על שגיאה': 'Report an error',
  'דיווח על שגיאה': 'Report an error',
  'כתובת הדף': 'Page URL',
  'תיאור השגיאה': 'Error description',
  'תאר בקצרה מה לא עובד...': 'Briefly describe what is not working...',
  'תודה! הדיווח נשלח בהצלחה.': 'Thanks! Your report was sent successfully.',
  'שגיאה בשליחה. נסה שוב.': 'Sending failed. Please try again.',
  'שלח דיווח': 'Send report',
};
