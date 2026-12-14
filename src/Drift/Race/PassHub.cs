using System.Text.Json;
using Drift.Relay;

namespace Drift.Race;

/// <summary>One driver on the pass as the hub knows it. The person comes from the session behind the socket (SEC-03), never from a text the page sent.</summary>
public sealed record PassMember(Session Session, Guid Person, string Name, bool Guest);

/// <summary>
/// Who is in which room of the Sakura pass (docs/PLAN-SAKURA-ONLINE.md sections 1 and 2, slice 3). A room is one world of the pass's relay: a public world
/// (the start lobby), the world of a guest link, or the world of a private lobby (key <c>room:&lt;id&gt;</c>). The hub tells the members of a room, and only
/// them, how many are in it (<c>{"t":"room"}</c>), and it is the one place that reads the JSON text frames of the pass's socket.
/// It has no state outside its rooms: nothing here is global, so what happens in one room never reaches another (races review H1).
/// The relay is never called from in here, and the hub's lock is never held while the relay's is asked for.
/// </summary>
public sealed class PassHub(TimeProvider time)
{
    /// <summary>The longest text a page may send, in bytes (the socket's own limit, checked here again).</summary>
    public const int MaxText = 512;
    /// <summary>How many texts of one socket are read in ten seconds; more are ignored (the relay counts every text as a frame of its own and ends a flood).</summary>
    public const int TextsPerWindow = 20;
    public const string Lobby = "lobby", Private = "private", Link = "link";
    /// <summary>The world key of a private lobby starts with this; any other key is a guest link's id.</summary>
    public const string RoomPrefix = "room:";

    sealed class Member(PassMember who) { public readonly PassMember Who = who; public int Texts; public long Since; }
    sealed class Room(string kind, int max) { public readonly string Kind = kind; public readonly int Max = max; public readonly List<Member> Members = []; }

    static readonly JsonDocumentOptions Shallow = new() { MaxDepth = 4 };
    readonly object gate = new();
    // by the relay's world number and its key together: a world number is used again after the world emptied, and a late "left" of the old world must not meet the new one
    readonly Dictionary<(int World, string? Key), Room> rooms = [];
    readonly Dictionary<Session, (int World, string? Key)> where = [];

    public static string KindOf(string? worldKey) => worldKey is null ? Lobby : worldKey.StartsWith(RoomPrefix, StringComparison.Ordinal) ? Private : Link;

    /// <summary>A socket joined the relay: the room learns it and everybody in the room gets the new count.</summary>
    public void Joined(Session s, Guid person, string name, bool guest, string? worldKey, int max)
    {
        lock (gate)
        {
            if (where.ContainsKey(s)) return;
            var at = (s.World, worldKey);
            if (!rooms.TryGetValue(at, out var room)) rooms[at] = room = new Room(KindOf(worldKey), max);
            room.Members.Add(new Member(new PassMember(s, person, name, guest)) { Since = time.GetTimestamp() });
            where[s] = at;
            Tell(room);
        }
    }

    /// <summary>A socket is gone (closed, dropped, replaced): the others in its room get the new count. Safe for a socket the hub never saw.</summary>
    public void Left(Session s)
    {
        lock (gate)
        {
            if (!where.Remove(s, out var at) || !rooms.TryGetValue(at, out var room)) return;
            room.Members.RemoveAll(m => m.Who.Session == s);
            if (room.Members.Count == 0) rooms.Remove(at); else Tell(room);
        }
    }

    /// <summary>
    /// A text frame of a page. It is data from outside: at most <see cref="MaxText"/> bytes, a JSON object with a short type <c>t</c>, anything else is dropped
    /// without an answer. Who sent it is the socket's session; a name, an id or a room inside the text is never read. Nothing of the text is passed on to
    /// anybody: an answer is made by the hub and goes to the sender or to the sender's own room (a sign of the lobby names one of two fixed words, and
    /// the hub writes that word itself). Never throws.
    /// </summary>
    public void OnText(Session s, string text)
    {
        if (text.Length > MaxText || System.Text.Encoding.UTF8.GetByteCount(text) > MaxText) return;
        lock (gate)
        {
            if (!where.TryGetValue(s, out var at) || !rooms.TryGetValue(at, out var room)) return;
            var member = room.Members.Find(m => m.Who.Session == s);
            if (member is null) return;
            var now = time.GetTimestamp();
            if (time.GetElapsedTime(member.Since, now) > TimeSpan.FromSeconds(10)) { member.Since = now; member.Texts = 0; }
            if (++member.Texts > TextsPerWindow) return;
            string? type, sign = null;
            try
            {
                using var doc = JsonDocument.Parse(text, Shallow);
                var root = doc.RootElement;
                type = root.ValueKind == JsonValueKind.Object && root.TryGetProperty("t", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
                if (type == "sign" && root.TryGetProperty("k", out var k) && k.ValueKind == JsonValueKind.String) sign = k.GetString();
            }
            // whatever a text from outside can raise ends here, not in the socket's handler: no JSON (JsonException), an escaped lone surrogate such as "\ud800"
            // (GetString: InvalidOperationException), a text that is no UTF-16 (ArgumentException). Nothing but the parse is inside, so no fault of our own is hidden.
            catch (Exception) { return; }
            switch (type)
            {
                case "room": Send(member.Who.Session, RoomMessage(room)); break;   // the page asks what its room is (after it missed the first message)
                // A sign of the lobby (docs/CONCEPT-GAME.md section 5): the horn or a headlight flash. The others of the room, and only they, learn which of the
                // two it was and from whom: the number the sender's car has in this world (the roster's id), taken from the socket.
                case "sign" when sign is "horn" or "flash":
                    var told = JsonSerializer.Serialize(new { t = "sign", k = sign, id = (int)member.Who.Session.Id });
                    foreach (var m in room.Members) if (m != member) Send(m.Who.Session, told);
                    break;
                // the race messages of plan section 2 B come with slice 5a; an unknown type is ignored
            }
        }
    }

    /// <summary>How many are in the world with this key right now (a private lobby or a link's world); 0 when nobody is.</summary>
    public int Count(string worldKey)
    {
        lock (gate) { var n = 0; foreach (var (at, room) in rooms) if (at.Key == worldKey) n += room.Members.Count; return n; }
    }

    static string RoomMessage(Room room) => JsonSerializer.Serialize(new { t = "room", kind = room.Kind, n = room.Members.Count, max = room.Max, race = (object?)null });

    static void Tell(Room room)
    {
        var message = RoomMessage(room);
        foreach (var m in room.Members) Send(m.Who.Session, message);
    }

    static void Send(Session s, string message) { if (s.Peer is ITextPeer p) p.SendText(message); }
}
