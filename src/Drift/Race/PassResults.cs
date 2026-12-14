using Base.Core;
using Base.Data;
using Base.Web;
using Base.Web.Auth;
using Drift.Careers;
using Drift.GameAccounts;
using Drift.Play;
using Npgsql;

namespace Drift.Race;

public sealed record PassResultRequest(string? Map, int? Laps, int? Ms, int? Score, int? Car);

/// <summary>A person's result on a map of the pass: the fastest race, the highest drift score, how many races were counted. Checked: false while the numbers are the page's own, true once the server judged a race itself.</summary>
public sealed record PassResult(string Map, int Laps, int Ms, int Score, int Car, int Runs, bool Checked, DateTimeOffset At);

/// <summary>A race the server judged, as it was stored: the person's row as it stands now, and whether this race set its best judged time and score.</summary>
public sealed record PassJudged(PassResult Row, bool NewTime, bool NewScore);

/// <summary>Where the pass's hub keeps a race it judged itself (<see cref="PassHub"/>). Only ever called for a person or a games account, never for a guest.</summary>
public interface IPassResults
{
    Task<PassJudged> RecordCheckedAsync(Guid owner, string map, int laps, int ms, int score, int car, CancellationToken ct = default);
}

/// <summary>
/// The results of the Sakura pass, one row per person and map; every statement names the owner (DATA-03). A row is either the page's own numbers
/// (<c>checked = false</c>, the post below) or the server's (<c>checked = true</c>, a race the hub followed pose by pose); the two are never mixed:
/// the first judged race replaces what the page claimed, and a later post of the page changes nothing of a judged row.
/// With a career, a judged race also pays (<see cref="EarnAsync"/>): here and nowhere else, so nothing a page reports is ever paid.
/// </summary>
public sealed class PassResultStore(NpgsqlDataSource db, Career? career = null) : IPassResults
{
    static PassResult Read(NpgsqlDataReader r) => new(r.GetString(0), r.GetInt16(1), r.GetInt32(2), r.GetInt32(3), r.GetInt16(4), r.GetInt32(5), r.GetBoolean(6), r.Time(7));

    public Task<PassResult?> GetAsync(Guid owner, string map, CancellationToken ct = default) =>
        db.FirstAsync("select map, laps, ms, score, car_id, runs, checked, set_at from drift_pass_result where user_id = $1 and map = $2", Read, ct, owner, map);

    /// <summary>
    /// Counts a finished race the page reported; the time is kept when it is the person's fastest, the score when it is the highest. A row the server judged
    /// stays as it is (the page's numbers are claims). Returns the person's row as it stands.
    /// </summary>
    public async Task<PassResult> RecordAsync(Guid owner, string map, int laps, int ms, int score, int car, CancellationToken ct = default) =>
        (await db.FirstAsync(
            """
            insert into drift_pass_result (user_id, map, laps, ms, score, car_id) values ($1, $2, $3, $4, $5, $6)
            on conflict (user_id, map) do update set
              car_id = case when not drift_pass_result.checked and excluded.ms < drift_pass_result.ms then excluded.car_id else drift_pass_result.car_id end,
              ms = case when drift_pass_result.checked then drift_pass_result.ms else least(drift_pass_result.ms, excluded.ms) end,
              score = case when drift_pass_result.checked then drift_pass_result.score else greatest(drift_pass_result.score, excluded.score) end,
              runs = drift_pass_result.runs + case when drift_pass_result.checked then 0 else 1 end,
              set_at = case when drift_pass_result.checked then drift_pass_result.set_at else now() end
              where drift_pass_result.user_id = $1
            returning map, laps, ms, score, car_id, runs, checked, set_at
            """, Read, ct, owner, map, (short)laps, ms, score, (short)car))!;

