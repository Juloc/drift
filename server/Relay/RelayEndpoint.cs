// Bridges one ASP.NET WebSocket path to a WorldRelay: the origin check, a bounded outgoing queue that drops the
// oldest snapshot (a slow phone never makes the relay wait; control frames and texts are never dropped), the receive loop and the 15 Hz timer.
// The website's own small server can take WorldRelay.cs and this file as they are and call Map once.
using System.Net.WebSockets;
using System.Threading.Channels;

namespace Drift.Relay;

public static class RelayEndpoint
{
    /// <summary>
    /// How long a closed visitor's socket may take to finish (the queued Bye and the close frame go out, the page answers) before the server aborts it. Without it a page that
    /// never answers the close frame would keep the receive loop, the tasks and the open-door counter for ever. Tests make it short.
    /// </summary>
    public static TimeSpan CloseGrace { get; set; } = TimeSpan.FromSeconds(5);
    /// <summary>The longest one send may take; a page that stopped reading has its socket aborted instead of holding the sender.</summary>
    public static TimeSpan SendTimeout { get; set; } = TimeSpan.FromSeconds(10);

    /// <summary>
    /// The key the per-address limits count under. IPv4 is the address itself. IPv6: the /64 (one subscriber or one
    /// machine usually holds a whole /64, so counting single addresses would let one visitor use as many as it likes);
    /// an IPv4-mapped IPv6 address counts as the IPv4 one.
    /// </summary>
    public static string AddressKey(System.Net.IPAddress? ip)
    {
        if (ip is null) return "unknown";
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (ip.AddressFamily != System.Net.Sockets.AddressFamily.InterNetworkV6) return ip.ToString();
        var b = ip.GetAddressBytes();
        Array.Clear(b, 8, 8);
        return new System.Net.IPAddress(b) + "/64";
    }

