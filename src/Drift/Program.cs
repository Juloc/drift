using Base.Accounts;
using Drift;
using Drift.Careers;
using Base.Core;
using Base.Data;
using Base.Web;
using Base.Web.Settings;
using Drift.GameAccounts;
using Drift.Garage;
using Drift.Guests;
using Drift.Play;
using Drift.Race;
using Drift.Relay;
using System.IO.Compression;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.Extensions.FileProviders;

// The health check of the container: dotnet Drift.dll health
if (await BaseApp.RunCommandAsync(args) is { } exitCode) return exitCode;

var builder = WebApplication.CreateSlimBuilder(args);
// The one place where the app says what it is (read by /api/about, the sign-in pages and the people management).
builder.AddBase(new BaseAppOptions("drift", "Drift", typeof(Program).Assembly)
{
    Description = new Localized("A small drift racing game: drive around the open lobby with the others who are there.", "Ein kleines Drift-Rennspiel: fahr in der offenen Lobby mit allen, die gerade da sind."),
    Icon = "bolt",
    AccentHue = 350,                                  // the same number as --accent-hue in wwwroot/app.css
    Start = "/",
    Roles =
    [
        new AppRole("admin", new Localized("Administrator", "Administration")),
        new AppRole("member", new Localized("Driver", "Fahrer")),
    ],
    // guests: an own door (SEC-07): the check admits a live guest session, and the join path (which checks the link's secret itself)
    Doors = [new ApiDoor("/api/guest", GuestEndpoints.Check, 4096), new ApiDoor("/api/open", OpenPlay.Check, 4096), new ApiDoor(GameAccountEndpoints.Prefix, GameAccountEndpoints.Check, 4096)],
    Migrations = [MigrationSet.FromAssembly(typeof(Program).Assembly, "app")],
});
// Compression for the game's static files only (see Serve below): Brotli first, gzip as the fallback, the fastest level because the answer is made per request.
builder.Services.AddResponseCompression(o =>
{
    o.EnableForHttps = true;   // safe here: the files are public and carry no secret and nothing of the request, so BREACH has nothing to read
    o.Providers.Add<BrotliCompressionProvider>();
    o.Providers.Add<GzipCompressionProvider>();
    o.MimeTypes = ["text/javascript", "text/css", "text/html", "application/json", "image/svg+xml", "model/gltf-binary"];
});
builder.Services.Configure<BrotliCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);
builder.Services.Configure<GzipCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);
builder.Services.AddSingleton<GarageStore>();
builder.Services.AddSingleton<GuestService>();
builder.Services.AddSingleton<PassRoomStore>();
// the Juloc Games account: a module of its own (Drift.GameAccounts); the game plugs in through three small interfaces
builder.Services.AddSingleton<GameAccountService>();
builder.Services.AddSingleton(sp => new SignupGuard(sp.GetRequiredService<Npgsql.NpgsqlDataSource>(), TimeProvider.System));
builder.Services.AddSingleton<HashGate>();
builder.Services.AddSingleton<Bans>();
builder.Services.AddSingleton(sp => new LegalPages(sp.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>().WebRootFileProvider, sp.GetRequiredService<ILoggerFactory>().CreateLogger<LegalPages>()));
builder.Services.AddSingleton(sp => new Reports(sp.GetRequiredService<Npgsql.NpgsqlDataSource>(), sp.GetServices<IPlayerDirectory>(), TimeProvider.System));
builder.Services.AddSingleton<Owners>();
builder.Services.AddSingleton<IAccountData>(sp => sp.GetRequiredService<Owners>());
builder.Services.AddSingleton<IAccountEvents>(sp => sp.GetRequiredService<Owners>());
builder.Services.AddSingleton<IPlayerDirectory>(sp => sp.GetRequiredService<Owners>());
builder.Services.AddSingleton<IDisplayNames>(sp => sp.GetRequiredService<Owners>());
builder.Services.AddSingleton<TuningStore>();
builder.Services.AddSingleton<StatsStore>();
builder.Services.AddSingleton(sp => new StatsTracker(sp.GetRequiredService<StatsStore>(), TimeProvider.System));
builder.Services.AddSingleton<PersonSockets>();
// who is in which room of the Sakura pass, the pass's text messages and the races of its rooms (judged on the pass's own track, kept as checked results)
builder.Services.AddSingleton(sp => new PassHub(TimeProvider.System, sp.GetRequiredKeyedService<RaceTrack>(PassTrack.Key), sp.GetRequiredService<PassResultStore>(), PassEndpoint.Options.Top, PassEndpoint.Pays(sp.GetRequiredService<Career>())));
builder.Services.AddSingleton<SessionLife>();
builder.Services.AddSingleton(new WorldRelay(TimeProvider.System, PlayEndpoint.Options));
// the race has a world of its own (at most 8 racers), the same relay class
builder.Services.AddKeyedSingleton("race", (_, _) => new WorldRelay(TimeProvider.System, new RelayOptions { MaxPerWorld = RaceHub.MaxRacers, MaxWorlds = 1, MaxPerAddress = 16, JoinsPerMinutePerAddress = 120, FramesPerSecondPerAddress = 400 }));
// the Sakura pass has a relay of its own (its size, its cars): the pass and the old maps never see each other's cars
builder.Services.AddKeyedSingleton(PassEndpoint.RelayKey, (_, _) => new WorldRelay(TimeProvider.System, PassEndpoint.Options));
builder.Services.AddSingleton<PassResultStore>();
builder.Services.AddSingleton(CareerCatalogue.Load());   // the career's catalogue (game/data/career.json), the file the page reads too
builder.Services.AddSingleton<Career>();
builder.Services.AddKeyedSingleton(PassTrack.Key, (_, _) => PassTrack.Load());   // the pass's own track (map 20), not in the old maps' list
builder.Services.AddSingleton<RaceStore>();
builder.Services.AddSingleton<ChallengeStore>();
builder.Services.AddSingleton(sp => new ChallengeTracker(LoadChallenges(), sp.GetRequiredService<ChallengeStore>(), s => sp.GetRequiredService<TandemTracker>().TotalOf(s), id => sp.GetRequiredService<RaceHub>().CreativeOf(id)));
builder.Services.AddSingleton<IRaceChallenges>(sp => sp.GetRequiredService<ChallengeTracker>());
builder.Services.AddSingleton(sp => new TandemMatches(sp.GetRequiredService<RaceStore>(), boardOf: id => sp.GetRequiredService<RaceHub>().BoardOf(id)));
builder.Services.AddSingleton(sp => new TandemTracker(sp.GetRequiredService<RaceStore>(), 0, id => sp.GetRequiredService<RaceHub>().BoardOf(id), id => sp.GetRequiredService<RaceHub>().CreativeOf(id)));
builder.Services.AddSingleton<IReadOnlyDictionary<int, RaceTrack>>(LoadTracks());
builder.Services.AddSingleton(sp => new RaceHub(TimeProvider.System, sp.GetRequiredService<IReadOnlyDictionary<int, RaceTrack>>(), sp.GetRequiredService<RaceStore>(), sp.GetRequiredKeyedService<WorldRelay>("race"), Drift.Play.PlayEndpoint.Options.Top).WithStats(sp.GetRequiredService<StatsStore>()).WithChallenges(sp.GetRequiredService<IRaceChallenges>()));

