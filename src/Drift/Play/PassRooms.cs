using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Base.Core;
using Base.Data;
using Base.Web;
using Base.Web.Auth;
using Drift.GameAccounts;
using Npgsql;

namespace Drift.Play;

public sealed record NewRoomRequest(int? Max, int? Hours);
public sealed record JoinRoomRequest(string? Code);

/// <summary>A private lobby as its creator sees it.</summary>
public sealed record PassRoom(Guid Id, string Code, int Max, DateTimeOffset Expires);

/// <summary>What the door of a room tells somebody who has the code: the id the socket carries and the size. Never the owner.</summary>
public sealed record PassRoomDoor(Guid Id, int Max);

/// <summary>
/// The private lobbies of the Sakura pass (docs/PLAN-SAKURA-ONLINE.md section 4), rows of <c>drift_pass_room</c>. A room is live while it is neither ended nor
/// expired; times are the database's (<c>now()</c>), one clock for all. Every statement names the owner (DATA-03) except the two doors of a shared room
/// (<see cref="FindByCodeAsync"/>, <see cref="MaxOfAsync"/>, as <c>GuestService.LinkActiveAsync</c> for a link), which return no owner, and the two counts of live rooms
/// (all of them, and those made from one address). A room that is no longer live is removed when its owner makes the next one, so the table holds the live rooms
/// and each owner's rooms since their last new one, not a history.
/// </summary>
public sealed partial class PassRoomStore(NpgsqlDataSource db)
{
    public const int MaxLivePerOwner = 3, MaxLive = 27, MaxHours = 12, DefaultHours = 4, MinPlayers = 2, MaxPlayers = 16, CodeLength = 6;
    /// <summary>
    /// How many live rooms may have been made from one address, whoever made them: two people behind one address can each have their three. Without it nine accounts
    /// somebody signed up for themselves would hold all <see cref="MaxLive"/>; with it that takes five addresses.
    /// </summary>
    public const int MaxLivePerAddress = 6;
    /// <summary>The door by code for a visitor without an account and a guest of a link (behind the open door of the guard, as the open sockets).</summary>
    public const string OpenJoin = OpenRooms + "/join";
    /// <summary>Where a visitor without an account makes a room of their own (the owner's decision of 2026-12-15).</summary>
    public const string OpenRooms = "/api/open/sakura/rooms";
    /// <summary>Live rooms of visitors: from one address, and in all (fewer than <see cref="MaxLive"/>, so visitors never take the last places from the accounts).</summary>
    public const int MaxVisitorPerAddress = 2, MaxVisitor = 12;
    /// <summary>How long a visitor's room may stand empty before it is removed: long enough for the first socket, a reload and a change of place.</summary>
    public static readonly TimeSpan EmptyFor = TimeSpan.FromSeconds(60);
    /// <summary>32 characters without look-alikes (no 0, 1, I, O): the same set as the check of the column.</summary>
    public const string Alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    const string Live = "ended_at is null and expires_at > now()";

    [GeneratedRegex(@"\A[2-9A-HJ-NP-Z]{6}\z")] private static partial Regex CodePattern();
    public static bool ValidCode(string? code) => code is not null && CodePattern().IsMatch(code);

    /// <summary>A code from the platform's secure generator (C-13: no own cryptography), each character drawn evenly from the 32.</summary>
    public static string NewCode() => RandomNumberGenerator.GetString(Alphabet, CodeLength);

    /// <summary>How many drivers are in a room right now: the pass's hub answers (<c>PassEndpoint.MapPass</c> sets this; 0 without it). The socket's own door is the real gate of a full room.</summary>
    public Func<Guid, int> Present { get; set; } = _ => 0;

    // Which rooms were made from which address (the key the limits count under: IPv4 itself, IPv6 the /64). Kept in memory only, so no address is ever written to the
    // database: after a restart the count per address starts again (the limits per person and in all are the database's and hold). Whether a room still lives is
    // always asked from the database; the time (longer than any room lives) is only here to forget entries of addresses that never come back.
    readonly Dictionary<string, List<(Guid Id, DateTimeOffset Forget)>> madeFrom = [];

    // The live rooms of visitors: nobody owns them, so the row carries an owner id made for it alone, which belongs to no person and is never told. Which rows these are
    // is known here only: after a restart every socket is gone, and the sweep of the start (Owners.SweepAsync) removes rooms whose owner is nobody.
    sealed class VisitorRoom(string address) { public string Address => address; public DateTimeOffset Seen = DateTimeOffset.UtcNow; }
    readonly System.Collections.Concurrent.ConcurrentDictionary<Guid, VisitorRoom> visitors = new();

