// The admin guard is unit-tested separately (require-admin.test.ts); here we
// bypass it so each suite tests the handler logic itself.
jest.mock('@/lib/require-admin', () => ({
  requireAdmin: jest.fn().mockResolvedValue(null),
  assertAdmin: jest.fn().mockResolvedValue(undefined),
}));

/**
 * Tests for /api/admin/sync-excel-file — the route handler that accepts a raw
 * .xlsx upload, parses it (via the functions covered in excel-sync-parsers.test)
 * and writes standings / results / games / cup / sync-log rows.
 *
 * The pure parsing is already covered elsewhere; here we exercise the handler's
 * orchestration: file validation, "no data" guard, and the happy-path write
 * sequence. We keep the teams table empty so the heavy games auto-upsert branch
 * is skipped (it is wrapped in try/catch and non-fatal anyway).
 */

jest.mock('@/lib/supabase-admin', () => ({
  supabaseAdmin: { from: jest.fn() },
}));

jest.mock('@/lib/current-season', () => ({
  getCurrentSeason: jest.fn().mockResolvedValue('2024-2025'),
}));

// Storing the uploaded file is covered in excel-uploads.test; here it defaults
// to "not stored" so the orchestration tests don't touch storage.
jest.mock('@/lib/excel-uploads', () => ({
  storeUploadedExcel: jest.fn().mockResolvedValue(null),
}));