var app = builder.Build();
await app.StartBaseAsync();
NameFilter.LoadFile(Path.Combine(AppContext.BaseDirectory, "games-names.txt"));   // the administrator's extra words (optional)
await app.Services.GetRequiredService<Owners>().SweepAsync();
app.Services.GetRequiredService<LegalPages>().WarnIfOpen();
app.UseBase();
app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20) });
// the game page's files: next to the app when published, in the repository when run from source (they are not in wwwroot)
static string? Find(string folder)
{
    var beside = Path.Combine(AppContext.BaseDirectory, folder);
    if (Directory.Exists(beside)) return beside;
    for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        if (Directory.Exists(Path.Combine(d.FullName, folder)) && Directory.Exists(Path.Combine(d.FullName, "base"))) return Path.Combine(d.FullName, folder);
    return null;
}
// the car models are .glb files, a type the static file server does not know
var mime = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
mime.Mappings[".glb"] = "model/gltf-binary";
void Serve(string path, string folder)
{
    if (Find(folder) is { } dir)
    {
        // only the paths of the static game files are compressed, never an /api answer (BREACH); the code and the models keep revalidating (ETag, "no-cache"):
        // a model changes under the same name, so a long max-age would show old models next to new code
        app.UseWhen(c => c.Request.Path.StartsWithSegments(path), b => b.UseResponseCompression());
        // The game has one address, /play/ (game/index.html, GAME-09). The older addresses lead to it with their query (the browser keeps the fragment, so an
        // invitation `#room=` survives): the page named after the look, the pages of the game accounts and of the guests, the folder address of the Sakura pass.
        // What the game does not know in the query (?challenge=, ?world= of the old game) opens its menu.
        if (path == "/play") app.Use((c, next) =>
        {
            var old = c.Request.Path.Value; var query = c.Request.QueryString;
            if (old is "/play/games.html" or "/play/guest.html") query = query.Add("from", old[6..]);   // the game asks the door of that page first (who plays: a game account, a guest of a link)
            else if (old is not ("/play" or "/play/index.html" or "/play/sakura.html" or "/play/sakura" or "/play/sakura/")) return next(c);
            c.Response.Redirect("/play/" + query); return Task.CompletedTask;
        });
        if (path == "/play") app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = new PhysicalFileProvider(dir), RequestPath = path });
        app.UseStaticFiles(new StaticFileOptions { FileProvider = new PhysicalFileProvider(dir), RequestPath = path, ContentTypeProvider = mime, OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-cache" });
    }
}
Serve("/play", "game");
Serve("/vendor/three", Path.Combine("vendor", "three"));
app.MapBase();
app.MapGarage();
app.MapTuning();
app.MapPlay();
{ var t0 = app.Services.GetRequiredService<IReadOnlyDictionary<int, RaceTrack>>()[0]; var lobby = app.Services.GetRequiredService<WorldRelay>(); lobby.SetGeometry(t0.Segments, t0.Obstacles); lobby.SetBounds(t0.HalfX, t0.HalfZ); if (t0.Spawn is { } sp) lobby.SetSpawn(sp.X, sp.Z, 60); }   // the lobby is map 0 (the meeting place): its walls and its size count for the checks
app.MapGuests();
app.MapPassRooms();
app.MapGameAccounts();
app.MapGameAdmin();
app.MapReports();
app.MapRace();
app.MapPass();
app.MapPassResults();
app.MapCareer();
app.MapStats();
app.MapChallenges();
{ var tr = app.Services.GetRequiredService<StatsTracker>(); tr.Follow(app.Services.GetRequiredService<WorldRelay>()); tr.Follow(app.Services.GetRequiredKeyedService<WorldRelay>("race")); tr.Follow(app.Services.GetRequiredKeyedService<WorldRelay>(PassEndpoint.RelayKey)); }
app.Run();
return 0;

static List<ChallengeDef> LoadChallenges()
{
    var dir = Path.Combine(AppContext.BaseDirectory, "game", "data");
    if (!Directory.Exists(dir))
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null && !Directory.Exists(dir); d = d.Parent) dir = Path.Combine(d.FullName, "game", "data");
    return ChallengeDef.Load(File.ReadAllText(Path.Combine(dir, "challenges.json")));
}

static Dictionary<int, RaceTrack> LoadTracks()
{
    // the map files the browser draws are the ones the server reads: next to the app when published, in the repository when run from source
    var dir = Path.Combine(AppContext.BaseDirectory, "game", "data");
    if (!Directory.Exists(dir))
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null && !Directory.Exists(dir); d = d.Parent) dir = Path.Combine(d.FullName, "game", "data");
    using var list = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(dir, "maps.json")));
    var tracks = new Dictionary<int, RaceTrack>();
    foreach (var m in list.RootElement.GetProperty("maps").EnumerateArray())
    {
        var t = RaceTrack.FromJson(File.ReadAllText(Path.Combine(dir, "maps", m.GetProperty("file").GetString()!)));
        tracks[t.MapId] = t;
    }
    return tracks;
}

public partial class Program;
