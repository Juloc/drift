using Base.Web;
using Base.Web.Auth;
using Drift.Careers;
using Drift.GameAccounts;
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

    /// <summary>How many car models the pass has: the rows of game/sim/cars.js (the page's net.js counts the same table; its test reads this number).</summary>
    public const int Cars = 12;

    /// <summary>The grid of the pass, where a restart puts the car (game/net/net.js START; a test of the page checks it against the road).</summary>
    public const double SpawnX = 6.4, SpawnZ = -21.99, SpawnRadius = 60;

    /// <summary>
    /// The pass lies between x -52..485 and z -457..269 (the middle of the road), so the bounds are a box around all of it. One generous top speed for every car
    /// (360 km/h): the server does not know the pass's cars yet (docs/PLAN-SAKURA.md step 3), the checks only stop what no car of the pass can do. With it the
    /// movement budget (64 m) covers the pass's "back to track" (at most 56 m back along the road). 120 worlds: the pass's public ones (8 are 128 drivers), 4 each
    /// for the public meeting place and the public practice ground (<see cref="PassHub.PublicWorlds"/>), and one per place for the guest links and for up to 27
    /// private lobbies (<see cref="PassRoomStore.MaxLive"/>, 81 worlds when every room is driven at all three places); the world number is one byte of the frame.
    /// </summary>
    public static RelayOptions Options { get; } = new()
    {
        MaxPerWorld = 16, MaxWorlds = 120, MaxPerAddress = 16, JoinsPerMinutePerAddress = 60, FramesPerSecondPerAddress = 400,
        HalfX = 540, HalfZ = 500, Top = [.. Enumerable.Repeat(100.0, Cars)],
    };

    /// <summary>How often a socket in a private lobby asks whether its session and its room still live; nothing set: as every socket (<see cref="PlayEndpoint.SessionCheck"/>). Tests make it short.</summary>
    public static TimeSpan? RoomCheck { get; set; }

    /// <summary>
    /// What a race the hub judged pays a driver: the career's own rule for a race against people (<see cref="Career.EarnRaceAsync"/>: the judged drift points
    /// and the place, once per race and driver). The hub calls it only for a result it stored, so never for a guest and never with a page's number.
    /// </summary>
    public static PassHub.RacePay Pays(Career career) => (person, race, driftPoints, place, ct) => career.EarnRaceAsync(person, race, driftPoints, place, online: true, ct);

    /// <summary>The relay's world key of a private lobby. It is only ever made here, from the id of a room the database called live.</summary>
    public static string RoomKey(Guid room) => PassHub.RoomPrefix + room.ToString("N");

    public static void MapPass(this WebApplication app)
    {
        var relay = app.Services.GetRequiredKeyedService<WorldRelay>(RelayKey);
        var sockets = app.Services.GetRequiredService<PersonSockets>();
        var stats = app.Services.GetRequiredService<StatsTracker>();
        var hub = app.Services.GetRequiredService<PassHub>();
        var rooms = app.Services.GetRequiredService<PassRoomStore>();
        var bans = app.Services.GetRequiredService<Bans>();
        rooms.Present = id => hub.Count(RoomKey(id));   // how many are in a room: the hub's count (the rooms' endpoints answer n and room_full with it)
        var door = new object();                        // one at a time through the door of a private lobby, so two joins at once cannot both take the last place
        relay.SetSpawn(SpawnX, SpawnZ, SpawnRadius);
        hub.Follow(relay);                              // the races of the rooms are judged from the poses this relay accepted
        async Task Pass(HttpContext ctx)
        {
            // A banned address gets no socket through any door, also not the one without an account (a ban ends the sockets that are open, `Owners.Banned`;
            // without this the page would simply come back). Asked before anything else is read; 403 before the upgrade, as sign-up and sign-in answer.
            if (await bans.BannedAsync(ctx.ClientIp(), ctx.RequestAborted)) { ctx.Response.StatusCode = 403; return; }
            var p = await PlayEndpoint.WhoAsync(ctx);
            // Without an account there is no person: the id of the open door comes from the page (`?id=`), so on the pass it is never the key of anything. Every such
            // socket gets an id made here, for this socket only; nobody can name another socket to replace it, and two tabs of one device are two visitors
            // (held by the limits per address and by `OpenPlay.Cap`).
            if (ctx.Items.ContainsKey(OpenPlay.Key)) p = p with { Id = Guid.NewGuid() };
            var car = int.TryParse(ctx.Request.Query["car"], out var c) && c is >= 0 and < Cars ? c : 0;
            // Where the page drives (`?place=`: the meeting place, the practice ground; anything else is the pass). Each place is a world of its own, whoever's
            // lobby it is (docs/PLAN-SAKURA.md, "Public or private"); the word of the page only ever chooses between the three.
            var place = PassHub.PlaceOf(ctx.Request.Query["place"]);
            var group = p.World; var max = Options.MaxPerWorld; var valid = p.StillValid; var check = PlayEndpoint.SessionCheck; var isRoom = false;
            if (ctx.Request.Query.ContainsKey("room"))
            {
                // A private lobby (docs/PLAN-SAKURA-ONLINE.md 2 C). Who plays is already known (the door's guard, WhoAsync); the room is asked from the database
                // again here, the id in the address is only a question. Everybody who has the id may come in, also a guest of a link and a visitor without an
                // account (the owner's decision of 2026-12-14: "private" is everybody with my link or code); the id is what the door by code answered. A room
                // that is unknown, ended or expired gets the same 404 before the upgrade, and nobody is moved to the public lobby without a word.
                if (!Guid.TryParse(ctx.Request.Query["room"], out var id) || await rooms.MaxOfAsync(id, ctx.RequestAborted) is not { } size) { ctx.Response.StatusCode = 404; return; }
                group = RoomKey(id); max = size; isRoom = true; check = RoomCheck ?? check;
                if (hub.Count(group) >= max) { ctx.Response.StatusCode = 409; return; }   // full, counted over all its places: no socket at all (the real gate is at the join below)
                valid = async () => await p.StillValid() && await rooms.MaxOfAsync(id) is not null;   // ended, expired or deleted with its owner: BYE 7 at the next check
            }
            var world = PassHub.KeyOf(group, place);
            if (group is null && place != PassHub.Pass)
            {
                // a public place beside the pass: the first of its worlds with room (the pass's own public worlds are the relay's, as before)
                var n = 0;
                while (n < PassHub.PublicWorlds && hub.Count(PassHub.KeyOf(null, place, n)!) >= max) n++;
                if (n == PassHub.PublicWorlds) { ctx.Response.StatusCode = 409; return; }
                world = PassHub.KeyOf(null, place, n);
            }
            await RelayEndpoint.Serve(ctx, relay, ctx.ClientIp(), car, p.Name.Length > 0 ? p.Name : null, p.Colour, worldKey: world,
                stillValid: valid, checkEvery: check,
                onText: hub.OnText,
                joined: s =>
                {
                    bool full;
                    lock (door) { full = isRoom && hub.Count(group!) >= max; if (!full) hub.Joined(s, p.Id, s.Name, p.Guest, world, max); }
                    if (full) { relay.Drop(s, Wire.ByeFull); return; }   // somebody else took the last place between the check and the join: never one more than the room's size
                    stats.Join(s, p.Id, p.Guest); sockets.Register(p.Id, PersonSockets.Pass, relay, s);
                },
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
        _ = Task.Run(async () =>   // a visitor's room goes once nobody is in it any more
        {
            using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
            try
            {
                while (await timer.WaitForNextTickAsync(app.Lifetime.ApplicationStopping))
                    try { await rooms.SweepEmptyAsync(app.Lifetime.ApplicationStopping); }
                    catch (Exception e) when (e is not OperationCanceledException) { app.Logger.LogError(e, "removing empty rooms failed"); }
            }
            catch (OperationCanceledException) { }
        });
        // the races' clock, ten times a second (as the old race hub's); a tick that fails is logged and the next one runs as usual
        _ = Task.Run(async () =>
        {
            using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(100));
            var errors = 0;
            try
            {
                while (await timer.WaitForNextTickAsync(app.Lifetime.ApplicationStopping))
                {
                    try { hub.Tick(); }
                    catch (Exception e) when (e is not OperationCanceledException) { if (++errors == 1 || errors % 150 == 0) app.Logger.LogError(e, "pass race tick failed ({Count} so far)", errors); }
                }
            }
            catch (OperationCanceledException) { }
        });
    }
}