import * as XLSX from 'xlsx';
import { NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { queryResult } from '../helpers/supabase-mock';
import { POST } from '@/app/api/admin/sync-excel-file/route';
import { storeUploadedExcel } from '@/lib/excel-uploads';

const fromMock = supabaseAdmin.from as jest.Mock;
const storeMock = storeUploadedExcel as jest.Mock;

function mockFileReq(file: File | null): NextRequest {
  const fd = { get: () => file } as unknown as FormData;
  return { formData: () => Promise.resolve(fd) } as unknown as NextRequest;
}

function xlsxFile(sheets: Record<string, unknown[][]>, name = 'data.xlsx'): File {
  const wb = XLSX.utils.book_new();
  for (const [sheetName, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName);
  }
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new File([buf], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  // Default: every DB call resolves to empty data with no error. Routes that
  // need specific responses override per test.
  fromMock.mockReturnValue(queryResult({ data: [], error: null }));
});

describe('sync-excel-file POST', () => {
  it('returns 400 when no file is uploaded', async () => {
    const res = await POST(mockFileReq(null));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'No file uploaded' });
  });

  it('returns 400 when the workbook contains no recognisable league data', async () => {
    const file = xlsxFile({ 'טבלאות': [['header', 'only'], ['unknown club', 1, 2]] });
    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'No data found in Excel file' });
  });

  it('syncs a standings sheet and reports the team count', async () => {
    // 'חולון' is a known North team → parseStandings yields one North row.
    const file = xlsxFile({
      'טבלאות ליגה': [[1, 'חולון', 14, 10, 4, 360, 300, 60, 0, 0, 24]],
    });

    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toContain('צפון');
  });

  it('syncs both standings and results and counts results', async () => {
    const file = xlsxFile({
      'טבלאות': [[1, 'חולון', 14, 10, 4, 360, 300, 60, 0, 0, 24]],
      'תוצאות': [
        ['תאריך', 'מחזור', 'מחוז', 'בית', 'נק', 'נק', 'חוץ'],
        ['1.5.25', 1, 'צפון', 'חולון', 90, 80, 'בני נתניה'],
      ],
    });

    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toContain('תוצאות משחקים');
  });

  it('returns 500 when the standings delete fails', async () => {
    const file = xlsxFile({ 'טבלאות': [[1, 'חולון', 14, 10, 4, 360, 300, 60, 0, 0, 24]] });

    // Call order before the standings DELETE: teams division lookup (1),
    // Promise.all snapshots standings + results (2-3), cup snapshots
    // cup_games/cup_game_stats/match_previews (4-6), then the standings
    // DELETE (7) — make that one fail. (round_dates upsert is skipped: no
    // results sheet.)
    fromMock
      .mockReturnValueOnce(queryResult({ data: [], error: null }))  // 1 teams (division lookup)
      .mockReturnValueOnce(queryResult({ data: [], error: null }))  // 2 snapshot standings
      .mockReturnValueOnce(queryResult({ data: [], error: null }))  // 3 snapshot results
      .mockReturnValueOnce(queryResult({ data: [], error: null }))  // 4 snapshot cup_games
      .mockReturnValueOnce(queryResult({ data: [], error: null }))  // 5 snapshot cup_game_stats
      .mockReturnValueOnce(queryResult({ data: [], error: null }))  // 6 snapshot match_previews
      .mockReturnValueOnce(queryResult({ error: { message: 'delete blew up' } })); // 7 standings delete

    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(500);
    // The route now surfaces the real Supabase message, labelled by step,
    // instead of a generic string — so admins can see what actually broke.
    expect(await res.json()).toMatchObject({ error: 'standings delete: delete blew up' });
  });

  it('keeps teams the rosters do not know, renames them to the Teams tab names, and reports gaps', async () => {
    const teams = [
      { id: 't1', name: 'חולון', division: 'North' },
      { id: 't2', name: 'בני נתניה', division: 'North' },
      { id: 't3', name: 'כ.ע. בת-ים', division: 'North' },
    ];
    let inserted: { name: string; division: string }[] = [];
    const standings = queryResult({ data: [], error: null });
    standings.insert = (rows: typeof inserted) => {
      inserted = rows;
      return standings;
    };
    fromMock.mockImplementation((table: string) =>
      table === 'teams' ? queryResult({ data: teams, error: null })
      : table === 'standings' ? standings
      : queryResult({ data: [], error: null }),
    );

    const file = xlsxFile({
      'טבלאות': [
        ['טבלת מחוז צפון'],
        [1, 'חולון', 0, 0, 0, 0, 0, 0, null, null, 0],
        [2, 'כח עולה בת ים', 0, 0, 0, 0, 0, 0, null, null, 0],  // alias of כ.ע. בת-ים
        [3, 'קבוצה לא מוכרת', 0, 0, 0, 0, 0, 0, null, -1, -1], // no such team
      ],
    });
    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(200);

    expect(inserted.map((r) => [r.division, r.name])).toEqual([
      ['North', 'חולון'],
      ['North', 'כ.ע. בת-ים'],
      ['North', 'קבוצה לא מוכרת'],
    ]);
    const { message } = await res.json();
    expect(message).toContain('שאינן מופיעות בטבלת הקובץ: בני נתניה');
    expect(message).toContain('שלא זוהו כקבוצה קיימת');
    expect(message).toContain('קבוצה לא מוכרת');
  });

  it("fills teams the standings sheet is missing (#N/A from tied ranks) from the חישובים sheet", async () => {
    let inserted: { name: string; division: string; rank: number }[] = [];
    const standings = queryResult({ data: [], error: null });
    standings.insert = (rows: typeof inserted) => {
      inserted = rows;
      return standings;
    };
    fromMock.mockImplementation((table: string) =>
      table === 'standings' ? standings : queryResult({ data: [], error: null }),
    );

    const header = ['מיקום', 'קבוצה', 'משחקים', 'ניצחונות', 'הפסדים', '%', 'זכות', 'חובה', 'הפרש', 'ניקוד'];
    const file = xlsxFile({
      'טבלאות': [
        ['טבלה - צפון'],
        [1, 'ידרסל חדרה', 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [2, null, null, null, 0],                     // #N/A — no name
        [3, 'גוטלמן השרון', 0, 0, 0, 0, 0, 0, 0, 0, -1],
      ],
      'חישובים': [
        header,
        [1, 'ידרסל חדרה', 0, 0, 0, 0, 0, 0, 0, 0],
        [3, 'גוטלמן השרון', 0, 0, 0, 0, 0, 0, 0, -1],
        [1, 'חולון', 0, 0, 0, 0, 0, 0, 0, 0],      // tied at rank 1
      ],
    });
    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(200);
    expect(inserted.map((r) => [r.division, r.rank, r.name])).toEqual([
      ['North', 1, 'ידרסל חדרה'],
      ['North', 2, 'חולון'],
      ['North', 3, 'גוטלמן השרון'],
    ]);
    expect((await res.json()).message).toContain('הושלמו מגיליון "חישובים": חולון');
  });

  describe('keeping the uploaded file', () => {
    const standingsFile = () =>
      xlsxFile({ 'טבלאות': [[1, 'חולון', 14, 10, 4, 360, 300, 60, 0, 0, 24]] }, 'לוח 2026.xlsx');

    // sync_logs builder that records every .update() payload.
    function recordingLogs() {
      const updates: unknown[] = [];
      const builder = queryResult({ data: { id: 'log1' }, error: null });
      builder.update = (payload: unknown) => {
        updates.push(payload);
        return builder;
      };
      fromMock.mockImplementation((table: string) =>
        table === 'sync_logs' ? builder : queryResult({ data: [], error: null }),
      );
      return updates;
    }

    it('stores the file after a successful sync and links it on the log row', async () => {
      storeMock.mockResolvedValueOnce('2024-2025/123-upload.xlsx');
      const updates = recordingLogs();

      const res = await POST(mockFileReq(standingsFile()));
      expect(res.status).toBe(200);
      expect(storeMock).toHaveBeenCalledWith(
        expect.anything(),
        'לוח 2026.xlsx',
        '2024-2025',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(updates).toContainEqual({ file_path: '2024-2025/123-upload.xlsx' });
      expect((await res.json()).message).toContain('📁 הקובץ נשמר');
    });

    it('still syncs when the file could not be stored', async () => {
      storeMock.mockResolvedValueOnce(null);
      const updates = recordingLogs();

      const res = await POST(mockFileReq(standingsFile()));
      expect(res.status).toBe(200);
      expect(updates).not.toContainEqual(expect.objectContaining({ file_path: expect.anything() }));
      expect((await res.json()).message).not.toContain('📁');
    });

    it('points at the migration when the log has no file_path column yet', async () => {
      storeMock.mockResolvedValueOnce('2024-2025/123-upload.xlsx');
      const builder = queryResult({ data: { id: 'log1' }, error: null });
      builder.update = (payload: Record<string, unknown>) =>
        'file_path' in payload
          ? queryResult({ error: { message: 'column "file_path" of relation "sync_logs" does not exist' } })
          : builder;
      fromMock.mockImplementation((table: string) =>
        table === 'sync_logs' ? builder : queryResult({ data: [], error: null }),
      );

      const res = await POST(mockFileReq(standingsFile()));
      expect(res.status).toBe(200);
      expect((await res.json()).message).toContain('20261018_sync_logs_file.sql');
    });
  });
});

