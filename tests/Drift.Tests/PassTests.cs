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

    static async Task<WebSocket> Connect(TestApp app, string path, string? cookie)
    {
        var client = app.Server.CreateWebSocketClient();
        client.ConfigureRequest = r => { if (cookie is not null) r.Headers["Cookie"] = cookie; r.Headers["Origin"] = "http://localhost"; };
        return await client.ConnectAsync(new Uri("ws://localhost" + path), CancellationToken.None);
    }

    /// <summary>Reads frames until one of the type arrives (or the socket closes or nothing comes, then null).</summary>
    static async Task<byte[]?> Frame(WebSocket ws, byte type, int seconds = 5)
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
    static async Task<JsonElement?> Text(WebSocket ws, int seconds = 5)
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

    static Task Say(WebSocket ws, string text) => ws.SendAsync(System.Text.Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, CancellationToken.None);

    /// <summary>The next text frame must be the room message with exactly these values (and no race).</summary>
    static async Task Room(WebSocket ws, string kind, int n)
    {
        var m = await Text(ws);
        Assert.NotNull(m);
        Assert.Equal("{\"t\":\"room\",\"kind\":\"" + kind + "\",\"n\":" + n + ",\"max\":16,\"race\":null}", m.Value.GetRawText());
    }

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
            new { map = "sakura", laps = 3, ms = 240_000, score = 100, car = 10 },      // the pass has ten cars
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
        // each of these would be answered with a room message if it were read: over 512 bytes, no JSON, no object, no type, nested too deep, a type of a later slice
        await Say(a, "{\"t\":\"room\",\"pad\":\"" + new string('x', 600) + "\"}");
        await Say(a, "{\"t\":\"room\",\"pad\":\"" + new string('\u00e4', 255) + "\"}");   // 255 characters, 510 bytes of text alone: the limit counts bytes
        await Say(a, "room");
        await Say(a, "[\"room\"]");
        await Say(a, "{\"t\":7}");
        await Say(a, "{\"t\":\"room\",\"x\":[[[[[[1]]]]]]}");
        await Say(a, "{\"t\":\"race.start\",\"laps\":3}");
        // a small one is answered, to the sender only, with what the server knows: the id, the room and the count it claims are not read
        await Say(a, "{\"t\":\"room\",\"id\":\"" + benId + "\",\"kind\":\"private\",\"world\":\"room:1\",\"n\":99}");
        await Room(a, "lobby", 1);
        using var b = await Connect(app, PassEndpoint.Path, ben);
        await Room(b, "lobby", 2);
        await Room(a, "lobby", 2);                                     // nothing else was waiting for ada: the seven texts above got no answer
        await Say(a, "{\"t\":\"room\"}");
        await Room(a, "lobby", 2);
        // ben heard nothing of ada's texts; a text too large for the socket ends ada's connection, and ben is alone again
        await Say(a, new string('x', 2000));
        Assert.Equal(new byte[] { Wire.Bye, Wire.ByeLarge }, await Frame(a, Wire.Bye));
        await Room(b, "lobby", 1);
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
        Assert.Equal("{\"t\":\"room\",\"kind\":\"private\",\"n\":1,\"max\":4,\"race\":null}", Assert.Single(p3.Texts));
        Assert.Equal(1, hub.Count("room:7"));
        Assert.Equal(0, hub.Count("room:8"));
        // a flood of asks: only the first twenty in ten seconds are answered, and only to the one who asks
        for (var i = 0; i < 50; i++) hub.OnText(s1, "{\"t\":\"room\"}");
        Assert.Equal(2 + Drift.Race.PassHub.TextsPerWindow, p1.Texts.Count);
        Assert.Single(p2.Texts);
        Assert.Single(p3.Texts);
        hub.Left(s2);
        Assert.EndsWith("\"n\":1,\"max\":16,\"race\":null}", p1.Texts[^1]);
        Assert.Single(p2.Texts);                                       // the one who left hears nothing more
        hub.Left(s3);
        Assert.Equal(0, hub.Count("room:7"));
        Assert.Single(p3.Texts);
    }

    sealed class Peer : ITextPeer
    {
        public readonly List<string> Texts = [];
        public void Send(ReadOnlySpan<byte> frame) { }
        public void SendText(string text) => Texts.Add(text);
        public void Close(byte reason) { }
    }
}
