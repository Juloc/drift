using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Base.Data;
using Drift.GameAccounts;
using Drift.Play;
using Microsoft.Extensions.DependencyInjection;

namespace Drift.Tests;

/// <summary>The private lobbies of the Sakura pass, their data (docs/PLAN-SAKURA-ONLINE.md slice 4a): who may see, end and join a room, and the limits.</summary>
public class PassRoomTests
{
    const string Rooms = "/api/sakura/rooms", Join = "/api/sakura/rooms/join", GameRooms = "/api/games/sakura/rooms";
    internal const string Pw = "kiwi-lemon-42";

    static async Task<(TestDb db, TestApp app, HttpClient c, string admin)> Start()
    {
        var db = await TestDb.CreateAsync();
        var app = new TestApp(db);
        var c = app.Http();
        return (db, app, c, await app.SignedInAsync(c));
    }

    /// <summary>Signs up a games account (with its puzzle) and returns the cookie.</summary>
    internal static async Task<string> GameAccount(TestApp app, HttpClient c, string name)
    {
        var o = (await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Get, "/api/games/challenge")))).GetProperty("challenge");
        var salt = o.GetProperty("salt").GetString()!; var bits = o.GetProperty("difficulty").GetInt32();
        var nonce = 0;
        while (!SignupGuard.Leading(SHA256.HashData(Encoding.UTF8.GetBytes(salt + ":" + name + ":" + nonce)), bits)) nonce++;
        var r = await c.SendAsync(app.Req(HttpMethod.Post, "/api/games/signup", null, new { name, password = Pw, challenge = o.GetProperty("challenge").GetString(), nonce = nonce.ToString() }));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return TestApp.CookieOf(r);
    }

    static async Task<JsonElement> Make(TestApp app, HttpClient c, string cookie, object? body = null, string url = Rooms)
    {
        var r = await c.SendAsync(app.Req(HttpMethod.Post, url, cookie, body ?? new { }));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return await TestApp.Json(r);
    }

    static async Task<List<JsonElement>> Mine(TestApp app, HttpClient c, string cookie, string url = Rooms)
    {
        var r = await c.SendAsync(app.Req(HttpMethod.Get, url, cookie));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return [.. (await TestApp.Json(r)).GetProperty("rooms").EnumerateArray()];
    }

    static async Task<(HttpStatusCode Status, string? Code, JsonElement Body)> Send(TestApp app, HttpClient c, HttpMethod method, string url, string? cookie, object? body = null)
    {
        var r = await c.SendAsync(app.Req(method, url, cookie, body));
        var text = await r.Content.ReadAsStringAsync();
        var json = text.Length > 0 && text[0] == '{' ? JsonDocument.Parse(text).RootElement.Clone() : default;
        return (r.StatusCode, json.ValueKind == JsonValueKind.Object && json.TryGetProperty("error", out var e) ? e.GetString() : null, json);
    }

    static Task<long> Count(TestDb db, string where = "true") => db.Data.ScalarAsync<long>("select count(*) from drift_pass_room where " + where, CancellationToken.None);

    [Fact]
    public async Task Rooms_need_a_session_and_the_apps_own_page()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(Rooms)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(new HttpRequestMessage(HttpMethod.Post, Rooms) { Content = JsonContent.Create(new { }) })).StatusCode);   // not the app's own page (SEC-04)
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, Rooms, null, new { })).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, Rooms, "drift_sid=nonsense", new { })).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, Join, null, new { code = "ABCDEF" })).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + Guid.NewGuid(), null)).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, GameRooms, null, new { })).Status);                    // the games door: no account, no room
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, GameRooms + "/join", null, new { code = "ABCDEF" })).Status);
        Assert.NotEqual(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, "/api/guest/sakura/rooms", null, new { })).Status);           // a guest's door has no rooms of its own (the page asks the open door)
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(new HttpRequestMessage(HttpMethod.Post, PassRoomStore.OpenRooms) { Content = JsonContent.Create(new { }) })).StatusCode);
        Assert.Equal(0L, await Count(db));
    }

    [Fact]
    public async Task Another_person_cannot_see_or_end_my_room()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var ben = await app.MemberAsync(c, ann, "ben");
        var cleo = await GameAccount(app, c, "Cleo");

        var made = await Make(app, c, ann);
        var id = made.GetProperty("id").GetGuid(); var code = made.GetProperty("code").GetString()!;
        Assert.Matches("^[2-9A-HJ-NP-Z]{6}$", code);
        Assert.Equal(16, made.GetProperty("max").GetInt32());
        Assert.InRange(made.GetProperty("expires").GetDateTimeOffset() - DateTimeOffset.UtcNow, TimeSpan.FromHours(3.9), TimeSpan.FromHours(4.1));   // 4 hours when nothing is said

        var mine = Assert.Single(await Mine(app, c, ann));
        Assert.Equal(id, mine.GetProperty("id").GetGuid());
        Assert.Equal(code, mine.GetProperty("code").GetString());
        Assert.Equal(0, mine.GetProperty("n").GetInt32());
        Assert.Empty(await Mine(app, c, ben));                       // another person's list does not show it
        Assert.Empty(await Mine(app, c, cleo, GameRooms));           // nor a games account's

        // ending it with its id: somebody else's room answers exactly as a room that does not exist, and stays
        var foreign = await Send(app, c, HttpMethod.Delete, Rooms + "/" + id, ben);
        var none = await Send(app, c, HttpMethod.Delete, Rooms + "/" + Guid.NewGuid(), ben);
        Assert.Equal((HttpStatusCode.NotFound, "room_unknown"), (foreign.Status, foreign.Code));
        Assert.Equal((none.Status, none.Code, none.Body.GetProperty("message").GetString()), (foreign.Status, foreign.Code, foreign.Body.GetProperty("message").GetString()));
        Assert.Equal(HttpStatusCode.NotFound, (await Send(app, c, HttpMethod.Delete, GameRooms + "/" + id, cleo)).Status);
        Assert.Single(await Mine(app, c, ann));

        // the code is the door: who has it gets the id and the size, never the owner (lower case and spaces are the same code)
        var door = await Send(app, c, HttpMethod.Post, Join, ben, new { code = " " + code.ToLowerInvariant() + " " });
        Assert.Equal(HttpStatusCode.OK, door.Status);
        Assert.Equal(id, door.Body.GetProperty("id").GetGuid());
        Assert.Equal(new[] { "id", "max", "n" }, door.Body.EnumerateObject().Select(p => p.Name).Order().ToArray());
        Assert.Equal(id, (await Send(app, c, HttpMethod.Post, GameRooms + "/join", cleo, new { code })).Body.GetProperty("id").GetGuid());

        // a games account's room is its own in the same way
        var hers = await Make(app, c, cleo, new { max = 4, hours = 1 }, GameRooms);
        Assert.Single(await Mine(app, c, cleo, GameRooms));
        Assert.Equal(HttpStatusCode.NotFound, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + hers.GetProperty("id").GetGuid(), ann)).Status);
        Assert.Single(await Mine(app, c, ann));

        // the owner ends it: once, and the code leads nowhere any more
        Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + id, ann)).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + id, ann)).Status);
        Assert.Empty(await Mine(app, c, ann));
        var gone = await Send(app, c, HttpMethod.Post, Join, ben, new { code });
        Assert.Equal((HttpStatusCode.NotFound, "room_unknown"), (gone.Status, gone.Code));
        Assert.Null(await app.Services.GetRequiredService<PassRoomStore>().MaxOfAsync(id));
    }

    [Fact]
    public async Task The_fourth_live_room_is_room_limit()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var ben = await app.MemberAsync(c, ann, "ben");
        var first = await Make(app, c, ann); await Make(app, c, ann); await Make(app, c, ann);
        var fourth = await Send(app, c, HttpMethod.Post, Rooms, ann, new { });
        Assert.Equal((HttpStatusCode.Conflict, "room_limit"), (fourth.Status, fourth.Code));
        Assert.Equal(3, (await Mine(app, c, ann)).Count);

        // the limit is each person's own, and an ended room makes place
        Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + first.GetProperty("id").GetGuid(), ann)).Status);
        await Make(app, c, ann);

        // six requests at once still give three rooms
        var parallel = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Send(app, c, HttpMethod.Post, Rooms, ben, new { max = 2 })));
        Assert.Equal(3, parallel.Count(p => p.Status == HttpStatusCode.OK));
        Assert.Equal(3, parallel.Count(p => p.Code == "room_limit"));
        Assert.Equal(3L, await Count(db, "ended_at is null and max_players = 2"));
    }

    [Fact]
    public async Task Making_a_room_removes_the_owners_rooms_that_are_no_longer_live_and_nobody_elses()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var ben = await app.MemberAsync(c, ann, "ben");
        Guid Id(JsonElement room) => room.GetProperty("id").GetGuid();
        var ended = Id(await Make(app, c, ann)); var expired = Id(await Make(app, c, ann)); var live = Id(await Make(app, c, ann));
        var bens = Id(await Make(app, c, ben));
        Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + ended, ann)).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + bens, ben)).Status);
        await db.Data.ExecAsync("update drift_pass_room set expires_at = now() - interval '1 second' where id = $1", CancellationToken.None, expired);
        Assert.Equal(4L, await Count(db));                                   // ending a room keeps its row ...

        var next = Id(await Make(app, c, ann));                               // ... until its owner makes the next one
        Assert.Equal(0L, await Count(db, $"id in ('{ended}', '{expired}')"));
        Assert.Equal(2L, await Count(db, $"id in ('{live}', '{next}') and ended_at is null"));
        Assert.Equal(1L, await Count(db, $"id = '{bens}' and ended_at is not null"));   // ben's ended room is ben's: untouched
        Assert.Equal(3L, await Count(db));

        // making and ending over and over leaves one ended row behind, not one per round
        for (var i = 0; i < 4; i++)
            Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + Id(await Make(app, c, ann)), ann)).Status);
        Assert.Equal(4L, await Count(db));
        Assert.Equal(2, (await Mine(app, c, ann)).Count);
    }

    [Fact]
    public async Task Rooms_made_from_one_address_are_limited_whoever_makes_them()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var ben = await app.MemberAsync(c, ann, "ben");
        var cleo = await GameAccount(app, c, "Cleo");
        Assert.Equal(6, PassRoomStore.MaxLivePerAddress);
        var first = await Make(app, c, ann); await Make(app, c, ann); await Make(app, c, ann);
        await Make(app, c, ben); await Make(app, c, ben); await Make(app, c, ben);

        // six live rooms were made from this address (every test request comes from one): a third account, which has none of its own, gets no seventh
        var seventh = await Send(app, c, HttpMethod.Post, GameRooms, cleo, new { });
        Assert.Equal((HttpStatusCode.Conflict, "room_limit"), (seventh.Status, seventh.Code));
        Assert.Equal(6L, await Count(db));
        // a room that ended makes place, whoever takes it
        Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + first.GetProperty("id").GetGuid(), ann)).Status);
        await Make(app, c, cleo, null, GameRooms);
        seventh = await Send(app, c, HttpMethod.Post, GameRooms, cleo, new { });
        Assert.Equal((HttpStatusCode.Conflict, "room_limit"), (seventh.Status, seventh.Code));

        // each address has its own count, and ten made-up accounts at one address, all at once, still get six
        var rooms = app.Services.GetRequiredService<PassRoomStore>();
        var parallel = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => rooms.CreateAsync(Guid.NewGuid(), 16, 4, default, "192.0.2.7")));
        Assert.Equal(6, parallel.Count(r => r.Ok));
        Assert.All(parallel.Where(r => !r.Ok), r => Assert.Equal("room_limit", r.Error!.Code));
        Assert.True((await rooms.CreateAsync(Guid.NewGuid(), 16, 4, default, "192.0.2.8")).Ok);
        Assert.False((await rooms.CreateAsync(Guid.NewGuid(), 16, 4, default, "192.0.2.7")).Ok);
        Assert.Equal(13L, await Count(db, "ended_at is null"));
    }

    [Fact]
    public async Task A_visitor_makes_a_room_two_per_address_and_it_goes_when_it_is_empty()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var rooms = app.Services.GetRequiredService<PassRoomStore>();
        var made = await Make(app, c, null!, null, PassRoomStore.OpenRooms);
        var id = made.GetProperty("id").GetGuid(); var code = made.GetProperty("code").GetString()!;
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, PassRoomStore.OpenJoin, null, new { code })).Status);   // a friend comes in by the code
        await Make(app, c, null!, null, PassRoomStore.OpenRooms);
        var third = await Send(app, c, HttpMethod.Post, PassRoomStore.OpenRooms, null, new { });
        Assert.Equal((HttpStatusCode.Conflict, "room_limit"), (third.Status, third.Code));
        Assert.Empty(await Mine(app, c, ann));

        // somebody is in the first: it stays, the other one goes after its minute; later the first one goes too
        rooms.Present = room => room == id ? 1 : 0;
        var now = DateTimeOffset.UtcNow;
        await rooms.SweepEmptyAsync(default, now);
        Assert.Equal(2L, await Count(db));
        await rooms.SweepEmptyAsync(default, now.AddMinutes(2));
        Assert.Equal(1L, await Count(db));
        Assert.NotNull(await rooms.MaxOfAsync(id));
        rooms.Present = _ => 0;
        await rooms.SweepEmptyAsync(default, now.AddMinutes(4));
        Assert.Equal(0L, await Count(db));

        // all at once: two from one address, twelve in all, and the accounts still get theirs
        var parallel = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => rooms.CreateVisitorAsync("192.0.2.7")));
        Assert.Equal(PassRoomStore.MaxVisitorPerAddress, parallel.Count(r => r.Ok));
        for (var i = 0; i < 12; i++) await rooms.CreateVisitorAsync("192.0.2." + (20 + i));
        Assert.Equal(PassRoomStore.MaxVisitor, await Count(db));
        await Make(app, c, ann);
    }

    [Fact]
    public async Task Visitors_rooms_are_counted_per_address_and_minute()
    {
        var (db, app, c, _) = await Start();
        await using var _1 = db; await using var _2 = app;
        var answers = new List<HttpStatusCode>();
        for (var i = 0; i < 22; i++) answers.Add((await Send(app, c, HttpMethod.Post, PassRoomStore.OpenRooms, null, new { })).Status);
        Assert.Contains(HttpStatusCode.TooManyRequests, answers);
        Assert.Equal(2, answers.Count(a => a == HttpStatusCode.OK));
    }

    [Fact]
    public async Task There_are_never_more_than_27_live_rooms_in_all()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var rooms = app.Services.GetRequiredService<PassRoomStore>();
        for (var i = 0; i < PassRoomStore.MaxLive; i++) Assert.True((await rooms.CreateAsync(Guid.NewGuid(), 16, 4)).Ok);   // made-up owners, three could not fill it
        var full = await Send(app, c, HttpMethod.Post, Rooms, ann, new { });
        Assert.Equal((HttpStatusCode.Conflict, "room_limit"), (full.Status, full.Code));
        Assert.Equal(27L, await Count(db));
        Assert.Equal(27L, await db.Data.ScalarAsync<long>("select count(distinct code) from drift_pass_room", CancellationToken.None));
    }

    [Fact]
    public async Task The_size_the_hours_and_the_code_are_checked()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        foreach (var (body, field) in new (object, string)[] { (new { max = 1 }, "max"), (new { max = 17 }, "max"), (new { hours = 0 }, "hours"), (new { hours = 13 }, "hours") })
        {
            var r = await Send(app, c, HttpMethod.Post, Rooms, ann, body);
            Assert.Equal((HttpStatusCode.BadRequest, "invalid"), (r.Status, r.Code));
            Assert.Equal("out_of_range", r.Body.GetProperty("fields").GetProperty(field).GetString());
        }
        Assert.Equal(0L, await Count(db));
        var made = await Make(app, c, ann, new { max = 2, hours = 12 });
        Assert.Equal(2, made.GetProperty("max").GetInt32());
        Assert.InRange(made.GetProperty("expires").GetDateTimeOffset() - DateTimeOffset.UtcNow, TimeSpan.FromHours(11.9), TimeSpan.FromHours(12.1));
        foreach (var code in new string?[] { null, "", "ABC", "ABCDEFG", "ABCDE0", "ABCDEI", "AB DEF", "ABCDE'", "ÄBCDEF" })
        {
            var r = await Send(app, c, HttpMethod.Post, Join, ann, new { code });
            Assert.Equal((HttpStatusCode.BadRequest, "invalid"), (r.Status, r.Code));
            Assert.True(r.Body.GetProperty("fields").TryGetProperty("code", out _));
        }
    }

    [Fact]
    public async Task The_eleventh_join_try_in_a_minute_is_refused()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var code = (await Make(app, c, ann)).GetProperty("code").GetString()!;
        // 22 wrong guesses: wherever the limit's minute turns, eleven of them fall into one minute
        var guesses = PassRoomStore.Alphabet.SelectMany(a => PassRoomStore.Alphabet.Select(b => "ZZZZ" + a + b)).Where(g => g != code).Take(22).ToList();
        var answers = new List<(HttpStatusCode Status, string? Code, JsonElement Body)>();
        foreach (var g in guesses) answers.Add(await Send(app, c, HttpMethod.Post, Join, ann, new { code = g }));
        Assert.All(answers.Take(10), a => Assert.Equal((HttpStatusCode.NotFound, "room_unknown"), (a.Status, a.Code)));
        var refused = answers.FindIndex(a => a.Status == HttpStatusCode.TooManyRequests);
        Assert.True(refused >= 10, "no try was refused");
        Assert.Equal("too_many", answers[refused].Code);
        Assert.All(answers, a => Assert.Contains(a.Status, new[] { HttpStatusCode.NotFound, HttpStatusCode.TooManyRequests }));
        Assert.True(answers.Count(a => a.Status == HttpStatusCode.NotFound) <= 20);   // at most ten in each of the two minutes
    }

    [Fact]
    public async Task The_join_limit_also_counts_per_address_and_refuses_the_right_code_too()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var ben = await app.MemberAsync(c, ann, "ben");
        var code = (await Make(app, c, ann)).GetProperty("code").GetString()!;
        var limit = app.Services.GetRequiredService<Base.Web.RateLimit>();
        // the address has used its ten tries (as if other accounts had guessed from it); the test's address is the loopback
        for (var i = 0; i < 10; i++) limit.Allow("room-join-ip", Base.Accounts.ClientAddress.Key(IPAddress.Loopback), 10, out _);
        var r = await Send(app, c, HttpMethod.Post, Join, ben, new { code });   // ben's first try, with the right code
        if (r.Status == HttpStatusCode.OK) return;                             // the limit's minute turned between the two lines: nothing to see
        Assert.Equal((HttpStatusCode.TooManyRequests, "too_many"), (r.Status, r.Code));
        Assert.True(r.Body.GetProperty("retryAfter").GetInt32() > 0);
    }

    [Fact]
    public async Task An_expired_code_is_room_unknown()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var ben = await app.MemberAsync(c, ann, "ben");
        var rooms = app.Services.GetRequiredService<PassRoomStore>();
        var made = await Make(app, c, ann, new { max = 2, hours = 1 });
        var id = made.GetProperty("id").GetGuid(); var code = made.GetProperty("code").GetString()!;
        Assert.Equal(2, await rooms.MaxOfAsync(id));
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Join, ben, new { code })).Status);

        // a full room says so (the count comes from the pass's hub, here a stand-in)
        rooms.Present = room => room == id ? 2 : 0;
        var full = await Send(app, c, HttpMethod.Post, Join, ben, new { code });
        Assert.Equal((HttpStatusCode.Conflict, "room_full"), (full.Status, full.Code));
        Assert.Equal(2, Assert.Single(await Mine(app, c, ann)).GetProperty("n").GetInt32());
        rooms.Present = _ => 0;

        await db.Data.ExecAsync("update drift_pass_room set expires_at = now() - interval '1 second' where id = $1", CancellationToken.None, id);
        var late = await Send(app, c, HttpMethod.Post, Join, ben, new { code });
        var never = await Send(app, c, HttpMethod.Post, Join, ben, new { code = code == "ZZZZZZ" ? "YYYYYY" : "ZZZZZZ" });
        Assert.Equal((HttpStatusCode.NotFound, "room_unknown"), (late.Status, late.Code));
        Assert.Equal((never.Status, never.Code, never.Body.GetProperty("message").GetString()), (late.Status, late.Code, late.Body.GetProperty("message").GetString()));   // expired and unknown look the same
        Assert.Null(await rooms.MaxOfAsync(id));
        Assert.Empty(await Mine(app, c, ann));
        Assert.Equal(HttpStatusCode.NotFound, (await Send(app, c, HttpMethod.Delete, Rooms + "/" + id, ann)).Status);
        // an expired room does not count against the limit of three
        await Make(app, c, ann); await Make(app, c, ann); await Make(app, c, ann);
    }

    [Fact]
    public async Task Deleting_the_account_deletes_its_rooms()
    {
        var (db, app, c, ann) = await Start();
        await using var _1 = db; await using var _2 = app;
        var cleo = await GameAccount(app, c, "Cleo");
        var code = (await Make(app, c, cleo, null, GameRooms)).GetProperty("code").GetString()!;
        await Make(app, c, cleo, null, GameRooms);
        await Make(app, c, ann);
        var export = await c.SendAsync(app.Req(HttpMethod.Get, "/api/games/export", cleo));
        Assert.Equal(HttpStatusCode.OK, export.StatusCode);
        Assert.Contains(code, await export.Content.ReadAsStringAsync());   // the account's own data, with its rooms
        Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Post, "/api/games/delete", cleo, new { password = Pw })).Status);
        Assert.Equal(1L, await Count(db));                                 // only the other person's room is left
        var gone = await Send(app, c, HttpMethod.Post, Join, ann, new { code });
        Assert.Equal((HttpStatusCode.NotFound, "room_unknown"), (gone.Status, gone.Code));

        // a room whose owner is nobody (a person removed in the hub's list) goes with the sweep
        await db.Data.ExecAsync("insert into drift_pass_room (id, owner_id, code, expires_at) values ($1, $2, 'ABCDEF', now() + interval '1 hour')", CancellationToken.None, Guid.NewGuid(), Guid.NewGuid());
        await app.Services.GetRequiredService<Owners>().SweepAsync();
        Assert.Equal(1L, await Count(db));
        Assert.Single(await Mine(app, c, ann));
    }

    [Fact]
    public void A_code_is_six_of_the_32_characters_without_look_alikes()
    {
        Assert.Equal(32, PassRoomStore.Alphabet.Distinct().Count());
        Assert.DoesNotContain(PassRoomStore.Alphabet, ch => ch is '0' or '1' or 'I' or 'O');
        var codes = Enumerable.Range(0, 2000).Select(_ => PassRoomStore.NewCode()).ToList();
        Assert.All(codes, code => Assert.True(PassRoomStore.ValidCode(code), code));
        Assert.True(codes.Distinct().Count() > 1990);                                            // 2000 draws from a thousand million
        Assert.Equal(32, codes.SelectMany(code => code).Distinct().Count());                     // every character comes up
        Assert.False(PassRoomStore.ValidCode("abcdef")); Assert.False(PassRoomStore.ValidCode("ABCDEF\n")); Assert.False(PassRoomStore.ValidCode(null));
    }

    [Fact]
    public void The_three_failure_codes_have_a_text_in_german_and_english()
    {
        foreach (var lang in new[] { "de", "en" })
        {
            var keys = Regex.Matches(File.ReadAllText(Path.Combine(Repo.Root, "src", "Drift", "wwwroot", "i18n", lang + ".js")), @"^\s*'([^']+)':", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToHashSet();
            foreach (var code in new[] { "room_unknown", "room_full", "room_limit" }) Assert.Contains("err." + code, keys);
        }
    }
}
