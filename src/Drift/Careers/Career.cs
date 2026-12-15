using Base.Core;
using Base.Data;
using Npgsql;

namespace Drift.Careers;

/// <summary>One owned car: what is fitted (slot to part, as the workshop's <c>build.parts</c>; a slot that is missing holds the stock part) and every part bought for it (<c>slot/part</c>).</summary>
public sealed record CareerCar(string Key, IReadOnlyDictionary<string, string> Parts, IReadOnlyList<string> Owned);

/// <summary>A player's career as it stands. <see cref="Kept"/>: false for somebody the server keeps nothing for (a guest, a visitor without an account).</summary>
/// <param name="Choose">the free first car is still to be picked (<see cref="Career.ChooseStartAsync"/>)</param>
public sealed record CareerState(bool Kept, long Credits, long Xp, string Car, IReadOnlyList<CareerCar> Cars, bool Choose = false);

/// <summary>What an earning gave: the credits booked for it (0: nothing, see <see cref="Career.EarnAsync"/>), those of level rewards it set off, and where the player stands after it.</summary>
public sealed record Earned(int Credits, int Rewards, long Balance, int Level);

/// <summary>
/// The career of the Sakura game (docs/ARCHITECTURE.md section 12): credits, experience, owned cars and the parts on each, rows of <c>drift_career*</c>.
/// The server alone decides what is earned and what a purchase costs: every amount comes from the catalogue (<see cref="CareerCatalogue"/>), never from a request.
/// Every statement names the owner (DATA-03). Everything that changes a player's rows runs in one transaction that first locks the player's wallet row
/// (<see cref="LockAsync"/>), so a player's changes happen one after another: two clicks at once buy once, and credits are never spent twice.
/// Every change of the credits writes a ledger line in the same transaction; the lines of a player add up to the wallet.
/// </summary>
public sealed class Career(NpgsqlDataSource db, CareerCatalogue catalogue)
{
    /// <summary>The most credits one player can earn by playing in one day (UTC), whatever the reasons; level rewards are not counted. Above it an earning gives what is left, then nothing.</summary>
    public const int MaxEarnedPerDay = 50_000;

    /// <summary>
    /// The reasons of <see cref="EarnAsync"/>, each with its rule from the catalogue's <c>pay</c>. Drift: the amount is judged drift points (alone, or in tandem).
    /// Race: the amount is the place (1 is the winner), against bots or online. Practice: the reference is the exercise, paid once ever. Daily and weekly:
    /// the reference is the task, the amount what was reached; paid once a day or a week when it meets the task's goal.
    /// </summary>
    public const string ByDrift = "drift", ByTandem = "drift_tandem", ByRaceBots = "race_bots", ByRaceOnline = "race_online", ByPractice = "practice", ByDaily = "daily", ByWeekly = "weekly";
    static readonly string[] Earning = [ByDrift, ByTandem, ByRaceBots, ByRaceOnline, ByPractice, ByDaily, ByWeekly];
    /// <summary>The ledger's other reasons: the credits a new player starts with, a level's reward, a car and a part bought.</summary>
    public const string ForStart = "start", ForLevel = "level", ForCar = "car", ForPart = "part";

    /// <summary>The reference of the start line of a wallet an earning made before the player picked a first car; picking one turns it into <see cref="ForStart"/>, as every other wallet has it.</summary>
    const string StartOpen = "open";

    public CareerCatalogue Catalogue => catalogue;

    static Error CarUnknown() => Error.NotFound("car_unknown", "This car does not exist.");
    /// <summary>One answer for a car that is not the caller's: not bought, somebody else's and no car at all look the same.</summary>
    static Error CarNotOwned() => Error.NotFound("car_not_owned", "You do not own this car.");
    static Error PartUnknown() => Error.NotFound("part_unknown", "This part does not exist.");
    static Error Short() => Error.Conflict("credits_short", "Not enough credits.");

    /// <summary>May the player (of $1) still pick the first car: the start line is open, and nothing was bought since.</summary>
    const string OpenSql = """
        select exists (select 1 from drift_career_ledger where user_id = $1 and reason = 'start' and reference = 'open')
           and not exists (select 1 from drift_career_part where user_id = $1)
           and (select count(*) from drift_career_car where user_id = $1) = 1
        """;

    /// <summary>
    /// What somebody has before anything is kept: the starter car as it leaves the factory, level 1. A new player with an account sees the credits the first
    /// kept thing will bring (<paramref name="kept"/> true); a guest or a visitor has none and never will.
    /// </summary>
    public CareerState Starter(bool kept) =>
        new(kept, kept ? catalogue.StartCredits : 0, 0, catalogue.StartCar, [new CareerCar(catalogue.StartCar, new Dictionary<string, string>(), [])], Choose: kept);

