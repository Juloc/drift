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

/// <summary>A person's result on a map of the pass: the fastest race, the highest drift score, how many races were reported. Checked: false until the server works the numbers out itself.</summary>
public sealed record PassResult(string Map, int Laps, int Ms, int Score, int Car, int Runs, bool Checked, DateTimeOffset At);

/// <summary>The results of the Sakura pass, one row per person and map; every statement names the owner (DATA-03).</summary>
public sealed class PassResultStore(NpgsqlDataSource db)
{
    static PassResult Read(NpgsqlDataReader r) => new(r.GetString(0), r.GetInt16(1), r.GetInt32(2), r.GetInt32(3), r.GetInt16(4), r.GetInt32(5), r.GetBoolean(6), r.Time(7));

    public Task<PassResult?> GetAsync(Guid owner, string map, CancellationToken ct = default) =>
        db.FirstAsync("select map, laps, ms, score, car_id, runs, checked, set_at from drift_pass_result where user_id = $1 and map = $2", Read, ct, owner, map);

    /// <summary>Counts a finished race; the time is kept when it is the person's fastest, the score when it is the highest. Returns the person's row as it stands.</summary>
    public async Task<PassResult> RecordAsync(Guid owner, string map, int laps, int ms, int score, int car, CancellationToken ct = default) =>
        (await db.FirstAsync(
            """
            insert into drift_pass_result (user_id, map, laps, ms, score, car_id) values ($1, $2, $3, $4, $5, $6)
            on conflict (user_id, map) do update set
              car_id = case when excluded.ms < drift_pass_result.ms then excluded.car_id else drift_pass_result.car_id end,
              ms = least(drift_pass_result.ms, excluded.ms), score = greatest(drift_pass_result.score, excluded.score),
              runs = drift_pass_result.runs + 1, checked = false, set_at = now()
              where drift_pass_result.user_id = $1
            returning map, laps, ms, score, car_id, runs, checked, set_at
            """, Read, ct, owner, map, (short)laps, ms, score, (short)car))!;

    /// <summary>
    /// What a stored result earns for the career: the drift points of this race, by the catalogue's rule (<see cref="Career.EarnAsync"/>), and only when the server
    /// worked the numbers out itself (<see cref="PassResult.Checked"/>). A result the page reported earns nothing: a page never tells the server what it earned
    /// (docs/CONCEPT-GAME.md section 2). Until the server follows the pass's race no row is checked, so today nothing is paid here.
    /// One race pays once: the line is named by the map and the count of the person's races.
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

            app.MapPost(prefix + "/sakura/result", async (PassResultRequest body, HttpContext ctx, PassResultStore store, Career career, RateLimit limit) =>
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
                var stored = await store.RecordAsync(me, Map, laps, ms, score, car, ctx.RequestAborted);
                await PassResultStore.EarnAsync(career, me, stored, score, ctx.RequestAborted);
                return Results.Ok(Body(stored));
            });
        }
    }
}
