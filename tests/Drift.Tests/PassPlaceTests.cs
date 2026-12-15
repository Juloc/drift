using System.Net;
using System.Net.WebSockets;
using System.Text.Json;
using Drift.Play;
using Drift.Race;
using Drift.Relay;
using Microsoft.Extensions.DependencyInjection;

namespace Drift.Tests;

/// <summary>
/// Public or private at every place (docs/PLAN-SAKURA.md, "Public or private"): the pass, the meeting place and the practice ground are each a world of their own,
/// for the public lobby and for every private lobby; a private lobby is one room with one code and one size over all three, and whoever has the code comes in.
/// </summary>
public class PassPlaceTests
{
    const string Rooms = "/api/sakura/rooms";

    /// <summary>Reads text frames until a room message says what is asked (null: none did in time).</summary>
    static async Task<JsonElement?> RoomWhere(WebSocket ws, Func<JsonElement, bool> ok, int tries = 6)
    {
        for (var i = 0; i < tries; i++)
        {
            if (await PassTests.Text(ws, 3) is not { } m) return null;
            if (m.GetProperty("t").GetString() == "room" && ok(m)) return m;
        }
        return null;
    }

    static async Task<byte> World(WebSocket ws)
    {
        var buf = new byte[512];
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        while (true) { var r = await ws.ReceiveAsync(buf, cts.Token); if (r.MessageType == WebSocketMessageType.Binary && buf[0] == Wire.Welcome) return buf[2]; }
    }