    /// <summary>A room for somebody without an account: the size and the hours are the usual ones, the limits are <see cref="MaxVisitorPerAddress"/> and <see cref="MaxVisitor"/> on top of those for everybody.</summary>
    public Task<Result<PassRoom>> CreateVisitorAsync(string address, CancellationToken ct = default) => CreateAsync(Guid.NewGuid(), MaxPlayers, DefaultHours, ct, address, visitor: true);

    /// <summary>Removes the visitors' rooms nobody has been in for <see cref="EmptyFor"/>, and forgets those that ran out. Called every few seconds (<c>PassEndpoint.MapPass</c>); <paramref name="now"/> is for tests.</summary>
    public async Task SweepEmptyAsync(CancellationToken ct = default, DateTimeOffset? now = null)
    {
        var at = now ?? DateTimeOffset.UtcNow;
        foreach (var (id, room) in visitors)
        {
            if (Present(id) > 0) { room.Seen = at; continue; }
            if (at - room.Seen < EmptyFor) continue;
            await db.ExecAsync("delete from drift_pass_room where id = $1", ct, id);
            visitors.TryRemove(id, out _);
        }
    }

    List<Guid> MadeFrom(string address)
    {
        lock (madeFrom) return madeFrom.TryGetValue(address, out var list) ? [.. list.Select(e => e.Id)] : [];
    }

    void Remember(string address, Guid id, List<Guid> stillLive)
    {
        lock (madeFrom)
        {
            var now = DateTimeOffset.UtcNow;
            if (madeFrom.Count > 2000) foreach (var key in madeFrom.Keys.ToList()) { madeFrom[key].RemoveAll(e => e.Forget < now); if (madeFrom[key].Count == 0) madeFrom.Remove(key); }
            if (!madeFrom.TryGetValue(address, out var list)) madeFrom[address] = list = [];
            list.RemoveAll(e => !stillLive.Contains(e.Id));   // what the database no longer calls live is forgotten
            list.Add((id, now.AddHours(MaxHours + 1)));
        }
    }

