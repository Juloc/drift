using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text.Json;
using Drift.Play;
using Drift.Relay;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Drift.Tests;

/// <summary>The Sakura pass online: its own world on the relay and the result of a finished race.</summary>
public class PassTests
{
    const string Result = "/api/sakura/result";

    internal static async Task<WebSocket> Connect(TestApp app, string path, string? cookie)
    {
        var client = app.Server.CreateWebSocketClient();
        client.ConfigureRequest = r => { if (cookie is not null) r.Headers["Cookie"] = cookie; r.Headers["Origin"] = "http://localhost"; };
        return await client.ConnectAsync(new Uri("ws://localhost" + path), CancellationToken.None);
    }

    /// <summary>Reads frames until one of the type arrives (or the socket closes or nothing comes, then null).</summary>
    internal static async Task<byte[]?> Frame(WebSocket ws, byte type, int seconds = 5)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
        var buf = new byte[512];
        try
        {
            while (true)
            {
                var r = await ws.ReceiveAsync(buf, cts.Token);
                if (r.MessageType == WebSocketMessageType.Close) return null;
                if (buf[0] == type) return buf[..r.Count];
            }
        }
        catch (OperationCanceledException) { return null; }
        catch (WebSocketException) { return null; }
    }

    /// <summary>Reads frames until a text frame arrives and returns its JSON (null: the socket closed, nothing came, or it was no JSON).</summary>
    internal static async Task<JsonElement?> Text(WebSocket ws, int seconds = 5)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
        var buf = new byte[1024];
        try
        {
            while (true)
            {
                var r = await ws.ReceiveAsync(buf, cts.Token);
                if (r.MessageType == WebSocketMessageType.Close) return null;
                if (r.MessageType == WebSocketMessageType.Text) return JsonDocument.Parse(buf.AsMemory(0, r.Count)).RootElement.Clone();
            }
        }
        catch (OperationCanceledException) { return null; }
        catch (WebSocketException) { return null; }
        catch (JsonException) { return null; }
    }

    internal static Task Say(WebSocket ws, string text) => ws.SendAsync(System.Text.Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, CancellationToken.None);

    /// <summary>The next text frame must be the room message with exactly these values (and no race); what follows them (the place, the names) has its own tests (PassPlaceTests).</summary>
    static async Task Room(WebSocket ws, string kind, int n, int max = 16)
    {
        var m = await Text(ws);
        Assert.NotNull(m);
        Assert.StartsWith("{\"t\":\"room\",\"kind\":\"" + kind + "\",\"n\":" + n + ",\"max\":" + max + ",\"race\":null,\"place\":", m.Value.GetRawText());
    }

    const string Rooms = "/api/sakura/rooms";

    /// <summary>Makes a private lobby over HTTP and returns its id and its code.</summary>
    static async Task<(Guid Id, string Code)> NewRoom(TestApp app, HttpClient c, string cookie, int max = 16, string url = Rooms)
    {
        var r = await c.SendAsync(app.Req(HttpMethod.Post, url, cookie, new { max }));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var j = await TestApp.Json(r);
        return (j.GetProperty("id").GetGuid(), j.GetProperty("code").GetString()!);
    }

    /// <summary>The socket must not open: returns what the handshake failed with (the test server names the HTTP status).</summary>
    static async Task<string> Refused(TestApp app, string path, string? cookie) => (await Assert.ThrowsAnyAsync<Exception>(() => Connect(app, path, cookie))).Message;

    /// <summary>Does the person have no result (the answer carries none: an empty value is left out of the JSON)?</summary>
    static async Task<bool> NoneAsync(HttpClient c, TestApp app, string url, string cookie)
    {
        var r = await c.SendAsync(app.Req(HttpMethod.Get, url, cookie));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return !(await TestApp.Json(r)).TryGetProperty("result", out var v) || v.ValueKind == System.Text.Json.JsonValueKind.Null;
    }

    static byte[] Pose(byte seq, double x, double z)
    {
        var f = new byte[Wire.PoseLength];
        f[0] = Wire.Pose; f[1] = seq;
        Wire.Put16(f, 2, (int)Math.Round(x * 20)); Wire.Put16(f, 4, (int)Math.Round(z * 20));
        return f;
    }

    [Fact]
    public async Task The_result_needs_a_session()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var body = new { map = "sakura", laps = 3, ms = 201_500, score = 18_000, car = 2 };
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(Result)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(new HttpRequestMessage(HttpMethod.Post, Result) { Content = JsonContent.Create(body) })).StatusCode);   // not the app's own page
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.SendAsync(app.Req(HttpMethod.Post, Result, null, body))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.SendAsync(app.Req(HttpMethod.Post, Result, "drift_sid=nonsense", body))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.SendAsync(app.Req(HttpMethod.Post, "/api/games/sakura/result", null, body))).StatusCode);   // the games door: no account, no result
        Assert.Equal(0L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_pass_result", CancellationToken.None));
    }

    [Fact]
    public async Task A_result_is_kept_per_person_and_nobody_gets_another_person_s_row()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        Assert.True(await NoneAsync(c, app, Result, ada));

        var first = (await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Post, Result, ada, new { map = "sakura", laps = 3, ms = 240_000, score = 9_000, car = 4 })))).GetProperty("result");
        Assert.Equal(240_000, first.GetProperty("ms").GetInt32());
        Assert.False(first.GetProperty("checked").GetBoolean());   // the page's own numbers: the server did not drive the race again

        // ben has no row yet and never sees ada's, also not by naming her in the request (an unknown field is ignored: the owner is the session's person)
        Assert.True(await NoneAsync(c, app, Result, ben));
        var adaId = await Base.Data.Db.ScalarAsync<Guid>(db.Data, "select id from users where name = 'ada'", CancellationToken.None);
        Assert.True(await NoneAsync(c, app, Result + "?user=" + adaId, ben));
        var bens = (await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Post, Result, ben, new { map = "sakura", laps = 3, ms = 300_000, score = 500, car = 0, userId = adaId })))).GetProperty("result");
        Assert.Equal(300_000, bens.GetProperty("ms").GetInt32());
        Assert.Equal(1, bens.GetProperty("runs").GetInt32());

        // ada's row is untouched by ben's race; a slower race with more drift keeps her best time and takes the higher score
        var again = (await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Post, Result, ada, new { map = "sakura", laps = 3, ms = 250_000, score = 12_500, car = 7 })))).GetProperty("result");
        Assert.Equal(240_000, again.GetProperty("ms").GetInt32());
        Assert.Equal(12_500, again.GetProperty("score").GetInt32());
        Assert.Equal(4, again.GetProperty("car").GetInt32());      // the car of the fastest race
        Assert.Equal(2, again.GetProperty("runs").GetInt32());
        var mine = (await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Get, Result, ada)))).GetProperty("result");
        Assert.Equal(240_000, mine.GetProperty("ms").GetInt32());
        Assert.Equal(2L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_pass_result", CancellationToken.None));
    }

    [Fact]
    public async Task A_result_that_cannot_be_is_refused()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        foreach (var body in new object[]
        {
            new { map = "sakura", laps = 3, ms = 30_000, score = 100, car = 0 },        // three laps in 30 s
            new { map = "sakura", laps = 1, ms = 240_000, score = 100, car = 0 },       // the pass's race is three laps
            new { map = "sakura", laps = 3, ms = 240_000, score = -5, car = 0 },
            new { map = "sakura", laps = 3, ms = 240_000, score = 100, car = PassEndpoint.Cars },      // a car the pass does not have
            new { map = "harbour", laps = 3, ms = 240_000, score = 100, car = 0 },
            new { map = "sakura", laps = 3 },
        })
        {
            var r = await c.SendAsync(app.Req(HttpMethod.Post, Result, ada, body));
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("invalid", (await TestApp.Json(r)).GetProperty("error").GetString());
        }
        Assert.Equal(0L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_pass_result", CancellationToken.None));
    }

    [Fact]
    public async Task Results_kept_with_thirteen_cars_follow_their_car_into_the_table_of_twelve()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        app.Http();   // the app's start makes the tables
        // rows as they were kept before: the first car, the car that is gone (the second row), the one after it and the last
        var rows = new (Guid Id, short Before, short After)[] { (Guid.NewGuid(), 0, 0), (Guid.NewGuid(), 1, 0), (Guid.NewGuid(), 2, 1), (Guid.NewGuid(), 12, 11) };
        foreach (var r in rows)
            await Base.Data.Db.ExecAsync(db.Data, "insert into drift_pass_result (user_id, map, laps, ms, score, car_id) values ($1, 'sakura', 3, 240000, 100, $2)", CancellationToken.None, r.Id, r.Before);
        await Base.Data.Db.ExecAsync(db.Data, File.ReadAllText(Path.Combine(Repo.Root, "src", "Drift", "Migrations", "022_pass_result_twelve_cars.sql")), CancellationToken.None);
        foreach (var r in rows)
            Assert.Equal(r.After, await Base.Data.Db.ScalarAsync<short>(db.Data, "select car_id from drift_pass_result where user_id = $1", CancellationToken.None, r.Id));
        Assert.Equal(0L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_pass_result where car_id >= $1", CancellationToken.None, PassEndpoint.Cars));
    }

    [Fact]
    public async Task The_pass_is_a_world_of_its_own_next_to_the_lobby()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        await Assert.ThrowsAnyAsync<Exception>(() => Connect(app, PassEndpoint.Path, null));   // no session: no socket

        using var lobby = await Connect(app, PlayEndpoint.Path, ada);                           // ada drives on the old lobby map
        Assert.Equal(1, (await Frame(lobby, Wire.Roster))![1]);
        using var pass = await Connect(app, PassEndpoint.Path + "?car=7", ben);                 // ben on the pass, in the pass's eighth car
        var roster = (await Frame(pass, Wire.Roster))!;
        Assert.Equal(1, roster[1]);                                                             // alone: ada is not on the pass
        Assert.Equal(7, roster[3]);
        Assert.Equal("ben", System.Text.Encoding.UTF8.GetString(roster, 6, roster[5]));
        Assert.Null(await Frame(lobby, Wire.Roster, 1));                                        // and the lobby heard nothing of ben

        using var guest = await Connect(app, PassEndpoint.OpenPath + "?car=99&name=Kim", null);   // without an account: the same pass, a car number that is none becomes the first car
        var two = (await Frame(guest, Wire.Roster))!;
        Assert.Equal(2, two[1]);
        Assert.Contains("Kim (Guest)", System.Text.Encoding.UTF8.GetString(two));

        // a pose far outside the lobby map (113 x 78 m) is a place on the pass: the guest gets it in a snapshot, the lobby never does
        await pass.SendAsync(Pose(1, 430.0, -390.0), WebSocketMessageType.Binary, true, CancellationToken.None);
        var snap = (await Frame(guest, Wire.Snapshot))!;
        Assert.Equal(1, snap[1]);
        Assert.Equal(430 * 20, Wire.I16(snap, 5));
        Assert.Equal(-390 * 20, Wire.I16(snap, 7));
        Assert.Null(await Frame(lobby, Wire.Snapshot, 1));

        using var second = await Connect(app, PassEndpoint.Path, ben);                          // ben opens the pass in a second tab: the first is replaced, the lobby socket of ada stays
        Assert.Equal(new byte[] { Wire.Bye, Wire.ByeReplaced }, await Frame(pass, Wire.Bye));
        Assert.Equal(WebSocketState.Open, lobby.State);
    }

    [Fact]
    public async Task Everybody_in_a_room_gets_its_count_and_a_keyed_world_gets_its_own()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var hub = app.Services.GetRequiredService<Drift.Race.PassHub>();

        using var a = await Connect(app, PassEndpoint.Path, ada);
        await Room(a, "lobby", 1);
        using var b = await Connect(app, PassEndpoint.Path, ben);
        await Room(b, "lobby", 2);                                     // two sockets in one world: both get n = 2
        await Room(a, "lobby", 2);

        // a guest of a link drives in the link's world: a room of its own, and the start lobby hears nothing of it
        var token = await app.GuestLinkAsync(c, ada);
        var links = await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Get, "/api/guest-links", ada)));
        var linkId = links.GetProperty("links").EnumerateArray().First().GetProperty("id").GetString()!.Replace("-", "");
        var guest = await TestApp.GuestCookieAsync(await app.JoinAsync(c, token, "Kiwi 7"));
        using var g = await Connect(app, PassEndpoint.GuestPath, guest);
        await Room(g, "link", 1);
        Assert.Equal(1, hub.Count(linkId));

        // ben leaves the start lobby: the next thing ada hears is n = 1 (a count of 3 would have come first had the guest been counted there)
        await b.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "", CancellationToken.None);
        await Room(a, "lobby", 1);

        // ben joins the link's world by its id: he and the guest are two, ada stays alone in the lobby
        using var b2 = await Connect(app, PassEndpoint.Path + "?world=" + linkId, ben);
        await Room(b2, "link", 2);
        await Room(g, "link", 2);
        Assert.Equal(2, hub.Count(linkId));
        await Say(a, "{\"t\":\"room\"}");
        await Room(a, "lobby", 1);
    }

    [Fact]
    public async Task Two_people_with_the_id_share_a_private_lobby_and_a_public_driver_is_not_in_it()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var cem = await app.MemberAsync(c, ada, "cem");
        var cleo = await PassRoomTests.GameAccount(app, c, "Cleo");
        var hub = app.Services.GetRequiredService<Drift.Race.PassHub>();
        Assert.Equal(120, PassEndpoint.Options.MaxWorlds);

        var (id, code) = await NewRoom(app, c, ada, max: 4);
        // ben gets the id the way the page does: from the code
        var door = await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Post, Rooms + "/join", ben, new { code })));
        Assert.Equal(id, door.GetProperty("id").GetGuid());
        Assert.Equal(0, door.GetProperty("n").GetInt32());

        using var lobby = await Connect(app, PassEndpoint.Path, cem);                           // cem drives in the start lobby
        var lobbyWorld = (await Frame(lobby, Wire.Welcome))![2];
        await Room(lobby, "lobby", 1);
        using var a = await Connect(app, PassEndpoint.Path + "?room=" + id, ada);
        var roomWorld = (await Frame(a, Wire.Welcome))![2];
        Assert.NotEqual(lobbyWorld, roomWorld);
        await Room(a, "private", 1, 4);
        using var b = await Connect(app, PassEndpoint.Path + "?room=" + id.ToString("N"), ben);   // the id with or without dashes
        Assert.Equal(roomWorld, (await Frame(b, Wire.Welcome))![2]);
        Assert.Equal(2, (await Frame(b, Wire.Roster))![1]);
        await Room(b, "private", 2, 4);
        await Room(a, "private", 2, 4);
        // a pose driven in the room reaches the room
        await a.SendAsync(Pose(1, 430.0, -390.0), WebSocketMessageType.Binary, true, CancellationToken.None);
        var snap = (await Frame(b, Wire.Snapshot))!;
        Assert.Equal(1, snap[1]);
        Assert.Equal(430 * 20, Wire.I16(snap, 5));
        using var g = await Connect(app, PassEndpoint.GamesPath + "?room=" + id, cleo);          // a games account through its own door, the same room
        Assert.Equal(roomWorld, (await Frame(g, Wire.Welcome))![2]);
        await Room(g, "private", 3, 4);
        await Room(a, "private", 3, 4);
        await Room(b, "private", 3, 4);
        Assert.Equal(3, hub.Count(PassEndpoint.RoomKey(id)));

        // the room's endpoints answer with the hub's count: the owner's list, and the door by code
        var mine = await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Get, Rooms, ada)));
        Assert.Equal(3, mine.GetProperty("rooms").EnumerateArray().Single().GetProperty("n").GetInt32());
        Assert.Equal(3, (await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Post, Rooms + "/join", cem, new { code })))).GetProperty("n").GetInt32());

        // nothing of the room ever reaches the start lobby: no pose, no roster, no count, no answer to a text
        await Say(a, "{\"t\":\"room\"}");
        await Room(a, "private", 3, 4);
        using (var cts = new CancellationTokenSource(TimeSpan.FromSeconds(1.5)))
        {
            // cem heard nothing at all since its own room message: no frame of any kind
            var buf = new byte[512];
            await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await lobby.ReceiveAsync(buf, cts.Token));
        }
    }

    [Fact]
    public async Task A_room_that_is_not_live_and_a_visitor_without_an_account_are_refused_before_the_upgrade()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var hub = app.Services.GetRequiredService<Drift.Race.PassHub>();
        var relay = app.Services.GetRequiredKeyedService<WorldRelay>(PassEndpoint.RelayKey);
        var (live, _) = await NewRoom(app, c, ada);
        var (ended, _) = await NewRoom(app, c, ada);
        var (expired, _) = await NewRoom(app, c, ada);
        Assert.Equal(HttpStatusCode.NoContent, (await c.SendAsync(app.Req(HttpMethod.Delete, Rooms + "/" + ended, ada))).StatusCode);
        await Base.Data.Db.ExecAsync(db.Data, "update drift_pass_room set expires_at = now() - interval '1 second' where id = $1", CancellationToken.None, expired);

        // unknown, ended, expired and what is no id at all look the same: 404, no socket, and nobody lands in the start lobby instead
        foreach (var room in new[] { Guid.NewGuid().ToString(), ended.ToString(), expired.ToString(), "", "K7M2QX", "room:" + live, live + "x" })
            Assert.Contains("404", await Refused(app, PassEndpoint.Path + "?room=" + Uri.EscapeDataString(room), ben));
        // the id alone opens nothing: without a session the guard answers, as for every socket of a person
        Assert.Contains("401", await Refused(app, PassEndpoint.Path + "?room=" + live, null));
        Assert.Contains("401", await Refused(app, PassEndpoint.GamesPath + "?room=" + live, null));
        Assert.Contains("401", await Refused(app, PassEndpoint.Path + "?room=" + live, "drift_sid=nonsense"));
        // a visitor without an account and a guest of a link get the same 404 for a room that is not live (with a live one they come in: PassPlaceTests)
        Assert.Contains("404", await Refused(app, PassEndpoint.OpenPath + "?name=Kim&room=" + ended, null));
        var guest = await TestApp.GuestCookieAsync(await app.JoinAsync(c, await app.GuestLinkAsync(c, ada), "Kiwi 7"));
        Assert.Contains("404", await Refused(app, PassEndpoint.GuestPath + "?room=" + expired, guest));
        Assert.Equal(0, relay.Visitors);
        Assert.Equal(0, hub.Count(PassEndpoint.RoomKey(live)));

        // the room's id is no key of a guest link's world either: it leads to the start lobby, not into the room
        using var w = await Connect(app, PassEndpoint.Path + "?world=" + live.ToString("N"), ben);
        await Room(w, "lobby", 1);
        using var o = await Connect(app, PassEndpoint.OpenPath + "?name=Kim&world=room:" + live.ToString("N"), null);
        await Room(o, "lobby", 2);
        Assert.Equal(0, hub.Count(PassEndpoint.RoomKey(live)));
    }

    [Fact]
    public async Task Ending_a_room_drops_everybody_in_it_within_the_check_interval_and_nobody_else()
    {
        PassEndpoint.RoomCheck = TimeSpan.FromMilliseconds(300);
        try
        {
            await using var db = await TestDb.CreateAsync();
            await using var app = new TestApp(db);
            var c = app.Http();
            var ada = await app.SignedInAsync(c, "ada");
            var ben = await app.MemberAsync(c, ada, "ben");
            var cem = await app.MemberAsync(c, ada, "cem");
            var cleo = await PassRoomTests.GameAccount(app, c, "Cleo");

            // the owner ends the room: the owner and the other one in it are dropped with "session ended", the start lobby drives on
            var (id, _) = await NewRoom(app, c, ada);
            using var lobby = await Connect(app, PassEndpoint.Path, cem);
            await Room(lobby, "lobby", 1);
            using var a = await Connect(app, PassEndpoint.Path + "?room=" + id, ada);
            await Room(a, "private", 1);
            using var b = await Connect(app, PassEndpoint.GamesPath + "?room=" + id, cleo);
            await Room(b, "private", 2);
            await Room(a, "private", 2);
            // ben has the id too, but only the owner ends a room
            Assert.Equal(HttpStatusCode.NotFound, (await c.SendAsync(app.Req(HttpMethod.Delete, Rooms + "/" + id, ben))).StatusCode);
            await Task.Delay(700);                                    // two checks later both are still in
            await Say(a, "{\"t\":\"room\"}");
            await Room(a, "private", 2);
            Assert.Equal(HttpStatusCode.NoContent, (await c.SendAsync(app.Req(HttpMethod.Delete, Rooms + "/" + id, ada))).StatusCode);
            Assert.Equal(new byte[] { Wire.Bye, Wire.ByeSession }, await Frame(a, Wire.Bye));
            Assert.Equal(new byte[] { Wire.Bye, Wire.ByeSession }, await Frame(b, Wire.Bye));
            Assert.Contains("404", await Refused(app, PassEndpoint.Path + "?room=" + id, ada));   // and nobody comes back in
            await Say(lobby, "{\"t\":\"room\"}");
            await Room(lobby, "lobby", 1);

            // a room that runs out is closed the same way
            var (second, _) = await NewRoom(app, c, ada);
            using var a2 = await Connect(app, PassEndpoint.Path + "?room=" + second, ben);
            await Room(a2, "private", 1);
            await Base.Data.Db.ExecAsync(db.Data, "update drift_pass_room set expires_at = now() - interval '1 second' where id = $1", CancellationToken.None, second);
            Assert.Equal(new byte[] { Wire.Bye, Wire.ByeSession }, await Frame(a2, Wire.Bye));

            // and so is the room of an account that is deleted: its guests do not keep driving in a room that belongs to nobody
            var (third, _) = await NewRoom(app, c, cleo, url: "/api/games/sakura/rooms");
            using var b3 = await Connect(app, PassEndpoint.Path + "?room=" + third, ben);
            await Room(b3, "private", 1);
            Assert.Equal(HttpStatusCode.NoContent, (await c.SendAsync(app.Req(HttpMethod.Post, "/api/games/delete", cleo, new { password = PassRoomTests.Pw }))).StatusCode);
            Assert.Equal(new byte[] { Wire.Bye, Wire.ByeSession }, await Frame(b3, Wire.Bye));
            Assert.Equal(WebSocketState.Open, lobby.State);
        }
        finally { PassEndpoint.RoomCheck = null; }
    }

    [Fact]
    public async Task A_private_lobby_never_holds_more_than_its_size()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var people = new List<string> { ada };
        foreach (var name in new[] { "ben", "cem", "dan", "eva" }) people.Add(await app.MemberAsync(c, ada, name));
        var hub = app.Services.GetRequiredService<Drift.Race.PassHub>();
        var (id, code) = await NewRoom(app, c, ada, max: 2);
        var key = PassEndpoint.RoomKey(id);

        // five at the door of a room for two, all at once: two are in; the others got no socket (409) or were sent away as "full" (BYE 5)
        var tries = await Task.WhenAll(people.Select(async cookie =>
        {
            try { return await Connect(app, PassEndpoint.Path + "?room=" + id, cookie); }
            catch (InvalidOperationException e) when (e.Message.Contains("409")) { return null; }
        }));
        var inside = new List<WebSocket>();
        foreach (var ws in tries.OfType<WebSocket>())
        {
            var first = await Text(ws, 2);   // a room message for whoever is in; a socket that was sent away closes without one
            if (first is { } m) { Assert.Equal(2, m.GetProperty("max").GetInt32()); Assert.InRange(m.GetProperty("n").GetInt32(), 1, 2); inside.Add(ws); }
        }
        Assert.Equal(2, inside.Count);
        Assert.Equal(2, hub.Count(key));

        // full: the door by code says so and the socket is refused before the upgrade
        var full = await c.SendAsync(app.Req(HttpMethod.Post, Rooms + "/join", people[4], new { code }));
        Assert.Equal(HttpStatusCode.Conflict, full.StatusCode);
        Assert.Equal("room_full", (await TestApp.Json(full)).GetProperty("error").GetString());
        Assert.Contains("409", await Refused(app, PassEndpoint.GamesPath + "?room=" + id, await PassRoomTests.GameAccount(app, c, "Cleo")));
        Assert.Equal(2, hub.Count(key));

        // one leaves: there is room again
        await inside[0].CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "", CancellationToken.None);
        var left = 0;
        for (var i = 0; i < 3 && left != 1; i++) left = (await Text(inside[1]))?.GetProperty("n").GetInt32() ?? -1;   // (the count of two may still be waiting to be read)
        Assert.Equal(1, left);
        Assert.Equal(1, hub.Count(key));
        Assert.Equal(1, (await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Post, Rooms + "/join", people[4], new { code })))).GetProperty("n").GetInt32());
        foreach (var ws in tries.OfType<WebSocket>()) ws.Dispose();
    }

    [Fact]
    public async Task A_text_is_read_only_small_and_well_formed_and_says_nothing_about_who_sent_it()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var benId = await Base.Data.Db.ScalarAsync<Guid>(db.Data, "select id from users where name = 'ben'", CancellationToken.None);

        using var a = await Connect(app, PassEndpoint.Path, ada);
        await Room(a, "lobby", 1);
        // each of these would be answered with a room message if it were read: over 512 bytes, no JSON, no object, no type, nested too deep, a type the hub does not know
        await Say(a, "{\"t\":\"room\",\"pad\":\"" + new string('x', 600) + "\"}");
        await Say(a, "{\"t\":\"room\",\"pad\":\"" + new string('\u00e4', 255) + "\"}");   // 255 characters, 510 bytes of text alone: the limit counts bytes
        await Say(a, "room");
        await Say(a, "[\"room\"]");
        await Say(a, "{\"t\":7}");
        await Say(a, "{\"t\":\"room\",\"x\":[[[[[[1]]]]]]}");
        await Say(a, "{\"t\":\"race.win\",\"laps\":3}");            // (race.start is read since slice 5a: PassRaceTests)
        await Say(a, "{\"t\":\"\\ud800\"}");                              // half a character in the type: no answer, and the socket lives on (the answers below prove it)
        // a small one is answered, to the sender only, with what the server knows: the id, the room and the count it claims are not read
        await Say(a, "{\"t\":\"room\",\"id\":\"" + benId + "\",\"kind\":\"private\",\"world\":\"room:1\",\"n\":99}");
        await Room(a, "lobby", 1);
        using var b = await Connect(app, PassEndpoint.Path, ben);
        await Room(b, "lobby", 2);
        await Room(a, "lobby", 2);                                     // nothing else was waiting for ada: the eight texts above got no answer
        await Say(a, "{\"t\":\"room\"}");
        await Room(a, "lobby", 2);
        // ben heard nothing of ada's texts; a text too large for the socket ends ada's connection, and ben is alone again
        await Say(a, new string('x', 2000));
        Assert.Equal(new byte[] { Wire.Bye, Wire.ByeLarge }, await Frame(a, Wire.Bye));
        await Room(b, "lobby", 1);
    }

    [Fact]
    public void A_text_that_breaks_the_parser_is_dropped_and_the_hub_never_throws()
    {
        var relay = new WorldRelay(TimeProvider.System, PassEndpoint.Options);
        var hub = new Drift.Race.PassHub(TimeProvider.System);
        var p = new Peer();
        var s = relay.Join(p, "192.0.2.1", 0, "Ada")!;
        hub.Joined(s, Guid.NewGuid(), s.Name, false, null, 16);
        // an escaped half character as the type (GetString throws on it), the same raw, as the last of two types, a cut text, a zero, an empty text
        foreach (var bad in new[] { "{\"t\":\"\\ud800\"}", "{\"t\":\"\\udc00\\ud800\"}", "{\"t\":\"\ud800\"}", "{\"t\":\"room\",\"t\":\"\\ud800\"}", "{\"t\":\"ro", "\0", "" })
            hub.OnText(s, bad);
        Assert.Single(p.Texts);                                        // only the room message of the join: none of them was answered
        hub.OnText(s, "{\"t\":\"room\"}");
        Assert.Equal(2, p.Texts.Count);                                // and the hub still reads the next one
    }

    [Fact]
    public async Task A_dropped_driver_whose_page_never_answers_the_close_leaves_the_room_and_frees_the_place()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var cem = await app.MemberAsync(c, ada, "cem");
        var benId = await Base.Data.Db.ScalarAsync<Guid>(db.Data, "select id from users where name = 'ben'", CancellationToken.None);
        var hub = app.Services.GetRequiredService<Drift.Race.PassHub>();
        var (id, _) = await NewRoom(app, c, ada, max: 2);
        var key = PassEndpoint.RoomKey(id);

        using var a = await Connect(app, PassEndpoint.Path + "?room=" + id, ada);
        await Room(a, "private", 1, 2);
        using var b = await Connect(app, PassEndpoint.Path + "?room=" + id, ben);   // ben's page never reads: it will not answer a close frame
        await Room(a, "private", 2, 2);
        Assert.Contains("409", await Refused(app, PassEndpoint.Path + "?room=" + id, cem));

        // ben is dropped from outside (a blocked account, an ended session, a ban: the relay says Bye and closes). His page says nothing, so the server ends the
        // connection itself after RelayEndpoint.CloseGrace (5 s): ben is no ghost in the hub, ada hears the new count and the place is free.
        app.Services.GetRequiredService<PersonSockets>().DropAll([benId], Wire.ByeSession);
        var heard = await Text(a, 20);
        Assert.NotNull(heard);
        Assert.Equal(1, heard.Value.GetProperty("n").GetInt32());
        Assert.Equal(1, hub.Count(key));
        using var third = await Connect(app, PassEndpoint.Path + "?room=" + id, cem);
        await Room(third, "private", 2, 2);
    }

    [Fact]
    public async Task On_the_pass_a_visitor_without_an_account_is_never_known_by_an_id_its_page_sent()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var adaId = await Base.Data.Db.ScalarAsync<Guid>(db.Data, "select id from users where name = 'ada'", CancellationToken.None);
        var relay = app.Services.GetRequiredKeyedService<WorldRelay>(PassEndpoint.RelayKey);

        using var a = await Connect(app, PassEndpoint.Path, ada);
        await Room(a, "lobby", 1);
        // the open door with ada's id as its own: ada's socket is not replaced
        using var o1 = await Connect(app, PassEndpoint.OpenPath + "?id=" + adaId, null);
        await Room(o1, "lobby", 2);
        // one page id twice (somebody who learnt another visitor's id): two visitors, the first stays
        var page = Guid.NewGuid();
        using var o2 = await Connect(app, PassEndpoint.OpenPath + "?id=" + page, null);
        await Room(o2, "lobby", 3);
        using var o3 = await Connect(app, PassEndpoint.OpenPath + "?id=" + page, null);
        await Room(o3, "lobby", 4);
        await Say(o3, "{\"t\":\"room\"}");                               // answered once the join is through, with everything it does to others
        await Room(o3, "lobby", 4);
        Assert.Equal(4, relay.Visitors);                               // the relay takes a replaced socket out at once: nobody was
        // a person is still one socket on the pass: ada's second tab replaces her first
        using var a2 = await Connect(app, PassEndpoint.Path, ada);
        Assert.Equal(new byte[] { Wire.Bye, Wire.ByeReplaced }, await Frame(a, Wire.Bye));
        Assert.Equal(4, relay.Visitors);
    }

    [Fact]
    public async Task A_banned_address_gets_no_pass_socket_through_any_door()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var cleo = await PassRoomTests.GameAccount(app, c, "Cleo");
        var guest = await TestApp.GuestCookieAsync(await app.JoinAsync(c, await app.GuestLinkAsync(c, ada), "Kiwi 7"));
        var (room, _) = await NewRoom(app, c, ada);
        var bans = app.Services.GetRequiredService<Drift.GameAccounts.Bans>();
        var relay = app.Services.GetRequiredKeyedService<WorldRelay>(PassEndpoint.RelayKey);

        using var before = await Connect(app, PassEndpoint.OpenPath, null);   // not banned yet: in
        await Room(before, "lobby", 1);
        var ban = await bans.AddAsync("127.0.0.1", 1, "test", null);          // the address every test request comes from
        Assert.True(ban.Ok);
        Assert.Equal(new byte[] { Wire.Bye, Wire.ByeSession }, await Frame(before, Wire.Bye));   // whoever is in from there is out (as before)

        // and nobody comes back: 403 before the upgrade on every door, with and without an account, into the start lobby and into a private one
        foreach (var (path, cookie) in new (string, string?)[] { (PassEndpoint.OpenPath, null), (PassEndpoint.OpenPath + "?id=" + Guid.NewGuid(), null), (PassEndpoint.Path, ada),
                     (PassEndpoint.Path + "?room=" + room, ada), (PassEndpoint.GamesPath, cleo), (PassEndpoint.GamesPath + "?room=" + room, cleo), (PassEndpoint.GuestPath, guest) })
            Assert.Contains("403", await Refused(app, path, cookie));
        Assert.Equal(0, relay.Visitors);
        Assert.Contains("401", await Refused(app, PassEndpoint.Path, null));   // no session is still the guard's answer

        await bans.RemoveAsync(ban.Value.Id);
        using var after = await Connect(app, PassEndpoint.OpenPath, null);
        Assert.NotNull(await Frame(after, Wire.Welcome));
        using var person = await Connect(app, PassEndpoint.Path + "?room=" + room, ada);
        await Room(person, "private", 1);
    }

    [Fact]
    public void The_hub_keeps_rooms_apart_and_survives_texts_from_nowhere()
    {
        var relay = new WorldRelay(TimeProvider.System, PassEndpoint.Options);
        var hub = new Drift.Race.PassHub(TimeProvider.System);
        Peer p1 = new(), p2 = new(), p3 = new();
        var s1 = relay.Join(p1, "192.0.2.1", 0, "Ada")!;
        var s2 = relay.Join(p2, "192.0.2.2", 0, "Ben")!;
        var s3 = relay.Join(p3, "192.0.2.3", 0, "Cem", worldKey: "room:7")!;
        hub.OnText(s1, "{\"t\":\"room\"}");                           // a socket the hub does not know: no answer, no error
        hub.Left(s1);
        Assert.Empty(p1.Texts);
        hub.Joined(s1, Guid.NewGuid(), s1.Name, false, null, 16);
        hub.Joined(s2, Guid.NewGuid(), s2.Name, false, null, 16);
        hub.Joined(s3, Guid.NewGuid(), s3.Name, false, "room:7", 4);
        hub.Joined(s3, Guid.NewGuid(), s3.Name, false, "room:7", 4);   // twice: counted once
        Assert.Equal(2, p1.Texts.Count);
        Assert.StartsWith("{\"t\":\"room\",\"kind\":\"private\",\"n\":1,\"max\":4,\"race\":null,\"place\":\"pass\"", Assert.Single(p3.Texts));
        Assert.Equal(1, hub.Count("room:7"));
        Assert.Equal(0, hub.Count("room:8"));
        // a flood of asks: only the first twenty in ten seconds are answered, and only to the one who asks
        for (var i = 0; i < 50; i++) hub.OnText(s1, "{\"t\":\"room\"}");
        Assert.Equal(2 + Drift.Race.PassHub.TextsPerWindow, p1.Texts.Count);
        Assert.Single(p2.Texts);
        Assert.Single(p3.Texts);
        hub.Left(s2);
        Assert.Contains("\"n\":1,\"max\":16,\"race\":null,", p1.Texts[^1]);
        Assert.Single(p2.Texts);                                       // the one who left hears nothing more
        hub.Left(s3);
        Assert.Equal(0, hub.Count("room:7"));
        Assert.Single(p3.Texts);
    }

    [Fact]
    public void The_parts_of_a_car_are_checked_and_told_to_the_room_also_to_those_who_come_later()
    {
        var relay = new WorldRelay(TimeProvider.System, PassEndpoint.Options);
        var hub = new Drift.Race.PassHub(TimeProvider.System);
        Peer p1 = new(), p2 = new(), p3 = new(), p4 = new();
        var s1 = relay.Join(p1, "192.0.2.1", 0, "Ada")!;
        var s2 = relay.Join(p2, "192.0.2.2", 0, "Ben")!;
        var s3 = relay.Join(p3, "192.0.2.3", 0, "Cem", worldKey: "room:7")!;
        var s4 = relay.Join(p4, "192.0.2.4", 0, "Dee")!;
        hub.Joined(s1, Guid.NewGuid(), s1.Name, false, null, 16);
        hub.Joined(s2, Guid.NewGuid(), s2.Name, false, null, 16);
        hub.Joined(s3, Guid.NewGuid(), s3.Name, false, "room:7", 4);
        int heard = p2.Texts.Count;
        // out of range, no whole number, no number, nothing: told to nobody (and a car that says it is stock changes nothing)
        foreach (var bad in new[] { "-1", "134217728", "99999999999", "1.5", "\"5\"", "null", "0" }) hub.OnText(s1, "{\"t\":\"look\",\"v\":" + bad + "}");
        hub.OnText(s1, "{\"t\":\"look\"}");
        Assert.Equal(heard, p2.Texts.Count);
        hub.OnText(s1, "{\"t\":\"look\",\"v\":134217727,\"id\":" + s2.Id + "}");
        var looks = "{\"t\":\"looks\",\"of\":{\"" + s1.Id + "\":134217727}}";
        Assert.Equal(looks, p2.Texts[^1]);
        Assert.Single(p3.Texts);                                       // another room hears nothing
        hub.OnText(s1, "{\"t\":\"look\",\"v\":134217727}");            // the same again: no second message
        Assert.Equal(heard + 1, p2.Texts.Count);
        hub.Joined(s4, Guid.NewGuid(), s4.Name, false, null, 16);      // whoever comes later learns it at once
        Assert.Contains(looks, p4.Texts);
        hub.Left(s1);                                                  // gone: the number is free for somebody else, who starts as a stock car
        Assert.Equal("{\"t\":\"looks\",\"of\":{}}", p4.Texts[^1]);
    }

    [Fact]
    public void A_sign_of_the_lobby_goes_to_the_others_of_the_room_only_with_the_senders_number()
    {
        var relay = new WorldRelay(TimeProvider.System, PassEndpoint.Options);
        var hub = new Drift.Race.PassHub(TimeProvider.System);
        Peer p1 = new(), p2 = new(), p3 = new();
        var s1 = relay.Join(p1, "192.0.2.1", 0, "Ada")!;
        var s2 = relay.Join(p2, "192.0.2.2", 0, "Ben")!;
        var s3 = relay.Join(p3, "192.0.2.3", 0, "Cem", worldKey: "room:7")!;
        hub.Joined(s1, Guid.NewGuid(), s1.Name, false, null, 16);
        hub.Joined(s2, Guid.NewGuid(), s2.Name, false, null, 16);
        hub.Joined(s3, Guid.NewGuid(), s3.Name, false, "room:7", 4);
        int heard1 = p1.Texts.Count, heard2 = p2.Texts.Count;
        // the horn: Ben hears it with Ada's number; Ada gets no echo, the other room nothing. A number or a name inside the text is not read.
        hub.OnText(s1, "{\"t\":\"sign\",\"k\":\"horn\",\"id\":" + s2.Id + ",\"name\":\"Ben\"}");
        Assert.Equal("{\"t\":\"sign\",\"k\":\"horn\",\"id\":" + s1.Id + "}", p2.Texts[^1]);
        Assert.Equal(heard2 + 1, p2.Texts.Count);
        Assert.Equal(heard1, p1.Texts.Count);
        Assert.Single(p3.Texts);
        hub.OnText(s2, "{\"t\":\"sign\",\"k\":\"flash\"}");
        Assert.Equal("{\"t\":\"sign\",\"k\":\"flash\",\"id\":" + s2.Id + "}", p1.Texts[^1]);
        // anything but the two words is passed on to nobody: another word, a text of the sender's own, no word, a number
        foreach (var bad in new[] { "{\"t\":\"sign\",\"k\":\"wave\"}", "{\"t\":\"sign\",\"k\":\"<b>hello</b>\"}", "{\"t\":\"sign\"}", "{\"t\":\"sign\",\"k\":1}" })
            hub.OnText(s1, bad);
        Assert.Equal(heard2 + 1, p2.Texts.Count);
        Assert.Equal(heard1 + 1, p1.Texts.Count);
    }

    sealed class Peer : ITextPeer
    {
        public readonly List<string> Texts = [];
        public void Send(ReadOnlySpan<byte> frame) { }
        public void SendText(string text) => Texts.Add(text);
        public void Close(byte reason) { }
    }
}
