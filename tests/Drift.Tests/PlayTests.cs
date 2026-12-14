using System.Net;
using System.Net.WebSockets;
using Drift.Play;
using Drift.Relay;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;

namespace Drift.Tests;

public class PlayTests
{
    [Fact]
    public void An_open_visitors_key_is_made_by_the_server_and_never_the_query_id_but_stays_the_same_for_one_id()
    {
        static Drift.Play.Player Open(string query) { var c = new DefaultHttpContext(); c.Request.QueryString = new QueryString(query); return OpenPlay.Player(c); }
        var id = Guid.NewGuid();
        var a = Open("?id=" + id); var b = Open("?id=" + id); var other = Open("?id=" + Guid.NewGuid());
        Assert.NotEqual(id, a.Id);              // an account's or a guest's id given as the query id does not become the key
        Assert.Equal(a.Id, b.Id);               // the lobby socket and the race socket of one visitor meet
        Assert.NotEqual(a.Id, other.Id);
        Assert.NotEqual(Guid.Empty, Open("?id=nonsense").Id);   // without a usable id: a fresh one
    }

    static async Task<WebSocket> Connect(TestApp app, string? cookie, string origin = "http://localhost")
    {
        var client = app.Server.CreateWebSocketClient();
        client.ConfigureRequest = r => { if (cookie is not null) r.Headers["Cookie"] = cookie; if (origin.Length > 0) r.Headers["Origin"] = origin; };
        return await client.ConnectAsync(new Uri("ws://localhost" + PlayEndpoint.Path), CancellationToken.None);
    }

    /// <summary>Reads frames until one of the type arrives (or the socket closes, then null).</summary>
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

    [Fact]
    public async Task The_socket_needs_a_session_and_the_page_s_own_origin()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var cookie = await app.SignedInAsync(app.Http());
        await Assert.ThrowsAnyAsync<Exception>(() => Connect(app, null));                                  // no session: 401, no upgrade
        await Assert.ThrowsAnyAsync<Exception>(() => Connect(app, "drift_sid=nonsense"));
        await Assert.ThrowsAnyAsync<Exception>(() => Connect(app, cookie, "http://evil.example"));        // a page of another site
        using var ok = await Connect(app, cookie);
        Assert.NotNull(await Frame(ok, Wire.Welcome));
    }

    [Fact]
    public async Task A_person_arrives_with_the_car_colour_and_name_of_the_garage()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var cookie = await app.SignedInAsync(c, "mia");
        await c.SendAsync(app.Req(HttpMethod.Put, "/api/garage", cookie, new { car = 2, colour = 19, nick = "Bolt" }));
        using var ws = await Connect(app, cookie);
        var welcome = await Frame(ws, Wire.Welcome);
        Assert.Equal(19, welcome![3]);                      // the hue index
        var roster = (await Frame(ws, Wire.Roster))!;
        Assert.Equal(1, roster[1]);
        Assert.Equal(1, roster[3]);                         // car: everybody drives the AE86 for now (the garage's saved car 2 is kept in the data but not used)
        Assert.Equal(19, roster[4]);                        // hue
        Assert.Equal("mia", System.Text.Encoding.UTF8.GetString(roster, 6, roster[5]));   // a signed-in person always shows the account's name (the garage nickname "Bolt" is kept but not shown)
    }

    static async Task<WebSocket> ConnectOpen(TestApp app, string query = "")
    {
        var client = app.Server.CreateWebSocketClient();
        client.ConfigureRequest = r => r.Headers["Origin"] = "http://localhost";
        return await client.ConnectAsync(new Uri("ws://localhost" + OpenPlay.Path + query), CancellationToken.None);
    }

    [Fact]
    public async Task Somebody_without_an_account_joins_the_same_public_lobby_with_a_name_from_the_relay_and_the_paint_of_the_device()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var cookie = await app.SignedInAsync(app.Http(), "mia");
        using var person = await Connect(app, cookie);
        _ = await Frame(person, Wire.Roster);
        using var open = await ConnectOpen(app, "?colour=25");                                         // no cookie, no account: the black paint
        var roster = (await Frame(open, Wire.Roster))!;
        Assert.Equal(2, roster[1]);                                                                    // the same world as the signed-in person
        var mine = System.Text.Encoding.UTF8.GetString(roster, 6, roster[5]);
        Assert.Contains(" (Guest)", System.Text.Encoding.UTF8.GetString(roster));                                                             // a guest is shown with the label; no name given: a colour and an animal
        using var named = await ConnectOpen(app, "?colour=3&lang=de&name=" + Uri.EscapeDataString("Max\nM\u00fcller <b>1</b>"));   // a free name: line breaks go, the rest is text
        var nr = (await Frame(named, Wire.Roster))!;
        var all = System.Text.Encoding.UTF8.GetString(nr);
        Assert.Contains("MaxM\u00fcller <b>1</b> (Gast)", all);
        using var odd = await ConnectOpen(app, "?colour=99");                                          // a paint that is not one: the relay picks a hue, the visitor is not refused
        Assert.Equal(4, (await Frame(odd, Wire.Roster))![1]);
    }

    [Fact]
    public async Task A_signed_in_person_shows_the_account_name_whatever_the_garage_says()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var cookie = await app.SignedInAsync(app.Http(), "mia");
        using var ws = await Connect(app, cookie);
        var roster = (await Frame(ws, Wire.Roster))!;
        var shown = System.Text.Encoding.UTF8.GetString(roster, 6, roster[5]);
        Assert.Equal("mia", shown);
    }

    [Fact]
    public async Task A_second_connection_of_the_same_person_replaces_the_first()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var cookie = await app.SignedInAsync(app.Http());
        using var first = await Connect(app, cookie);
        Assert.NotNull(await Frame(first, Wire.Welcome));
        using var second = await Connect(app, cookie);
        Assert.NotNull(await Frame(second, Wire.Welcome));
        var bye = await Frame(first, Wire.Bye);
        Assert.NotNull(bye);
        Assert.Equal(Wire.ByeReplaced, bye![1]);
    }

    [Fact]
    public async Task When_the_session_ends_the_socket_is_closed()
    {
        PlayEndpoint.SessionCheck = TimeSpan.FromMilliseconds(300);
        try
        {
            await using var db = await TestDb.CreateAsync();
            await using var app = new TestApp(db);
            var c = app.Http();
            var cookie = await app.SignedInAsync(c);
            using var ws = await Connect(app, cookie);
            Assert.NotNull(await Frame(ws, Wire.Welcome));
            Assert.Equal(HttpStatusCode.NoContent, (await c.SendAsync(app.Req(HttpMethod.Post, "/api/auth/logout", cookie))).StatusCode);
            var bye = await Frame(ws, Wire.Bye);
            Assert.NotNull(bye);
            Assert.Equal(Wire.ByeSession, bye![1]);
        }
        finally { PlayEndpoint.SessionCheck = TimeSpan.FromSeconds(30); }
    }
}