    /// <summary>
    /// Makes a room. Counting and inserting happen under one lock in one transaction, so parallel requests cannot get past the limits
    /// (3 live rooms per person, 27 in all, and <see cref="MaxLivePerAddress"/> made from one <paramref name="address"/> when the caller gives one).
    /// The owner's rooms that are no longer live (ended or expired) are deleted in the same transaction: making and ending rooms over and over leaves no rows behind.
    /// A code that a room which has not ended already has is drawn again.
    /// </summary>
    public async Task<Result<PassRoom>> CreateAsync(Guid owner, int max, int hours, CancellationToken ct = default, string? address = null, bool visitor = false)
    {
        if (max is < MinPlayers or > MaxPlayers || hours is < 1 or > MaxHours) return Error.Invalid("invalid", "Players or hours are out of range.");
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                return await db.InTransactionAsync<Result<PassRoom>>(async (conn, tx) =>
                {
                    await conn.ExecAsync(tx, "select pg_advisory_xact_lock(hashtext('drift_pass_room'))", ct);
                    await using (var dead = conn.Cmd(tx, $"delete from drift_pass_room where owner_id = $1 and not ({Live})", owner))
                        await dead.ExecuteNonQueryAsync(ct);
                    await using (var own = conn.Cmd(tx, $"select count(*) from drift_pass_room where owner_id = $1 and {Live}", owner))
                        if ((long)(await own.ExecuteScalarAsync(ct))! >= MaxLivePerOwner) return Limit();
                    await using (var all = conn.Cmd(tx, $"select count(*) from drift_pass_room where {Live}"))   // a number only, nobody's rows
                        if ((long)(await all.ExecuteScalarAsync(ct))! >= MaxLive) return Limit();
                    // the rooms made from this address that still live: asked by the ids kept here, a list of ids only (nobody's rows are returned). Every create holds
                    // the lock above, and the new room is remembered before the lock is given back, so two accounts at one address cannot both take the last place.
                    var here = new List<Guid>();
                    if (address is not null)
                    {
                        await using var from = conn.Cmd(tx, $"select id from drift_pass_room where id = any($1) and {Live}", (object)MadeFrom(address).ToArray());
                        await using (var r = await from.ExecuteReaderAsync(ct)) while (await r.ReadAsync(ct)) here.Add(r.GetGuid(0));
                        if (here.Count >= MaxLivePerAddress) return Limit();
                    }
                    if (visitor)   // under the same lock, so requests at once cannot pass the limits either
                    {
                        var live = new HashSet<Guid>();
                        await using var open = conn.Cmd(tx, $"select id from drift_pass_room where id = any($1) and {Live}", (object)visitors.Keys.ToArray());
                        await using (var r = await open.ExecuteReaderAsync(ct)) while (await r.ReadAsync(ct)) live.Add(r.GetGuid(0));
                        if (live.Count >= MaxVisitor || visitors.Count(v => v.Value.Address == address && live.Contains(v.Key)) >= MaxVisitorPerAddress) return Limit();
                    }
                    var id = Ids.New(); var code = NewCode();
                    await using var ins = conn.Cmd(tx,
                        "insert into drift_pass_room (id, owner_id, code, max_players, expires_at) values ($2, $1, $3, $4, now() + make_interval(hours => $5)) returning expires_at",
                        owner, id, code, (short)max, hours);
                    var room = new PassRoom(id, code, max, (DateTimeOffset)(DateTime)(await ins.ExecuteScalarAsync(ct))!);
                    if (address is not null) Remember(address, id, here);   // (a transaction that fails after this leaves an id the database never calls live)
                    if (visitor) visitors[id] = new VisitorRoom(address!);
                    return room;
                }, ct);
            }
            catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.UniqueViolation && attempt < 4) { }   // the code is taken (one in 32^6 per live room): draw again
        }
    }

    static Error Limit() => Error.Conflict("room_limit", "There are already as many private lobbies as allowed.");

    /// <summary>The caller's live rooms, the newest first.</summary>
    public Task<List<PassRoom>> ListAsync(Guid owner, CancellationToken ct = default) =>
        db.QueryAsync($"select id, code, max_players, expires_at from drift_pass_room where owner_id = $1 and {Live} order by created_at desc",
            r => new PassRoom(r.GetGuid(0), r.GetString(1), r.GetInt16(2), r.Time(3)), ct, owner);

    /// <summary>Ends the caller's room. False for a room that is not theirs, not live or not there at all: the caller says the same to all three.</summary>
    public async Task<bool> EndAsync(Guid owner, Guid id, CancellationToken ct = default) =>
        await db.ExecAsync($"update drift_pass_room set ended_at = now() where id = $2 and owner_id = $1 and {Live}", ct, owner, id) == 1;

    /// <summary>The door by code. Null for unknown, ended and expired alike.</summary>
    public Task<PassRoomDoor?> FindByCodeAsync(string code, CancellationToken ct = default) =>
        db.FirstAsync($"select id, max_players from drift_pass_room where code = $1 and {Live}", r => new PassRoomDoor(r.GetGuid(0), r.GetInt16(1)), ct, code);

    /// <summary>Is the room live, and how many may be in it? For the socket (<c>PassEndpoint</c>): before the upgrade and at every check after it. Null when it is not live.</summary>
    public async Task<int?> MaxOfAsync(Guid id, CancellationToken ct = default) =>
        (await db.QueryAsync($"select max_players from drift_pass_room where id = $1 and {Live}", r => (int)r.GetInt16(0), ct, id)) is [var max] ? max : null;
}

/// <summary>
/// Private lobbies of the Sakura pass, for a hub person (<c>/api</c>, the base's guard: SEC-03, SEC-04) and a games account (<c>/api/games</c>, its door, which asks
/// for the same header and origin). The owner comes from the session, never from the request; input goes through a <see cref="Validator"/>. Guests of a link and
/// visitors without an account have the door by code (<see cref="PassRoomStore.OpenJoin"/>) and may make a room that lives while somebody is in it
/// (<see cref="PassRoomStore.OpenRooms"/>), both counted per address; they have no list and no delete, as nobody is known there.
/// Failures are stable codes with a German and an English text (I18N-02): <c>room_unknown</c>, <c>room_full</c>, <c>room_limit</c>.
/// </summary>
internal static class PassRoomEndpoints
{
    /// <summary>Tries a minute per person and per address: creating rooms, and guessing codes.</summary>
    const int CreatesPerMinute = 10, JoinsPerMinute = 10;

    /// <summary>One answer for a code or an id that leads nowhere: unknown, ended, expired and somebody else's look the same.</summary>
    static Error Unknown() => Error.NotFound("room_unknown", "This private lobby does not exist (any more).");

