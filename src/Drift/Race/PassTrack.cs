namespace Drift.Race;

/// <summary>
/// The track of the Sakura pass (docs/PLAN-SAKURA-ONLINE.md slice 1): game/sakura/track.json, written from the page's road by game/sakura/track.mjs,
/// so the server counts laps on the road the page draws. It is map 20 and kept apart from the old maps' list: the old race hub never offers it.
/// </summary>
public static class PassTrack
{
    public const int MapId = 20;
    /// <summary>The key of the pass's track among the services (the pass's relay has the same key).</summary>
    public const string Key = "sakura";

    public static RaceTrack Load()
    {
        // the file travels with the game page's files: next to the app when published, in the repository when run from source
        const string file = "track.json";
        var dir = Path.Combine(AppContext.BaseDirectory, "game", "sakura");
        if (!File.Exists(Path.Combine(dir, file)))
            for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null && !File.Exists(Path.Combine(dir, file)); d = d.Parent) dir = Path.Combine(d.FullName, "game", "sakura");
        var track = RaceTrack.FromJson(File.ReadAllText(Path.Combine(dir, file)));
        return track.MapId == MapId ? track : throw new InvalidDataException($"game/sakura/{file} is not map {MapId}");
    }
}