    /// <param name="addressOf">The visitor's address as the limits should see it; behind a proxy this must be the forwarded client address.</param>
    public static void Map(WebApplication app, WorldRelay relay, string path = "/ws", Func<HttpContext, string>? addressOf = null)
    {
        addressOf ??= c => AddressKey(c.Connection.RemoteIpAddress);
        app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20) });
        app.Map(path, async ctx =>
        {
            int.TryParse(ctx.Request.Query["car"], out var car);
            int? glow = int.TryParse(ctx.Request.Query["glow"], out var gv) ? gv : null;
            await Serve(ctx, relay, addressOf(ctx), car, glow: glow);
        });
        RunTicker(relay, app.Lifetime.ApplicationStopping, app.Logger);
    }

    /// <summary>The 15 Hz timer of a relay: starts once, ends with <paramref name="stop"/>. A tick that fails is counted and logged (the first and every 150th), the loop goes on.</summary>
    public static void RunTicker(WorldRelay relay, CancellationToken stop, ILogger? log = null) => _ = Task.Run(async () =>
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1.0 / 15));
        try
        {
            while (await timer.WaitForNextTickAsync(stop))
            {
                var e = relay.TickGuarded();
                var n = relay.Stats.TickErrors;
                if (e is not null && (n == 1 || n % 150 == 0)) log?.LogError(e, "relay tick failed ({Count} so far)", n);
            }
        }
        catch (OperationCanceledException) { }
    });

    /// <summary>
    /// One visitor's whole connection: the origin check, accepting the socket, joining the relay, the receive loop.
    /// <paramref name="stillValid"/> (optional) is asked every 30 s; when it says no the visitor is dropped (a session that ended).
    /// <paramref name="joined"/> (optional) gets the session once the visitor is in, and <paramref name="left"/> when it is out.
    /// </summary>
    public static async Task Serve(HttpContext ctx, WorldRelay relay, string address, int car, string? name = null, int? hue = null,
        Func<Task<bool>>? stillValid = null, Action<Session>? joined = null, Action<Session>? left = null, TimeSpan? checkEvery = null, Action<Session, string>? onText = null, int? glow = null, string? worldKey = null)
    {
        if (!ctx.WebSockets.IsWebSocketRequest) { ctx.Response.StatusCode = 400; return; }
        // a page of another site must not be able to drive through this socket
        var origin = ctx.Request.Headers.Origin.ToString();
        if (origin.Length > 0 && !(Uri.TryCreate(origin, UriKind.Absolute, out var u) && string.Equals(u.Authority, ctx.Request.Host.Value, StringComparison.OrdinalIgnoreCase)))
        { ctx.Response.StatusCode = 403; return; }
        using var ws = await ctx.WebSockets.AcceptWebSocketAsync();
        var peer = new SocketPeer(ws);
        var session = relay.Join(peer, address, car, name, hue, glow, worldKey);
        if (session is null) { await peer.Finish(); return; }
        var sender = Task.CompletedTask;
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted);
        var watcher = stillValid is null ? Task.CompletedTask : Task.Run(async () =>
        {
            using var timer = new PeriodicTimer(checkEvery ?? TimeSpan.FromSeconds(30));
            try
            {
                while (await timer.WaitForNextTickAsync(cts.Token))
                    if (!await stillValid()) { relay.Drop(session, Wire.ByeSession); break; }
            }
            catch (OperationCanceledException) { }
            catch (Exception) { relay.Drop(session, Wire.ByeSession); } // a check that fails never keeps anybody in
        });
        try // everything after the join is inside: whatever goes wrong, the visitor leaves and the slot is freed
        {
            joined?.Invoke(session);
            sender = peer.Run();
            var buf = new byte[1024]; // text frames (small JSON) may be longer than a pose; the relay itself refuses binary frames over its limit
            while (ws.State == WebSocketState.Open && !peer.Closing)
            {
                var r = await ws.ReceiveAsync(buf, cts.Token);
                if (r.MessageType == WebSocketMessageType.Close) break;
                if (!r.EndOfMessage) { relay.OnOversize(session); break; }
                if (r.MessageType == WebSocketMessageType.Text)
                {
                    // its own accounting (address budget and a text bucket); a refused text strikes, and a flood of them ends in a kick
                    if (relay.OnText(session, r.Count) && r.Count <= 512 && !peer.Closing) onText?.Invoke(session, System.Text.Encoding.UTF8.GetString(buf, 0, r.Count));
                    continue;
                }
                relay.OnMessage(session, buf.AsSpan(0, r.Count));
            }
        }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException) { }
        finally { cts.Cancel(); relay.Leave(session); left?.Invoke(session); peer.Complete(); await sender; peer.End(); await watcher; }
    }

    sealed class SocketPeer(WebSocket ws) : ITextPeer
    {
        readonly CancellationTokenSource finished = new();   // cancelled (never disposed) when the connection is over, so the grace timer stops waiting
        // Snapshots (0x82, 0x86) are replaced every tick: the oldest is dropped when a slow connection cannot keep up.
        readonly Channel<byte[]> snapshots = Channel.CreateBounded<byte[]>(new BoundedChannelOptions(64) { FullMode = BoundedChannelFullMode.DropOldest, SingleReader = true });
        // Everything else (welcome, roster, glow, fix, bye, and every text) is sent once and never resent, so it is never dropped: a connection that lets this queue fill up is closed
        // instead, and the page reconnects and gets a fresh roster.
        readonly Channel<(byte[] Data, bool Text)> control = Channel.CreateBounded<(byte[], bool)>(new BoundedChannelOptions(256) { FullMode = BoundedChannelFullMode.Wait, SingleReader = true });
        readonly Channel<bool> wake = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });
        public bool Closing { get; private set; }
        public void Send(ReadOnlySpan<byte> frame)
        {
            if (frame.Length > 0 && frame[0] is Wire.Snapshot or Wire.SnapshotFar) snapshots.Writer.TryWrite(frame.ToArray());
            else if (!control.Writer.TryWrite((frame.ToArray(), false))) { Close(0); return; }
            wake.Writer.TryWrite(true);
        }
        public void SendText(string text)
        {
            if (!control.Writer.TryWrite((System.Text.Encoding.UTF8.GetBytes(text), true))) { Close(0); return; }
            wake.Writer.TryWrite(true);
        }
        public void Close(byte reason)
        {
            if (Closing) return;
            Closing = true; wake.Writer.TryComplete();
            _ = AbortAfterGrace();
        }
        public void Complete() => wake.Writer.TryComplete();
        public void End() => finished.Cancel();
        /// <summary>A closed peer ends its socket: the queued frames and the close frame get <see cref="CloseGrace"/>, then the socket is aborted, which ends the parked receive.</summary>
        async Task AbortAfterGrace()
        {
            try { await Task.Delay(CloseGrace, finished.Token); } catch (OperationCanceledException) { return; }
            Abort();
        }
        void Abort() { try { ws.Abort(); } catch (ObjectDisposedException) { } }
        /// <summary>The next frame to send: the control frames first, then a snapshot.</summary>
        bool Next(out (byte[] Data, bool Text) f)
        {
            if (control.Reader.TryRead(out f)) return true;
            if (snapshots.Reader.TryRead(out var s)) { f = (s, false); return true; }
            return false;
        }
        async Task Drain()
        {
            while (Next(out var f))
                if (ws.State == WebSocketState.Open) await ws.SendAsync(f.Data, f.Text ? WebSocketMessageType.Text : WebSocketMessageType.Binary, true, CancellationToken.None).WaitAsync(SendTimeout);
        }
        public async Task Run()
        {
            try
            {
                await foreach (var _ in wake.Reader.ReadAllAsync()) await Drain();
                await Drain();   // what was queued when the connection was closed
                if (ws.State == WebSocketState.Open || ws.State == WebSocketState.CloseReceived)
                    await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None).WaitAsync(SendTimeout);
            }
            catch (TimeoutException) { Abort(); }   // the page stopped reading: end the socket, the receive loop then throws and the visitor leaves
            catch (Exception e) when (e is WebSocketException or OperationCanceledException or ObjectDisposedException) { }
        }
        /// <summary>For a refused visitor: the queued Bye goes out, then the socket closes.</summary>
        public async Task Finish() { wake.Writer.TryComplete(); await Run(); End(); }
    }
}
