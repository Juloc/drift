using Drift.Relay;

namespace Drift.Play;

/// <summary>
/// The open game sockets by person (a signed-in person or a guest): one lobby socket, one race socket and one socket on the Sakura pass each. A new socket
/// replaces the old one of the same kind, and a person can be dropped from outside (a guest link ended, a session blocked).
/// </summary>
public sealed class PersonSockets
{
    readonly object gate = new();
    /// <summary>The kinds of socket a person can hold at once.</summary>
    public const int Lobby = 0, Race = 1, Pass = 2;
    static readonly int[] Kinds = [Lobby, Race, Pass];
    readonly Dictionary<(Guid, int), (WorldRelay Relay, Session Session)> live = [];

    /// <summary>Registers a socket; an older one of the same person and kind is dropped (outside the lock).</summary>
    public void Register(Guid person, bool race, WorldRelay relay, Session session) => Register(person, race ? Race : Lobby, relay, session);
    public void Register(Guid person, int kind, WorldRelay relay, Session session)
    {
        (WorldRelay Relay, Session Session) old;
        bool had;
        lock (gate) { had = live.TryGetValue((person, kind), out old); live[(person, kind)] = (relay, session); }
        if (had) old.Relay.Drop(old.Session, Wire.ByeReplaced);
    }

    public void Unregister(Guid person, bool race, Session session) => Unregister(person, race ? Race : Lobby, session);
    public void Unregister(Guid person, int kind, Session session)
    {
        lock (gate) { if (live.TryGetValue((person, kind), out var cur) && cur.Session == session) live.Remove((person, kind)); }
    }

    /// <summary>Closes every socket of these people at once.</summary>
    public void DropAll(IEnumerable<Guid> people, byte reason)
    {
        var drop = new List<(WorldRelay Relay, Session Session)>();
        lock (gate) foreach (var p in people) foreach (var kind in Kinds) if (live.TryGetValue((p, kind), out var e)) drop.Add(e);
        foreach (var (relay, session) in drop) relay.Drop(session, reason);
    }
}