    /// <summary>
    /// A race the server judged itself: the row becomes (or stays) a checked one. The first judged race replaces the page's own numbers, later ones keep the
    /// fastest time and the highest score, and <c>runs</c> counts judged races only. Says whether this race set the person's best judged time and score.
    /// Then the race pays for the career, once (<see cref="EarnAsync"/>: the line is named by the count of judged races), with this race's judged drift points.
    /// The caller is the hub, which stores people and games accounts only: a guest's race never comes here, so it is never paid.
    /// </summary>
    public async Task<PassJudged> RecordCheckedAsync(Guid owner, string map, int laps, int ms, int score, int car, CancellationToken ct = default)
    {
        var judged = (await db.FirstAsync(
            """
            with old as (select checked, ms, score from drift_pass_result where user_id = $1 and map = $2)
            insert into drift_pass_result (user_id, map, laps, ms, score, car_id, checked) values ($1, $2, $3, $4, $5, $6, true)
            on conflict (user_id, map) do update set
              car_id = case when not drift_pass_result.checked or excluded.ms < drift_pass_result.ms then excluded.car_id else drift_pass_result.car_id end,
              ms = case when drift_pass_result.checked then least(drift_pass_result.ms, excluded.ms) else excluded.ms end,
              score = case when drift_pass_result.checked then greatest(drift_pass_result.score, excluded.score) else excluded.score end,
              laps = excluded.laps,
              runs = case when drift_pass_result.checked then drift_pass_result.runs + 1 else 1 end,
              checked = true, set_at = now()
              where drift_pass_result.user_id = $1
            returning map, laps, ms, score, car_id, runs, checked, set_at, (select checked from old), (select ms from old), (select score from old)
            """, r =>
            {
                var first = r.IsDBNull(8) || !r.GetBoolean(8);   // no row before, or only the page's own numbers
                return new PassJudged(Read(r), first || ms < r.GetInt32(9), first || score > r.GetInt32(10));
            }, ct, owner, map, (short)laps, ms, score, (short)car))!;
        if (career is not null) await EarnAsync(career, owner, judged.Row, score, ct);
        return judged;
    }

    /// <summary>
    /// What a stored result earns for the career: the drift points of this race, by the catalogue's rule (<see cref="Career.EarnAsync"/>), and only when the server
    /// worked the numbers out itself (<see cref="PassResult.Checked"/>). A result the page reported earns nothing: a page never tells the server what it earned
    /// (docs/CONCEPT-GAME.md section 2). It is called where a judged race is stored (<see cref="RecordCheckedAsync"/>) and never for the page's post:
    /// that can return a checked row too, while the score it carried is only a claim.
    /// One race pays once: the line is named by the map and the count of the person's judged races.
    /// </summary>
    public static async Task<Earned?> EarnAsync(Career career, Guid owner, PassResult stored, int score, CancellationToken ct = default) =>
        stored.Checked ? await career.EarnAsync(owner, Career.ByDrift, $"{stored.Map}:{stored.Runs}", score, ct) : null;
}

/// <summary>
/// The result of a finished race on the Sakura pass, for a hub person (<c>/api</c>, the base's guard) and a games account (<c>/api/games</c>, its door); guests keep nothing.
/// The person comes from the session, never from the request. The numbers are the page's: they are checked only for what cannot be at all (a lap under 20 s would be
/// more than 440 km/h on average), kept apart from the boards and marked unchecked until the server follows the pass's race itself (docs/PLAN-SAKURA.md step 3).
/// </summary>
internal static class PassResultEndpoints
{
    /// <summary>The pass's race is three laps (game/sakura/race.js).</summary>
    public const int Laps = 3;
    public const string Map = "sakura";
    const int MinLapMs = 20_000, MaxMs = 3_600_000, MaxScore = 50_000_000;

    static object Body(PassResult? r) => new
    {
        result = r is null ? null : new { map = r.Map, laps = r.Laps, ms = r.Ms, score = r.Score, car = r.Car, runs = r.Runs, @checked = r.Checked, at = r.At },
    };

    public static void MapPassResults(this IEndpointRouteBuilder app)
    {
        foreach (var prefix in new[] { "/api", GameAccountEndpoints.Prefix })
        {
            app.MapGet(prefix + "/sakura/result", async (HttpContext ctx, PassResultStore store) =>
                Results.Ok(Body(await store.GetAsync(ctx.Owner(), Map, ctx.RequestAborted))));

            app.MapPost(prefix + "/sakura/result", async (PassResultRequest body, HttpContext ctx, PassResultStore store, RateLimit limit) =>
            {
                var me = ctx.Owner();
                if (!limit.Allow("pass-result", me.ToString("N"), 12, out var wait)) return Error.TooMany(wait).ToHttp();   // a race takes minutes: twelve a minute is only a script
                var v = new Validator();
                if ((body.Map ?? Map) != Map) v.Fail("map", "invalid");
                var laps = v.Int("laps", body.Laps, Laps, Laps);
                var ms = v.Int("ms", body.Ms, Laps * MinLapMs, MaxMs);
                var score = v.Int("score", body.Score, 0, MaxScore);
                var car = v.Int("car", body.Car, 0, PassEndpoint.Cars - 1);
                if (v.Error is { } error) return error.ToHttp();
                // nothing is paid here: these are the page's numbers. (The row that comes back can be a checked one, a race the hub judged before; it is unchanged.)
                return Results.Ok(Body(await store.RecordAsync(me, Map, laps, ms, score, car, ctx.RequestAborted)));
            });
        }
    }
}
