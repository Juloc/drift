using System.Text.Json;
using System.Text.RegularExpressions;

namespace Drift.Careers;

public sealed record CatalogueCar(int Price, int Base);

/// <summary>A part of the catalogue. <see cref="NeedsSlot"/> and <see cref="NeedsParts"/>: the slot that must hold one of these parts for this one to work (none: null).</summary>
public sealed record CataloguePart(string Slot, string Id, string Group, int Stage, int Price, int Points, string? NeedsSlot, IReadOnlyList<string> NeedsParts);

public sealed record CatalogueClass(string Id, int From);
public sealed record CatalogueLevel(int Level, long Xp, int Credits);
public sealed record CatalogueTask(string Id, string Measure, long Goal, int Credits);

/// <summary>
/// The career's catalogue, <c>game/data/career.json</c>: the one file the server and the page both read (the page through <c>game/net/career.js</c>).
/// Every price, rating and pay rate is in it and nowhere else. The server reads it once at start; a file that does not hold together stops the start.
/// The rating and the class of a build are pure functions of its numbers, the same as <c>career.js</c>: both sides are checked against
/// <c>tests/vectors/career-class.json</c>.
/// </summary>
public sealed partial class CareerCatalogue
{
    [GeneratedRegex(@"\A[a-z0-9-]{1,32}\z")] private static partial Regex KeyPattern();
    /// <summary>What a key of a car, a slot or a part can look like (the columns of migration 021 hold the same).</summary>
    public static bool ValidKey(string? key) => key is not null && KeyPattern().IsMatch(key);

    public static string PartKey(string slot, string part) => slot + "/" + part;

    public required string StartCar { get; init; }
    /// <summary>The cars a new player picks the free first one from; <see cref="StartCar"/> is one of them.</summary>
    public required IReadOnlyList<string> StartCars { get; init; }
    public required int StartCredits { get; init; }
    public required IReadOnlyDictionary<string, CatalogueCar> Cars { get; init; }
    /// <summary>By <see cref="PartKey"/>. The stock part of a slot is not in it: it is free and is what an empty slot holds.</summary>
    public required IReadOnlyDictionary<string, CataloguePart> Parts { get; init; }
    public required IReadOnlySet<string> Slots { get; init; }
    public required IReadOnlyList<CatalogueClass> Classes { get; init; }
    public required IReadOnlyList<CatalogueLevel> Levels { get; init; }
    public required int XpPerCredit { get; init; }
    public required int DriftPer1000 { get; init; }
    public required int TandemPer1000 { get; init; }
    public required IReadOnlyList<int> RaceBots { get; init; }
    public required IReadOnlyList<int> RaceOnline { get; init; }
    public required IReadOnlyDictionary<string, int> Practice { get; init; }
    public required IReadOnlyList<CatalogueTask> Daily { get; init; }
    public required IReadOnlyList<CatalogueTask> Weekly { get; init; }

    /// <summary>Does the part fitted in this slot count? Stock and unknown parts never do, and a part that needs another one only beside it (as the workshop's build.js).</summary>
    public CataloguePart? Counted(IReadOnlyDictionary<string, string> parts, string slot) =>
        parts.TryGetValue(slot, out var id) && id is not null && Parts.TryGetValue(PartKey(slot, id), out var part)
        && (part.NeedsSlot is null || (parts.TryGetValue(part.NeedsSlot, out var beside) && part.NeedsParts.Contains(beside))) ? part : null;

    /// <summary>The rating of a build: the car's base value plus the points of every fitted part that counts. Null for a car the catalogue does not have.</summary>
    public int? Rating(string car, IReadOnlyDictionary<string, string> parts) =>
        Cars.TryGetValue(car, out var row) ? row.Base + parts.Keys.Sum(slot => Counted(parts, slot)?.Points ?? 0) : null;

    /// <summary>The class of a rating: the last class that starts at or below it (D to S); below the first class it is the first.</summary>
    public string ClassOf(int rating)
    {
        var id = Classes[0].Id;
        foreach (var c in Classes) if (rating >= c.From) id = c.Id;
        return id;
    }

    /// <summary>The driver level for an amount of experience (1 with none).</summary>
    public int LevelOf(long xp)
    {
        var level = 1;
        foreach (var row in Levels) if (xp >= row.Xp) level = row.Level;
        return level;
    }

    /// <summary>The experience the level after this one starts at; null at the last level.</summary>
    public long? NextXp(int level) => Levels.FirstOrDefault(row => row.Level == level + 1)?.Xp;