    /// <summary>The caller's career. Reads only: a player nothing was kept for yet gets the starter state and no row is written.</summary>
    public async Task<CareerState> ReadAsync(Guid owner, CancellationToken ct = default)
    {
        var wallet = await db.FirstAsync("select credits, xp, car from drift_career where user_id = $1", r => new Wallet(r.GetInt64(0), r.GetInt64(1), r.GetString(2)), ct, owner);
        if (wallet is null) return Starter(kept: true);
        var keys = await db.QueryAsync("select car from drift_career_car where user_id = $1 order by bought_at, car", r => r.GetString(0), ct, owner);
        var rows = await db.QueryAsync("select car, slot, part, fitted from drift_career_part where user_id = $1 order by car, slot, part",
            r => (Car: r.GetString(0), Slot: r.GetString(1), Part: r.GetString(2), Fitted: r.GetBoolean(3)), ct, owner);
        // a car or a part the catalogue no longer has is not shown (its rows stay: it comes back with the catalogue)
        var cars = keys.Where(catalogue.Cars.ContainsKey).Select(key =>
        {
            var mine = rows.Where(p => p.Car == key && catalogue.Parts.ContainsKey(CareerCatalogue.PartKey(p.Slot, p.Part))).ToList();
            return new CareerCar(key, mine.Where(p => p.Fitted).ToDictionary(p => p.Slot, p => p.Part), [.. mine.Select(p => CareerCatalogue.PartKey(p.Slot, p.Part))]);
        }).ToList();
        // the selected car is one that is shown: when the catalogue no longer has it, the first car the player still has (the starter car is in every wallet)
        var selected = cars.Any(c => c.Key == wallet.Car) ? wallet.Car : cars.FirstOrDefault()?.Key ?? catalogue.StartCar;
        return new CareerState(true, wallet.Credits, wallet.Xp, selected, cars, await db.ScalarAsync<bool>(OpenSql, ct, owner));
    }

    sealed record Wallet(long Credits, long Xp, string Car);

