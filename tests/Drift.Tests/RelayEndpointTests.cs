using Drift.Relay;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Logging;

namespace Drift.Tests;

/// <summary>The bridge between a real WebSocket and the relay (RelayEndpoint.Serve), on an in-memory server with no database.</summary>
public class RelayEndpointTests
{
    static async Task<WebApplication> Host(WorldRelay relay, Action<Session> left, TaskCompletionSource served)
    {
        var b = WebApplication.CreateBuilder();
        b.WebHost.UseTestServer();
        b.Logging.SetMinimumLevel(LogLevel.None);
        var app = b.Build();
        app.UseWebSockets();
        app.Map("/ws", async ctx =>
        {
            try { await RelayEndpoint.Serve(ctx, relay, "a", 0, left: left); }
            finally { served.TrySetResult(); }
        });
        await app.StartAsync();
        return app;
    }

    [Fact]
    public async Task A_closed_visitor_whose_page_never_answers_the_close_frame_still_ends_within_the_grace_and_leaves()
    {
        // (the grace is the real one, 5 s: it is one setting for every relay of the process, and a short one here would cut the sockets of tests running next to this one)
        var relay = new WorldRelay(TimeProvider.System);
        var served = new TaskCompletionSource(); var left = new TaskCompletionSource();
        await using var app = await Host(relay, _ => left.TrySetResult(), served);
        using var client = await app.GetTestServer().CreateWebSocketClient().ConnectAsync(new Uri("ws://localhost/ws"), CancellationToken.None);   // and never reads again: no close frame is answered
        for (var i = 0; i < 100 && relay.Visitors == 0; i++) await Task.Delay(20);
        Assert.Equal(1, relay.Visitors);

        relay.DropAll(Wire.ByeSilent);
        Assert.False(served.Task.IsCompleted);   // the page gets its time to answer
        Assert.Same(served.Task, await Task.WhenAny(served.Task, Task.Delay(RelayEndpoint.CloseGrace + TimeSpan.FromSeconds(15))));
        Assert.True(left.Task.IsCompleted, "the left callback must have run");
        Assert.Equal(0, relay.Visitors);
    }
}