    public static void MapPassRooms(this IEndpointRouteBuilder app)
    {
        foreach (var prefix in new[] { "/api", GameAccountEndpoints.Prefix })
        {
            app.MapPost(prefix + "/sakura/rooms", async (NewRoomRequest body, HttpContext ctx, PassRoomStore rooms, RateLimit limit) =>
            {
                var me = ctx.Owner();
                if (!limit.Allow("room-new", me.ToString("N"), CreatesPerMinute, out var wait)) return Error.TooMany(wait).ToHttp();
                var v = new Validator();
                var max = v.Int("max", body.Max ?? PassRoomStore.MaxPlayers, PassRoomStore.MinPlayers, PassRoomStore.MaxPlayers);
                var hours = v.Int("hours", body.Hours ?? PassRoomStore.DefaultHours, 1, PassRoomStore.MaxHours);
                if (v.Error is { } error) return error.ToHttp();
                return (await rooms.CreateAsync(me, max, hours, ctx.RequestAborted, ctx.ClientIp())).ToHttp(r => Results.Ok(new { id = r.Id, code = r.Code, max = r.Max, expires = r.Expires }));
            });

            app.MapGet(prefix + "/sakura/rooms", async (HttpContext ctx, PassRoomStore rooms) => Results.Ok(new
            {
                rooms = (await rooms.ListAsync(ctx.Owner(), ctx.RequestAborted)).Select(r => new { id = r.Id, code = r.Code, max = r.Max, expires = r.Expires, n = rooms.Present(r.Id) }),
                limits = new { rooms = PassRoomStore.MaxLivePerOwner, maxHours = PassRoomStore.MaxHours, minPlayers = PassRoomStore.MinPlayers, maxPlayers = PassRoomStore.MaxPlayers },
            }));

            app.MapDelete(prefix + "/sakura/rooms/{id:guid}", async (Guid id, HttpContext ctx, PassRoomStore rooms) =>
                await rooms.EndAsync(ctx.Owner(), id, ctx.RequestAborted) ? Results.NoContent() : Unknown().ToHttp());

            app.MapPost(prefix + "/sakura/rooms/join", (JoinRoomRequest body, HttpContext ctx, PassRoomStore rooms, RateLimit limit) => Door(body, ctx, rooms, limit, ctx.Owner()));
        }
        // The same door for somebody without an account (a visitor, a guest of a link): whoever has the code may come in (the owner's decision of 2026-12-14).
        // Nobody is known here, so the tries are counted per address alone, under the same key and number as above.
        app.MapPost(PassRoomStore.OpenRooms, async (HttpContext ctx, PassRoomStore rooms, RateLimit limit) =>
        {
            // the open door asks nobody who they are, but a room is made here: only the game's own page may ask, else any page in the visitor's browser could use up their rooms
            if (!GameAccountEndpoints.OwnPage(ctx.Request)) return Results.StatusCode(403);
            if (!limit.Allow("room-new-ip", ctx.ClientIp(), CreatesPerMinute, out var wait)) return Error.TooMany(wait).ToHttp();
            return (await rooms.CreateVisitorAsync(ctx.ClientIp(), ctx.RequestAborted)).ToHttp(r => Results.Ok(new { id = r.Id, code = r.Code, max = r.Max, expires = r.Expires }));
        });
        app.MapPost(PassRoomStore.OpenJoin, (JoinRoomRequest body, HttpContext ctx, PassRoomStore rooms, RateLimit limit) => Door(body, ctx, rooms, limit, null));
    }

    static async Task<IResult> Door(JoinRoomRequest body, HttpContext ctx, PassRoomStore rooms, RateLimit limit, Guid? owner)
    {
        // both are counted for every try, before anything is looked at: a wrong, a malformed and a right code cost the same
        var wait = 0;
        var person = owner is not { } me || limit.Allow("room-join", me.ToString("N"), JoinsPerMinute, out wait);
        var address = limit.Allow("room-join-ip", ctx.ClientIp(), JoinsPerMinute, out var waitIp);
        if (!person || !address) return Error.TooMany(Math.Max(wait, waitIp)).ToHttp();
        var v = new Validator();
        var code = v.Text("code", body.Code, PassRoomStore.CodeLength, PassRoomStore.CodeLength).ToUpperInvariant();
        if (v.Ok && !PassRoomStore.ValidCode(code)) v.Fail("code", Validator.NotValid);
        if (v.Error is { } error) return error.ToHttp();
        if (await rooms.FindByCodeAsync(code, ctx.RequestAborted) is not { } room) return Unknown().ToHttp();
        var n = rooms.Present(room.Id);
        if (n >= room.Max) return Error.Conflict("room_full", "This private lobby is full.").ToHttp();
        return Results.Ok(new { id = room.Id, max = room.Max, n });
    }
}
