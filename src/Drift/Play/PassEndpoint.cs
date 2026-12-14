using Base.Web;
using Base.Web.Auth;
using Drift.Race;
using Drift.Relay;

namespace Drift.Play;

/// <summary>
/// The Sakura pass online (docs/ARCHITECTURE.md section 11): everybody who has the pass open drives in one world of its own. It is the same relay class with the same
/// frames as the lobby, but an instance of its own, so the pass and the old maps never see each other's cars and the pose checks run with the pass's numbers (its size,
/// its ten cars, its grid as the spawn place) instead of the lobby map's walls. Who plays is decided exactly as for the lobby (<see cref="PlayEndpoint.WhoAsync"/>):
/// a person behind the base's guard, a games account, a guest of a link or somebody without an account, each through its own door. Only the car comes from the page:
/// the pass has its own cars and its own garage on the device, and a number it does not know becomes the first car.
/// The socket also carries small JSON text frames: <see cref="PassHub"/> learns who joined and left which world, tells each room how many are in it and reads
/// what a page sends (the sender is always the session's person, the text only says what is asked).
/// </summary>
public static class PassEndpoint
{
    public const string RelayKey = "sakura";
    public const string Path = "/api/play/sakura/ws", GuestPath = "/api/guest/sakura/ws", OpenPath = "/api/open/sakura/ws", GamesPath = "/api/games/play/sakura/ws";

    /// <summary>How many car models the pass has (game/sakura/fleet.js; the page's net.js has the same number).</summary>
    public const int Cars = 10;

    /// <summary>The grid of the pass, where a restart puts the car (game/sakura/net.js START; a test of the page checks it against the road).</summary>
    public const double SpawnX = 6.4, SpawnZ = -21.99, SpawnRadius = 60;

    /// <summary>
    /// The pass lies between x -52..485 and z -457..269 (the middle of the road), so the bounds are a box around all of it. One generous top speed for every car
    /// (360 km/h): the server does not know the pass's cars yet (docs/PLAN-SAKURA.md step 3), the checks only stop what no car of the pass can do. With it the
    /// movement budget (64 m) covers the pass's "back to track" (at most 56 m back along the road).
    /// </summary>
    public static RelayOptions Options { get; } = new()
    {
        MaxPerWorld = 16, MaxWorlds = 8, MaxPerAddress = 16, JoinsPerMinutePerAddress = 60, FramesPerSecondPerAddress = 400,
        HalfX = 540, HalfZ = 500, Top = [.. Enumerable.Repeat(100.0, Cars)],
    };

    public static void MapPass(this WebApplication app)
    {
        var relay = app.Services.GetRequiredKeyedService<WorldRelay>(RelayKey);
        var sockets = app.Services.GetRequiredService<PersonSockets>();
        var stats = app.Services.GetRequiredService<StatsTracker>();
        var hub = app.Services.GetRequiredService<PassHub>();
        relay.SetSpawn(SpawnX, SpawnZ, SpawnRadius);
        async Task Pass(HttpContext ctx)
        {
            var p = await PlayEndpoint.WhoAsync(ctx);
            var car = int.TryParse(ctx.Request.Query["car"], out var c) && c is >= 0 and < Cars ? c : 0;
            await RelayEndpoint.Serve(ctx, relay, ctx.ClientIp(), car, p.Name.Length > 0 ? p.Name : null, p.Colour, worldKey: p.World,
                stillValid: p.StillValid, checkEvery: PlayEndpoint.SessionCheck,
                onText: hub.OnText,
                joined: s => { stats.Join(s, p.Id, p.Guest); sockets.Register(p.Id, PersonSockets.Pass, relay, s); hub.Joined(s, p.Id, s.Name, p.Guest, p.World, Options.MaxPerWorld); },
                left: s => { hub.Left(s); sockets.Unregister(p.Id, PersonSockets.Pass, s); _ = stats.LeaveAsync(s); });
        }
        app.Map(Path, Pass);
        app.Map(GuestPath, Pass);
        app.Map(GamesPath, Pass);
        app.Map(OpenPath, async (HttpContext ctx) =>
        {
            if (!OpenPlay.TryEnter()) { ctx.Response.StatusCode = 503; return; }   // too many without an account at once (the same count as the lobby's)
            try { await Pass(ctx); } finally { OpenPlay.Leave(); }
        });
        RelayEndpoint.RunTicker(relay, app.Lifetime.ApplicationStopping, app.Logger);
    }
}