    /// <summary>The file travels with the game page's files: next to the app when published, in the repository when run from source (as the pass's track).</summary>
    public static CareerCatalogue Load()
    {
        const string file = "career.json";
        var dir = Path.Combine(AppContext.BaseDirectory, "game", "data");
        if (!File.Exists(Path.Combine(dir, file)))
            for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null && !File.Exists(Path.Combine(dir, file)); d = d.Parent) dir = Path.Combine(d.FullName, "game", "data");
        return Parse(File.ReadAllText(Path.Combine(dir, file)));
    }

    public static CareerCatalogue Parse(string json)
    {
        static InvalidDataException Bad(string what) => new("game/data/career.json: " + what);
        static string Key(string? key, string what) => ValidKey(key) ? key! : throw Bad($"{what} '{key}' is not a key (a-z, 0-9, dash, at most 32)");
        static int Whole(JsonElement e, string name, string what, int min = 0) =>
            e.TryGetProperty(name, out var v) && v.TryGetInt32(out var n) && n >= min ? n : throw Bad($"{what}: '{name}' must be a whole number of at least {min}");

        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;

        var cars = new Dictionary<string, CatalogueCar>(StringComparer.Ordinal);
        foreach (var c in root.GetProperty("cars").EnumerateObject())
            cars.Add(Key(c.Name, "car"), new CatalogueCar(Whole(c.Value, "price", c.Name), Whole(c.Value, "base", c.Name)));

        var parts = new Dictionary<string, CataloguePart>(StringComparer.Ordinal);
        foreach (var p in root.GetProperty("parts").EnumerateObject())
        {
            if (p.Name.Split('/') is not [var slot, var id] || id == "stock") throw Bad($"part '{p.Name}' must be named slot/part and is never the stock part");
            string? needsSlot = null; List<string> needsParts = [];
            if (p.Value.TryGetProperty("needs", out var needs))
            {
                if (needs.ValueKind != JsonValueKind.Array || needs.GetArrayLength() != 2 || needs[1].ValueKind != JsonValueKind.Array) throw Bad($"{p.Name}: 'needs' is [slot, [parts]]");
                needsSlot = Key(needs[0].GetString(), "slot");
                needsParts = [.. needs[1].EnumerateArray().Select(n => Key(n.GetString(), "part"))];
            }
            if (!p.Value.TryGetProperty("points", out var points) || !points.TryGetInt32(out var pts)) throw Bad($"{p.Name}: 'points' must be a whole number");
            parts.Add(p.Name, new CataloguePart(Key(slot, "slot"), Key(id, "part"), Key(p.Value.GetProperty("group").GetString(), "group"),
                Whole(p.Value, "stage", p.Name, 1), Whole(p.Value, "price", p.Name), pts, needsSlot, needsParts));
        }
        foreach (var p in parts.Values.Where(p => p.NeedsSlot is not null))
            if (p.NeedsSlot == p.Slot || p.NeedsParts.Count == 0 || p.NeedsParts.Any(n => !parts.ContainsKey(PartKey(p.NeedsSlot!, n)))) throw Bad($"{PartKey(p.Slot, p.Id)} needs a part that is not in the catalogue");

        var classes = root.GetProperty("classes").EnumerateArray().Select(c => new CatalogueClass(c.GetProperty("id").GetString() ?? throw Bad("a class without an id"), c.GetProperty("from").GetInt32())).ToList();
        if (classes.Count == 0 || classes.Zip(classes.Skip(1)).Any(p => p.Second.From <= p.First.From)) throw Bad("the classes must rise");

        var levels = root.GetProperty("levels").EnumerateArray()
            .Select(l => new CatalogueLevel(Whole(l, "level", "level", 1), l.GetProperty("xp").GetInt64(), l.TryGetProperty("credits", out _) ? Whole(l, "credits", "level") : 0)).ToList();
        if (levels.Count == 0 || levels[0].Xp != 0 || levels.Where((l, i) => l.Level != i + 1 || (i > 0 && l.Xp <= levels[i - 1].Xp)).Any()) throw Bad("the levels must start at 1 with no experience and rise");

        var start = root.GetProperty("start");
        var startCar = start.GetProperty("car").GetString();
        if (startCar is null || !cars.ContainsKey(startCar)) throw Bad("the starter car is not one of the cars");
        List<string> startCars = start.TryGetProperty("cars", out var choice) ? [.. choice.EnumerateArray().Select(c => Key(c.GetString(), "first car"))] : [startCar];
        if (!startCars.Contains(startCar) || startCars.Any(c => !cars.ContainsKey(c))) throw Bad("the first cars must be cars, and the starter car one of them");

        var pay = root.GetProperty("pay");
        List<int> Places(string name) => [.. pay.GetProperty("race").GetProperty(name).EnumerateArray().Select(n => n.TryGetInt32(out var credits) && credits >= 0 ? credits : throw Bad("race pay must be whole credits"))];
        List<CatalogueTask> Tasks(string name)
        {
            var list = pay.GetProperty(name).EnumerateArray().Select(t => new CatalogueTask(Key(t.GetProperty("id").GetString(), "task"), t.GetProperty("measure").GetString() ?? "",
                t.GetProperty("goal").GetInt64() is > 0 and var goal ? goal : throw Bad("a task needs a goal"), Whole(t, "credits", "task"))).ToList();
            return list.Select(t => t.Id).Distinct().Count() == list.Count ? list : throw Bad($"two {name} tasks with one id");
        }

        return new CareerCatalogue
        {
            StartCar = startCar, StartCars = startCars, StartCredits = Whole(start, "credits", "start"),
            Cars = cars, Parts = parts, Slots = parts.Values.Select(p => p.Slot).ToHashSet(StringComparer.Ordinal), Classes = classes, Levels = levels,
            XpPerCredit = Whole(root.GetProperty("xp"), "perCredit", "xp"),
            DriftPer1000 = Whole(pay.GetProperty("drift"), "per1000", "drift pay"), TandemPer1000 = Whole(pay.GetProperty("drift"), "tandemPer1000", "drift pay"),
            RaceBots = Places("bots"), RaceOnline = Places("online"),
            Practice = pay.GetProperty("practice").EnumerateObject().ToDictionary(p => Key(p.Name, "exercise"), p => p.Value.TryGetInt32(out var credits) && credits >= 0 ? credits : throw Bad("practice pay must be whole credits"), StringComparer.Ordinal),
            Daily = Tasks("daily"), Weekly = Tasks("weekly"),
        };
    }
}