    static async Task<bool> Silent(WebSocket ws, double seconds = 1.2)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
        var buf = new byte[1024];
        try { while (true) { var r = await ws.ReceiveAsync(buf, cts.Token); if (r.MessageType == WebSocketMessageType.Text || buf[0] == Wire.Snapshot || buf[0] == Wire.Roster) return false; } }
        catch (OperationCanceledException) { return true; }
    }

    static string[] Names(JsonElement room) => [.. room.GetProperty("names").EnumerateArray().Select(n => n.GetString()!)];

    static async Task<(Guid Id, string Code)> NewRoom(TestApp app, HttpClient c, string cookie, int max = 16)
    {
        var j = await TestApp.Json(await c.SendAsync(app.Req(HttpMethod.Post, Rooms, cookie, new { max })));
        return (j.GetProperty("id").GetGuid(), j.GetProperty("code").GetString()!);
    }

    static byte[] Pose(byte seq, double x, double z)
    {
        var f = new byte[Wire.PoseLength];
        f[0] = Wire.Pose; f[1] = seq;
        Wire.Put16(f, 2, (int)Math.Round(x * 20)); Wire.Put16(f, 4, (int)Math.Round(z * 20));
        return f;
    }

    [Fact]
    public async Task Two_players_at_the_same_public_place_see_each_other_and_players_at_different_places_do_not()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var cem = await app.MemberAsync(c, ada, "cem");

        using var pass = await PassTests.Connect(app, PassEndpoint.Path, cem);                          // cem drives on the pass
        var passWorld = await World(pass);
        Assert.NotNull(await RoomWhere(pass, m => m.GetProperty("place").GetString() == "pass" && m.GetProperty("n").GetInt32() == 1));
        using var meet = await PassTests.Connect(app, PassEndpoint.OpenPath + "?name=Kim&place=meet", null);   // a visitor at the meeting place
        var meetWorld = await World(meet);
        Assert.NotNull(await RoomWhere(meet, m => m.GetProperty("place").GetString() == "meet" && m.GetProperty("kind").GetString() == "lobby" && m.GetProperty("n").GetInt32() == 1));

        using var a = await PassTests.Connect(app, PassEndpoint.Path + "?place=practice", ada);        // ada and ben on the practice ground
        var practiceWorld = await World(a);
        using var b = await PassTests.Connect(app, PassEndpoint.Path + "?place=practice", ben);
        Assert.Equal(practiceWorld, await World(b));
        Assert.Equal(3, new[] { passWorld, meetWorld, practiceWorld }.Distinct().Count());
        var two = await RoomWhere(a, m => m.GetProperty("n").GetInt32() == 2);
        Assert.NotNull(two);
        Assert.Equal(("lobby", "practice", 16, 2), (two.Value.GetProperty("kind").GetString(), two.Value.GetProperty("place").GetString(), two.Value.GetProperty("max").GetInt32(), two.Value.GetProperty("all").GetInt32()));
        Assert.Equal([await Shown(db, "ada"), await Shown(db, "ben")], Names(two.Value));
        Assert.Equal(0, two.Value.GetProperty("away").GetArrayLength());                                // a public place names nobody who is elsewhere
        Assert.NotNull(await RoomWhere(b, m => m.GetProperty("n").GetInt32() == 2));

        // a pose driven on the practice ground reaches the practice ground, and nobody on the pass or at the meeting place hears anything of it
        Assert.True(await Silent(pass, 0.3)); Assert.True(await Silent(meet, 0.3));                     // (what was waiting is read)
        await a.SendAsync(Pose(1, 6.0, -20.0), WebSocketMessageType.Binary, true, CancellationToken.None);
        var buf = new byte[512];
        using (var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5)))
            while (true) { var r = await b.ReceiveAsync(buf, cts.Token); if (r.MessageType == WebSocketMessageType.Binary && buf[0] == Wire.Snapshot && buf[1] == 1) break; }
        Assert.Equal(6 * 20, Wire.I16(buf, 5));
        Assert.True(await Silent(pass)); Assert.True(await Silent(meet));

        // anything else than the two words is the pass
        using var odd = await PassTests.Connect(app, PassEndpoint.OpenPath + "?place=room:practice", null);
        Assert.Equal(passWorld, await World(odd));
    }

    [Fact]
    public async Task A_private_room_is_one_room_at_every_place_and_closed_to_everybody_without_its_id()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var cem = await app.MemberAsync(c, ada, "cem");
        var hub = app.Services.GetRequiredService<PassHub>();
        var (id, _) = await NewRoom(app, c, ada);

        using var outside = await PassTests.Connect(app, PassEndpoint.Path + "?place=practice", cem);   // cem on the public practice ground
        var publicWorld = await World(outside);
        Assert.NotNull(await RoomWhere(outside, m => m.GetProperty("n").GetInt32() == 1));
        using var a = await PassTests.Connect(app, PassEndpoint.Path + "?room=" + id, ada);             // ada in the room on the pass
        var passWorld = await World(a);
        using var b = await PassTests.Connect(app, PassEndpoint.Path + "?place=practice&room=" + id, ben);   // ben in the same room on the practice ground
        var practiceWorld = await World(b);
        Assert.Equal(3, new[] { publicWorld, passWorld, practiceWorld }.Distinct().Count());

        // each sees who drives beside it, and both know the whole room: two people, and where the other one is
        var mine = await RoomWhere(a, m => m.GetProperty("all").GetInt32() == 2);
        Assert.NotNull(mine);
        Assert.Equal(("private", "pass", 1), (mine.Value.GetProperty("kind").GetString(), mine.Value.GetProperty("place").GetString(), mine.Value.GetProperty("n").GetInt32()));
        Assert.Equal([await Shown(db, "ada")], Names(mine.Value));
        var away = Assert.Single(mine.Value.GetProperty("away").EnumerateArray());
        Assert.Equal((await Shown(db, "ben"), "practice"), (away.GetProperty("name").GetString(), away.GetProperty("place").GetString()));
        var his = await RoomWhere(b, m => m.GetProperty("all").GetInt32() == 2);
        Assert.Equal(("practice", "ada"), (his!.Value.GetProperty("place").GetString(), his.Value.GetProperty("away")[0].GetProperty("name").GetString()));
        Assert.Equal(2, hub.Count(PassEndpoint.RoomKey(id)));

        // ben comes over to the pass: the same room, now side by side
        b.Abort();
        using var b2 = await PassTests.Connect(app, PassEndpoint.Path + "?room=" + id, ben);
        Assert.Equal(passWorld, await World(b2));
        var together = await RoomWhere(a, m => m.GetProperty("n").GetInt32() == 2);
        Assert.NotNull(together);
        Assert.Equal(0, together.Value.GetProperty("away").GetArrayLength());

        // the public practice ground heard nothing of all this, and without the room's id nobody gets in
        Assert.True(await Silent(outside));
        foreach (var bad in new[] { Guid.NewGuid().ToString(), "", "practice" })
            await Assert.ThrowsAnyAsync<Exception>(() => PassTests.Connect(app, PassEndpoint.Path + "?place=practice&room=" + Uri.EscapeDataString(bad), cem));
    }

    [Fact]
    public async Task A_guest_joins_with_the_code_and_a_wrong_code_opens_nothing()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var (id, code) = await NewRoom(app, c, ada);
        using var a = await PassTests.Connect(app, PassEndpoint.Path + "?place=meet&room=" + id, ada);
        var world = await World(a);

        // a visitor without an account asks the door by code, as the page does with the code of the link
        var door = await c.SendAsync(app.Req(HttpMethod.Post, PassRoomStore.OpenJoin, null, new { code = code.ToLowerInvariant() }));
        Assert.Equal(HttpStatusCode.OK, door.StatusCode);
        var answer = await TestApp.Json(door);
        Assert.Equal(id, answer.GetProperty("id").GetGuid());
        Assert.False(answer.TryGetProperty("owner", out _));
        using var g = await PassTests.Connect(app, PassEndpoint.OpenPath + "?name=Kim&place=meet&room=" + answer.GetProperty("id").GetGuid(), null);
        Assert.Equal(world, await World(g));
        var room = await RoomWhere(a, m => m.GetProperty("n").GetInt32() == 2);
        Assert.NotNull(room);
        Assert.Equal(["ada", "Kim (Guest)"], Names(room.Value));
        Assert.Equal("private", room.Value.GetProperty("kind").GetString());

        // a guest of a link comes in the same way, through the guests' socket
        var guest = await TestApp.GuestCookieAsync(await app.JoinAsync(c, await app.GuestLinkAsync(c, ada), "Kiwi 7"));
        using var l = await PassTests.Connect(app, PassEndpoint.GuestPath + "?place=meet&room=" + id, guest);
        Assert.Equal(world, await World(l));
        Assert.NotNull(await RoomWhere(a, m => m.GetProperty("n").GetInt32() == 3));

        // a wrong code and one that is none open nothing
        var wrong = await c.SendAsync(app.Req(HttpMethod.Post, PassRoomStore.OpenJoin, null, new { code = code == "ZZZZZZ" ? "YYYYYY" : "ZZZZZZ" }));
        Assert.Equal((HttpStatusCode.NotFound, "room_unknown"), (wrong.StatusCode, (await TestApp.Json(wrong)).GetProperty("error").GetString()));
        Assert.Equal(HttpStatusCode.BadRequest, (await c.SendAsync(app.Req(HttpMethod.Post, PassRoomStore.OpenJoin, null, new { code = "ABC" }))).StatusCode);
        // listing and ending rooms stay with an account
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.SendAsync(app.Req(HttpMethod.Post, Rooms, null, new { }))).StatusCode);
        Assert.False((await c.SendAsync(app.Req(HttpMethod.Get, PassRoomStore.OpenRooms, null))).IsSuccessStatusCode);
    }

    /// <summary>The made-up name a hub person without a nickname drives under.</summary>
    internal static async Task<string> Shown(TestDb db, string account) =>
        Drift.Garage.GarageStore.NeutralName(await db.Data.ScalarAsync<Guid>("select id from users where name = $1", CancellationToken.None, account), Drift.Garage.GarageStore.DefaultColour(default));

    [Fact]
    public async Task The_account_name_is_never_sent_to_others()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var hub = await app.SignedInAsync(c, "secrethub");
        var games = await PassRoomTests.GameAccount(app, c, "Secretgame");
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(app.Req(HttpMethod.Put, "/api/games/garage", games, new { car = 1, colour = 5, nick = "Night Owl" }))).StatusCode);

        // a visitor watches the pass and the lobby while a hub person without a nickname and a games account with one come in
        foreach (var (open, person, game) in new[] { (PassEndpoint.OpenPath, PassEndpoint.Path, PassEndpoint.GamesPath), (OpenPlay.Path, PlayEndpoint.Path, PlayEndpoint.GamesPath) })
        {
            using var watcher = await PassTests.Connect(app, open + "?name=Kim", null);
            using var one = await PassTests.Connect(app, person, hub);
            using var two = await PassTests.Connect(app, game, games);
            var seen = "";
            while (!(seen.Contains("Night Owl") && seen.Contains(await Shown(db, "secrethub"))))
            {
                var roster = await PassTests.Frame(watcher, Wire.Roster);
                Assert.NotNull(roster);
                seen += System.Text.Encoding.UTF8.GetString(roster);
            }
            Assert.DoesNotContain("secret", seen, StringComparison.OrdinalIgnoreCase);
            if (open != PassEndpoint.OpenPath) continue;
            using var late = await PassTests.Connect(app, open + "?name=Tom", null);   // the room message names everybody who is here
            var room = await RoomWhere(late, m => Names(m).Contains("Night Owl"));
            Assert.NotNull(room);
            Assert.DoesNotContain("secret", room.Value.GetRawText(), StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task A_full_room_is_full_at_every_place()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var ada = await app.SignedInAsync(c, "ada");
        var ben = await app.MemberAsync(c, ada, "ben");
        var hub = app.Services.GetRequiredService<PassHub>();
        var (id, code) = await NewRoom(app, c, ada, max: 2);
        using var a = await PassTests.Connect(app, PassEndpoint.Path + "?room=" + id, ada);                  // one on the pass
        using var b = await PassTests.Connect(app, PassEndpoint.Path + "?place=practice&room=" + id, ben);   // one on the practice ground
        Assert.NotNull(await RoomWhere(a, m => m.GetProperty("all").GetInt32() == 2));
        Assert.Equal(2, hub.Count(PassEndpoint.RoomKey(id)));

        // the room of two is full, whichever place the third one asks for, and the door by code says so
        foreach (var place in new[] { "", "&place=meet", "&place=practice" })
            Assert.Contains("409", (await Assert.ThrowsAnyAsync<Exception>(() => PassTests.Connect(app, PassEndpoint.OpenPath + "?room=" + id + place, null))).Message);
        var door = await c.SendAsync(app.Req(HttpMethod.Post, PassRoomStore.OpenJoin, null, new { code }));
        Assert.Equal((HttpStatusCode.Conflict, "room_full"), (door.StatusCode, (await TestApp.Json(door)).GetProperty("error").GetString()));

        // one leaves: the place is free at any place
        b.Abort();
        Assert.NotNull(await RoomWhere(a, m => m.GetProperty("all").GetInt32() == 1));
        using var g = await PassTests.Connect(app, PassEndpoint.OpenPath + "?place=meet&room=" + id, null);
        Assert.NotNull(await RoomWhere(a, m => m.GetProperty("all").GetInt32() == 2));
    }

    [Fact]
    public void A_world_key_names_whose_world_it_is_and_the_place()
    {
        Assert.Null(PassHub.KeyOf(null, PassHub.Pass));
        Assert.Equal("place:meet:0", PassHub.KeyOf(null, PassHub.Meet));
        Assert.Equal("place:practice:3", PassHub.KeyOf(null, PassHub.Practice, 3));
        Assert.Equal("room:7", PassHub.KeyOf("room:7", PassHub.Pass));
        Assert.Equal("room:7:practice", PassHub.KeyOf("room:7", PassHub.Practice));
        foreach (var (group, place) in new (string?, string)[] { (null, "pass"), (null, "meet"), (null, "practice"), ("room:7", "pass"), ("room:7", "meet"), ("0a1b", "practice") })
            Assert.Equal((group, place), PassHub.Split(PassHub.KeyOf(group, place, 2)));
        Assert.Equal((PassHub.Lobby, PassHub.Private, PassHub.Link), (PassHub.KindOf("place:practice:1"), PassHub.KindOf("room:7:meet"), PassHub.KindOf("0a1b:meet")));
        Assert.Equal((PassHub.Pass, PassHub.Pass, PassHub.Meet, PassHub.Practice), (PassHub.PlaceOf(null), PassHub.PlaceOf("Meet"), PassHub.PlaceOf("meet"), PassHub.PlaceOf("practice")));

        // the hub counts a room over its places, and a place's own key alone
        var relay = new WorldRelay(TimeProvider.System, PassEndpoint.Options);
        var hub = new PassHub(TimeProvider.System);
        var n = 0;
        foreach (var key in new[] { "room:7", "room:7:meet", "room:7:meet", "room:8:meet", "place:meet:0", null })
        {
            var s = relay.Join(new Quiet(), "192.0.2." + ++n, 0, "P" + n, worldKey: key)!;
            hub.Joined(s, Guid.NewGuid(), s.Name, false, key, 16);
        }
        Assert.Equal((3, 2, 1, 1), (hub.Count("room:7"), hub.Count("room:7:meet"), hub.Count("room:8"), hub.Count("place:meet:0")));
    }

    sealed class Quiet : ITextPeer
    {
        public void Send(ReadOnlySpan<byte> frame) { }
        public void SendText(string text) { }
        public void Close(byte reason) { }
    }
}