describe('sync-excel-file POST — cup sheet', () => {
  // A results sheet so the upload has league data; the cup sheet is what's tested.
  const leagueSheet = { 'טבלאות': [[1, 'חולון', 14, 10, 4, 360, 300, 60, 0, 0, 24]] };
  const cupSheet = {
    'גביע': [
      ['1.12.26', 'רבע גמר'],
      [null, 'בית', 'קבוצה א', 80],
      [null, 'חוץ', 'קבוצה ב', 70],
      [null, 'בית', 'קבוצה ג', 65],
      [null, 'חוץ', 'קבוצה ד', 60],
    ],
  };

  function mockCup(season: unknown[], otherSeasons: unknown[]) {
    const updates: { patch: Record<string, unknown>; id?: unknown }[] = [];
    let inserted: Record<string, unknown>[] = [];
    fromMock.mockImplementation((table: string) => {
      const b = queryResult({ data: [], error: null });
      if (table !== 'cup_games') return b;
      let scope: 'season' | 'other' | null = null;
      b.eq = (col: string, v: unknown) => {
        if (col === 'season') scope = 'season';
        if (col === 'id') updates[updates.length - 1].id = v;
        return b;
      };
      b.neq = () => { scope = 'other'; return b; };
      b.update = (patch: Record<string, unknown>) => { updates.push({ patch }); return b; };
      b.insert = (rows: Record<string, unknown>[]) => { inserted = rows; return b; };
      b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve({
          data: scope === 'season' ? season : scope === 'other' ? otherSeasons : [], error: null,
        }).then(res, rej);
      return b;
    });
    return { updates, inserted: () => inserted };
  }

  it("fills the opened tournament's TBD slots and skips last season's results", async () => {
    const tbd = { home_team: 'TBD', away_team: 'TBD', home_score: null, away_score: null, played: false };
    const cup = mockCup(
      [
        { id: 'qf1', round: 'רבע גמר', game_number: 1, ...tbd },
        { id: 'qf2', round: 'רבע גמר', game_number: 2, ...tbd },
      ],
      // Last season: קבוצה א beat קבוצה ב 80–70 in the quarter-final.
      [{ round: 'רבע גמר', home_team: 'קבוצה א', away_team: 'קבוצה ב', home_score: 80, away_score: 70 }],
    );

    const res = await POST(mockFileReq(xlsxFile({ ...leagueSheet, ...cupSheet })));
    expect(res.status).toBe(200);

    expect(cup.updates).toEqual([
      {
        id: 'qf1',
        patch: {
          home_team: 'קבוצה ג', away_team: 'קבוצה ד', home_score: 65, away_score: 60,
          played: true, date: '1.12.26',
        },
      },
    ]);
    expect(cup.inserted()).toEqual([]);
    const { message } = await res.json();
    expect(message).toContain('1 משחקי גביע חדשים');
    expect(message).toContain('1 משחקי גביע מעונה קודמת לא יובאו');
  });

  it('inserts the sheet games under the season when the season has no cup yet', async () => {
    const cup = mockCup([], []);
    const res = await POST(mockFileReq(xlsxFile({ ...leagueSheet, ...cupSheet })));
    expect(res.status).toBe(200);
    expect(cup.updates).toEqual([]);
    expect(cup.inserted().map((g) => [g.home_team, g.game_number, g.season])).toEqual([
      ['קבוצה א', 1, '2024-2025'],
      ['קבוצה ג', 2, '2024-2025'],
    ]);
  });
});