    /// <summary>
    /// The first statement of everything that changes a player's rows: the wallet row, locked until the transaction ends. A player nothing was kept for yet gets
    /// the wallet here, with the starter car and the starting credits (and their ledger line); two first requests at once make one wallet.
    /// </summary>
    async Task<Wallet> LockAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid owner, CancellationToken ct, string start = ForStart)
    {
        if (await conn.ExecAsync(tx, "insert into drift_career (user_id, credits, car) values ($1, $2, $3) on conflict (user_id) do nothing", ct, owner, (long)catalogue.StartCredits, catalogue.StartCar) == 1)
        {
            await conn.ExecAsync(tx, "insert into drift_career_car (user_id, car) values ($1, $2)", ct, owner, catalogue.StartCar);
            if (catalogue.StartCredits > 0)
                await conn.ExecAsync(tx, "insert into drift_career_ledger (user_id, amount, reason, reference, balance) values ($1, $2, $3, $4, $2)", ct, owner, catalogue.StartCredits, ForStart, start);
        }
        await using var cmd = conn.Cmd(tx, "select credits, xp, car from drift_career where user_id = $1 for update", owner);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        await r.ReadAsync(ct);
        return new Wallet(r.GetInt64(0), r.GetInt64(1), r.GetString(2));
    }

    /// <summary>Changes the credits (and adds experience) and writes the ledger line for it. Only under <see cref="LockAsync"/>. Returns the balance after it.</summary>
    static async Task<long> BookAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid owner, int amount, long xp, string reason, string reference, CancellationToken ct)
    {
        await using var cmd = conn.Cmd(tx, "update drift_career set credits = credits + $2, xp = xp + $3, updated_at = now() where user_id = $1 returning credits", owner, (long)amount, xp);
        var balance = (long)(await cmd.ExecuteScalarAsync(ct))!;
        await conn.ExecAsync(tx, "insert into drift_career_ledger (user_id, amount, reason, reference, balance) values ($1, $2, $3, $4, $5)", ct, owner, amount, reason, reference, balance);
        return balance;
    }

    static async Task<bool> OwnsAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid owner, string car, CancellationToken ct)
    {
        await using var cmd = conn.Cmd(tx, "select exists (select 1 from drift_career_car where user_id = $1 and car = $2)", owner, car);
        return (bool)(await cmd.ExecuteScalarAsync(ct))!;
    }

    /// <summary>
    /// Gives a new player the free first car, one of the catalogue's <c>start.cars</c>, in place of the starter car, and makes it the selected one. Once: refused for
    /// a player who picked one, who bought something, or whose wallet is older than the choice (they keep what they own).
    /// </summary>
    public async Task<Error?> ChooseStartAsync(Guid owner, string car, CancellationToken ct = default)
    {
        if (!catalogue.StartCars.Contains(car)) return Error.Conflict("start_car", "This is not one of the first cars.");
        return await db.InTransactionAsync<Error?>(async (conn, tx) =>
        {
            await LockAsync(conn, tx, owner, ct, StartOpen);
            await using (var open = conn.Cmd(tx, OpenSql, owner))
                if (!(bool)(await open.ExecuteScalarAsync(ct))!) return Error.Conflict("start_chosen", "You already have your first car.");
            await conn.ExecAsync(tx, "update drift_career_car set car = $2 where user_id = $1", ct, owner, car);   // the one car there is (OpenSql)
            await conn.ExecAsync(tx, "update drift_career set car = $2, updated_at = now() where user_id = $1", ct, owner, car);
            await conn.ExecAsync(tx, "update drift_career_ledger set reference = $2 where user_id = $1 and reason = $2 and reference = $3", ct, owner, ForStart, StartOpen);
            return null;
        }, ct);
    }

    /// <summary>Buys a car at the catalogue's price. Null when it is bought; the selected car stays the selected one.</summary>
    public async Task<Error?> BuyCarAsync(Guid owner, string car, CancellationToken ct = default)
    {
        if (!catalogue.Cars.TryGetValue(car, out var row)) return CarUnknown();
        return await db.InTransactionAsync<Error?>(async (conn, tx) =>
        {
            var wallet = await LockAsync(conn, tx, owner, ct);
            if (await OwnsAsync(conn, tx, owner, car, ct)) return Error.Conflict("car_owned", "You already own this car.");
            if (wallet.Credits < row.Price) return Short();
            if (row.Price > 0) await BookAsync(conn, tx, owner, -row.Price, 0, ForCar, car, ct);
            await conn.ExecAsync(tx, "insert into drift_career_car (user_id, car) values ($1, $2)", ct, owner, car);
            return null;
        }, ct);
    }

    /// <summary>Makes an owned car the selected one.</summary>
    public async Task<Error?> SelectCarAsync(Guid owner, string car, CancellationToken ct = default)
    {
        if (!catalogue.Cars.ContainsKey(car)) return CarNotOwned();
        return await db.InTransactionAsync<Error?>(async (conn, tx) =>
        {
            await LockAsync(conn, tx, owner, ct);
            if (!await OwnsAsync(conn, tx, owner, car, ct)) return CarNotOwned();
            await conn.ExecAsync(tx, "update drift_career set car = $2, updated_at = now() where user_id = $1", ct, owner, car);
            return null;
        }, ct);
    }

    /// <summary>
    /// Fits a part to one of the caller's cars, and buys it first when it is not owned for that car yet (at the catalogue's price; a part bought once is fitted
    /// again for nothing). A part that needs another one is refused without it. Whatever the slot held comes off and stays owned. The stock part: <see cref="RemovePartAsync"/>.
    /// </summary>
    public async Task<Error?> FitPartAsync(Guid owner, string car, string slot, string part, CancellationToken ct = default)
    {
        if (part == "stock") return await RemovePartAsync(owner, car, slot, ct);
        if (!catalogue.Parts.TryGetValue(CareerCatalogue.PartKey(slot, part), out var entry)) return PartUnknown();
        if (!catalogue.Cars.ContainsKey(car)) return CarNotOwned();
        return await db.InTransactionAsync<Error?>(async (conn, tx) =>
        {
            var wallet = await LockAsync(conn, tx, owner, ct);
            if (!await OwnsAsync(conn, tx, owner, car, ct)) return CarNotOwned();
            var (fitted, owned) = await PartsAsync(conn, tx, owner, car, ct);
            if (entry.NeedsSlot is not null && !(fitted.TryGetValue(entry.NeedsSlot, out var beside) && entry.NeedsParts.Contains(beside)))
                return Error.Conflict("part_needs", "This part needs another part on the car first.");
            if (!owned.Contains((slot, part)))
            {
                if (wallet.Credits < entry.Price) return Short();
                if (entry.Price > 0) await BookAsync(conn, tx, owner, -entry.Price, 0, ForPart, $"{car}:{slot}/{part}", ct);
                await conn.ExecAsync(tx, "insert into drift_career_part (user_id, car, slot, part) values ($1, $2, $3, $4)", ct, owner, car, slot, part);
            }
            await conn.ExecAsync(tx, "update drift_career_part set fitted = false where user_id = $1 and car = $2 and slot = $3 and fitted and part <> $4", ct, owner, car, slot, part);
            await conn.ExecAsync(tx, "update drift_career_part set fitted = true where user_id = $1 and car = $2 and slot = $3 and part = $4", ct, owner, car, slot, part);
            fitted[slot] = part;
            await TakeOffOrphansAsync(conn, tx, owner, car, fitted, ct);
            return null;
        }, ct);
    }

    /// <summary>Takes the part off a slot: the slot holds its stock part again. The part stays owned, and a part that needed it comes off with it (as in the workshop).</summary>
    public async Task<Error?> RemovePartAsync(Guid owner, string car, string slot, CancellationToken ct = default)
    {
        if (!catalogue.Slots.Contains(slot)) return PartUnknown();
        if (!catalogue.Cars.ContainsKey(car)) return CarNotOwned();
        return await db.InTransactionAsync<Error?>(async (conn, tx) =>
        {
            await LockAsync(conn, tx, owner, ct);
            if (!await OwnsAsync(conn, tx, owner, car, ct)) return CarNotOwned();
            var (fitted, _) = await PartsAsync(conn, tx, owner, car, ct);
            await conn.ExecAsync(tx, "update drift_career_part set fitted = false where user_id = $1 and car = $2 and slot = $3 and fitted", ct, owner, car, slot);
            fitted.Remove(slot);
            await TakeOffOrphansAsync(conn, tx, owner, car, fitted, ct);
            return null;
        }, ct);
    }

    static async Task<(Dictionary<string, string> Fitted, HashSet<(string Slot, string Part)> Owned)> PartsAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid owner, string car, CancellationToken ct)
    {
        var fitted = new Dictionary<string, string>(StringComparer.Ordinal); var owned = new HashSet<(string, string)>();
        await using var cmd = conn.Cmd(tx, "select slot, part, fitted from drift_career_part where user_id = $1 and car = $2", owner, car);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            owned.Add((r.GetString(0), r.GetString(1)));
            if (r.GetBoolean(2)) fitted[r.GetString(0)] = r.GetString(1);
        }
        return (fitted, owned);
    }

    /// <summary>Takes off every fitted part whose needed part is no longer beside it, until none is left (a part taken off can leave another without its partner).</summary>
    async Task TakeOffOrphansAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid owner, string car, Dictionary<string, string> fitted, CancellationToken ct)
    {
        while (fitted.Keys.FirstOrDefault(slot => catalogue.Parts.TryGetValue(CareerCatalogue.PartKey(slot, fitted[slot]), out var p) && p.NeedsSlot is not null && catalogue.Counted(fitted, slot) is null) is { } orphan)
        {
            await conn.ExecAsync(tx, "update drift_career_part set fitted = false where user_id = $1 and car = $2 and slot = $3 and fitted", ct, owner, car, orphan);
            fitted.Remove(orphan);
        }
    }

    /// <summary>
    /// The credits a reason pays by the catalogue's rules, before the day's cap, and the reference its ledger line gets (a task's line carries its day or week,
    /// so the task pays again in the next one). Nothing for a reason, an exercise, a task or a place the catalogue does not pay.
    /// </summary>
    (long Credits, string Line) Rule(string reason, string reference, long amount, string day, string week)
    {
        CatalogueTask? Met(IReadOnlyList<CatalogueTask> tasks) => tasks.FirstOrDefault(t => t.Id == reference && amount >= t.Goal);
        int Place(IReadOnlyList<int> places) => amount >= 1 && amount <= places.Count ? places[(int)amount - 1] : 0;
        long Points(int per1000) => amount <= 0 ? 0 : (long)Math.Min((decimal)amount * per1000 / 1000, int.MaxValue);
        return reason switch
        {
            ByDrift => (Points(catalogue.DriftPer1000), reference),
            ByTandem => (Points(catalogue.TandemPer1000), reference),
            ByRaceBots => (Place(catalogue.RaceBots), reference),
            ByRaceOnline => (Place(catalogue.RaceOnline), reference),
            ByPractice => (catalogue.Practice.GetValueOrDefault(reference), reference),
            ByDaily => (Met(catalogue.Daily)?.Credits ?? 0, reference + ":" + day),
            ByWeekly => (Met(catalogue.Weekly)?.Credits ?? 0, reference + ":" + week),
            _ => (0, reference),
        };
    }

    /// <summary>
    /// What a race the server judged itself pays one of its drivers: the drift points the server counted, and the place. For the code that stores a judged
    /// result (a race the hub followed pose by pose), called beside that store and for the same drivers: never for a guest or a visitor, and never with a
    /// number a page reported (the page's own post of a result, <c>POST sakura/result</c>, earns nothing, whatever the row it meets).
    /// <paramref name="race"/> names the race, the same for all its drivers and never used again (an id made when the race is judged): a race pays a driver once.
    /// </summary>
    public async Task<Earned> EarnRaceAsync(Guid person, string race, int driftPoints, int place, bool online, CancellationToken ct = default)
    {
        var drift = await EarnAsync(person, ByDrift, "race:" + race, driftPoints, ct);
        var placed = await EarnAsync(person, online ? ByRaceOnline : ByRaceBots, "race:" + race, place, ct);
        return new Earned(drift.Credits + placed.Credits, drift.Rewards + placed.Rewards, placed.Balance, placed.Level);
    }

    /// <summary>
    /// The one way credits are earned. The caller names what happened and how much of it (<see cref="ByDrift"/> and the other reasons say what
    /// <paramref name="amount"/> is); the credits come from the catalogue's rules, never from the caller, and a page never calls this: only the server's own code
    /// does, where it stores something it judged itself (<see cref="EarnRaceAsync"/> for a race). One event pays once: the same reason and reference again give nothing. A player's earnings of one day
    /// stop at <see cref="MaxEarnedPerDay"/>. Earned credits bring experience (the catalogue's <c>xp.perCredit</c>), and every level reached pays its reward once.
    /// <paramref name="person"/> is a hub person or a games account, never a guest or a visitor: the first earning makes the wallet.
    /// </summary>
    public async Task<Earned> EarnAsync(Guid person, string reason, string reference, long amount, CancellationToken ct = default)
    {
        if (reference is not { Length: >= 1 and <= 80 }) throw new ArgumentException("A reference of 1 to 80 characters names the event.", nameof(reference));
        return await db.InTransactionAsync(async (conn, tx) =>
        {
            var wallet = await LockAsync(conn, tx, person, ct, StartOpen);
            var level = catalogue.LevelOf(wallet.Xp);
            long today; string day, week;
            await using (var cmd = conn.Cmd(tx,
                """
                select coalesce((select sum(amount) from drift_career_ledger where user_id = $1 and reason = any($2) and at >= date_trunc('day', now(), 'UTC')), 0),
                       to_char(now() at time zone 'UTC', 'YYYY-MM-DD'), to_char(now() at time zone 'UTC', 'IYYY"-W"IW')
                """, person, Earning))
            await using (var r = await cmd.ExecuteReaderAsync(ct))
            {
                await r.ReadAsync(ct);
                (today, day, week) = (r.GetInt64(0), r.GetString(1), r.GetString(2));
            }
            var (credits, line) = Rule(reason, reference, amount, day, week);
            var pay = (int)Math.Min(credits, Math.Max(0, MaxEarnedPerDay - today));
            if (pay <= 0) return new Earned(0, 0, wallet.Credits, level);
            await using (var paid = conn.Cmd(tx, "select exists (select 1 from drift_career_ledger where user_id = $1 and reason = $2 and reference = $3)", person, reason, line))
                if ((bool)(await paid.ExecuteScalarAsync(ct))!) return new Earned(0, 0, wallet.Credits, level);
            var xp = (long)pay * catalogue.XpPerCredit;
            var balance = await BookAsync(conn, tx, person, pay, xp, reason, line, ct);
            var reached = catalogue.LevelOf(wallet.Xp + xp); var rewards = 0;
            foreach (var row in catalogue.Levels.Where(l => l.Level > level && l.Level <= reached && l.Credits > 0))
            {
                // the unique line is the guard here: a level's reward that was paid before (the catalogue's thresholds were raised since) is not paid again
                await using var had = conn.Cmd(tx, "select exists (select 1 from drift_career_ledger where user_id = $1 and reason = $2 and reference = $3)", person, ForLevel, row.Level.ToString());
                if ((bool)(await had.ExecuteScalarAsync(ct))!) continue;
                balance = await BookAsync(conn, tx, person, row.Credits, 0, ForLevel, row.Level.ToString(), ct);
                rewards += row.Credits;
            }
            return new Earned(pay, rewards, balance, reached);
        }, ct);
    }
}