describe('sync-excel-file POST — saving the results', () => {
  const HEADER = ['תאריך', 'מחזור', 'מחוז', 'בית', 'נק', 'נק', 'חוץ'];
  const league = { 'טבלאות': [[1, 'חולון', 14, 10, 4, 360, 300, 60, 0, 0, 24]] };

  function mockResults(opts: { prev?: unknown[]; insertError?: { message: string }; other?: unknown[] }) {
    const inserts: unknown[][] = [];
    fromMock.mockImplementation((table: string) => {
      const b = queryResult({ data: [], error: null });
      if (table !== 'game_results') return b;
      let scope: 'season' | 'other' | null = null;
      b.eq = () => { scope = 'season'; return b; };
      b.neq = () => { scope = 'other'; return b; };
      b.insert = (rows: unknown[]) => {
        inserts.push(rows);
        // the first insert is the new results; later ones are the restore
        return queryResult({ data: null, error: inserts.length === 1 ? opts.insertError ?? null : null });
      };
      b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve({ data: scope === 'other' ? opts.other ?? [] : opts.prev ?? [], error: null }).then(res, rej);
      return b;
    });
    return inserts;
  }

  it('saves a game listed twice in the file once (the later row) and says so', async () => {
    const inserts = mockResults({});
    const file = xlsxFile({
      ...league,
      'תוצאות': [
        HEADER,
        ['1.11.26', 4, 'צפון', 'חולון', 70, 60, 'בני נתניה'],
        ['8.11.26', 4, 'צפון', 'חולון', 72, 61, 'בני נתניה'],
        ['1.11.26', 4, 'צפון', 'גלי בת-ים', 55, 50, 'ידרסל חדרה'],
      ],
    });
    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(200);
    const saved = inserts[0] as { home_team: string; home_score: number }[];
    expect(saved.map((r) => [r.home_team, r.home_score])).toEqual([['חולון', 72], ['גלי בת-ים', 55]]);
    const { message } = await res.json();
    expect(message).toContain('2 תוצאות משחקים');
    expect(message).toContain('הופיעו פעמיים בקובץ');
    expect(message).toContain('מחזור 4: חולון – בני נתניה');
  });

  it("restores the season's results and names the clash when the old cross-season key blocks the save", async () => {
    const prev = [{ id: 'old1', season: '2024-2025', round: 1, home_team: 'חולון', away_team: 'בני נתניה', home_score: 1, away_score: 0 }];
    const inserts = mockResults({
      prev,
      insertError: { message: 'duplicate key value violates unique constraint "game_results_round_home_team_away_team_key"' },
      other: [{ season: '2023-2024', round: 4, home_team: 'חולון', away_team: 'בני נתניה' }],
    });
    const file = xlsxFile({ ...league, 'תוצאות': [HEADER, ['1.11.26', 4, 'צפון', 'חולון', 70, 60, 'בני נתניה']] });
    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(409);
    const { error } = await res.json();
    expect(error).toContain('20261128_game_results_unique_per_season.sql');
    expect(error).toContain('מחזור 4: חולון – בני נתניה (קיים גם בעונת 2023-2024)');
    expect(error).toContain('תוצאות העונה הוחזרו');
    expect(inserts[1]).toEqual(prev); // the previous results were put back
  });

  it('puts the previous results back on any other save failure too', async () => {
    const prev = [{ id: 'old1', season: '2024-2025', round: 1, home_team: 'א', away_team: 'ב' }];
    const inserts = mockResults({ prev, insertError: { message: 'something else broke' } });
    const file = xlsxFile({ ...league, 'תוצאות': [HEADER, ['1.11.26', 4, 'צפון', 'חולון', 70, 60, 'בני נתניה']] });
    const res = await POST(mockFileReq(file));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('game_results insert: something else broke');
    expect(inserts[1]).toEqual(prev);
  });
});
